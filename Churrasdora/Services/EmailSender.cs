using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Churrasdora.Interfaces;

namespace Churrasdora.Business.Services
{
    // Usa a API HTTP do Resend em vez de SMTP porque o Render bloqueia conexões de saída nas
    // portas SMTP (587/465).
    public class EmailSender : IEmailSender
    {
        private readonly HttpClient _httpClient;
        private readonly IConfiguration _configuration;
        private readonly ILogger<EmailSender> _logger;

        public EmailSender(HttpClient httpClient, IConfiguration configuration, ILogger<EmailSender> logger)
        {
            _httpClient = httpClient;
            _configuration = configuration;
            _logger = logger;
        }

        public async Task EnviarAsync(string destinatario, string assunto, string corpoHtml)
        {
            var apiKey = _configuration["Resend:ApiKey"];
            var fromEmail = _configuration["Resend:FromEmail"];

            if (string.IsNullOrWhiteSpace(apiKey) || string.IsNullOrWhiteSpace(fromEmail))
            {
                _logger.LogError("Envio de e-mail não configurado (Resend:ApiKey/FromEmail ausentes). E-mail para {Destinatario} não foi enviado.", destinatario);
                throw new InvalidOperationException("O envio de e-mail não está configurado no servidor.");
            }

            using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
            request.Content = JsonContent.Create(new
            {
                from = fromEmail,
                to = new[] { destinatario },
                subject = assunto,
                html = corpoHtml
            });

            var response = await _httpClient.SendAsync(request);

            if (!response.IsSuccessStatusCode)
            {
                var corpoResposta = await response.Content.ReadAsStringAsync();
                _logger.LogError("Resend retornou {Status} ao enviar para {Destinatario}: {Corpo}", (int)response.StatusCode, destinatario, corpoResposta);
                throw new InvalidOperationException($"Resend retornou {(int)response.StatusCode}: {corpoResposta}");
            }
        }
    }
}
