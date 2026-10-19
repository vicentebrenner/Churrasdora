using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Business.Services
{
    // Confere no Cloudflare Turnstile se quem está cadastrando é uma pessoa. Sem Turnstile:SecretKey configurada
    // fica desligado; se o Cloudflare não responder, o cadastro passa (não trava por causa de terceiro).
    public class VerificadorTurnstile
    {
        private readonly HttpClient _http;
        private readonly IConfiguration _configuration;
        private readonly ILogger<VerificadorTurnstile> _logger;

        public VerificadorTurnstile(HttpClient http, IConfiguration configuration, ILogger<VerificadorTurnstile> logger)
        {
            _http = http;
            _configuration = configuration;
            _logger = logger;
        }

        public string? ChaveDoSite => _configuration["Turnstile:SiteKey"] is { Length: > 0 } chave && Ativo ? chave : null;

        private bool Ativo => !string.IsNullOrEmpty(_configuration["Turnstile:SecretKey"]);

        public async Task<bool> ValidarAsync(string? token, string? ip, CancellationToken cancellationToken = default)
        {
            var segredo = _configuration["Turnstile:SecretKey"];
            if (string.IsNullOrEmpty(segredo)) return true;
            if (string.IsNullOrWhiteSpace(token)) return false;

            // Token de teste (QA automatizado): só vale se existir na configuração e for idêntico.
            var tokenDeTeste = _configuration["Turnstile:TokenDeTeste"];
            if (!string.IsNullOrEmpty(tokenDeTeste) && tokenDeTeste.Length == token.Length
                && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(tokenDeTeste), Encoding.UTF8.GetBytes(token)))
            {
                return true;
            }

            try
            {
                var campos = new Dictionary<string, string> { ["secret"] = segredo, ["response"] = token };
                if (!string.IsNullOrEmpty(ip) && ip != "desconhecido") campos["remoteip"] = ip;

                using var resposta = await _http.PostAsync("turnstile/v0/siteverify", new FormUrlEncodedContent(campos), cancellationToken);
                if (!resposta.IsSuccessStatusCode)
                {
                    _logger.LogWarning("Turnstile respondeu {Status}; cadastro aceito sem checagem.", (int)resposta.StatusCode);
                    return true;
                }

                using var json = JsonDocument.Parse(await resposta.Content.ReadAsStringAsync(cancellationToken));
                return json.RootElement.TryGetProperty("success", out var sucesso) && sucesso.GetBoolean();
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException)
            {
                _logger.LogWarning("Turnstile indisponível ({Erro}); cadastro aceito sem checagem.", e.GetType().Name);
                return true;
            }
        }
    }
}
