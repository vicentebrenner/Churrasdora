using System;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Business.Services
{
    // Consulta a API de senhas vazadas do Have I Been Pwned por k-anonimato: só os 5 primeiros caracteres do SHA-1 da senha
    // saem do servidor, nunca a senha nem o hash inteiro. Se a API não responder, a senha passa (não trava cadastro por causa de terceiro).
    public class VerificadorSenhaVazada
    {
        private readonly HttpClient _http;
        private readonly ILogger<VerificadorSenhaVazada> _logger;

        public VerificadorSenhaVazada(HttpClient http, ILogger<VerificadorSenhaVazada> logger)
        {
            _http = http;
            _logger = logger;
        }

        public async Task<bool> SenhaVazadaAsync(string senha, CancellationToken cancellationToken = default)
        {
            var hash = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(senha)));
            try
            {
                using var resposta = await _http.GetAsync($"range/{hash[..5]}", cancellationToken);
                if (!resposta.IsSuccessStatusCode)
                {
                    _logger.LogWarning("Consulta de senha vazada respondeu {Status}; senha aceita sem checagem.", (int)resposta.StatusCode);
                    return false;
                }

                return ContemSufixo(await resposta.Content.ReadAsStringAsync(cancellationToken), hash[5..]);
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException)
            {
                _logger.LogWarning("Consulta de senha vazada indisponível ({Erro}); senha aceita sem checagem.", e.GetType().Name);
                return false;
            }
        }

        // Cada linha é "SUFIXO:QUANTIDADE"; com Add-Padding a API mistura linhas falsas com quantidade 0.
        public static bool ContemSufixo(string corpo, string sufixo)
        {
            foreach (var linha in corpo.Split('\n'))
            {
                var partes = linha.Trim().Split(':');
                if (partes.Length == 2
                    && partes[0].Equals(sufixo, StringComparison.OrdinalIgnoreCase)
                    && int.TryParse(partes[1], out var quantidade)
                    && quantidade > 0)
                {
                    return true;
                }
            }

            return false;
        }
    }
}
