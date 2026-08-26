using System;
using System.Net;
using System.Net.Mail;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Churrasdora.Interfaces;

namespace Churrasdora.Business.Services
{
    // Envia e-mails via SMTP (Gmail, por padrão). Se as variáveis Smtp:* não estiverem
    // configuradas, lança uma exceção clara em vez de falhar silenciosamente — não impede
    // o resto do app de funcionar, só essa funcionalidade específica (ex: esqueci a senha).
    public class EmailSender : IEmailSender
    {
        private readonly IConfiguration _configuration;
        private readonly ILogger<EmailSender> _logger;

        public EmailSender(IConfiguration configuration, ILogger<EmailSender> logger)
        {
            _configuration = configuration;
            _logger = logger;
        }

        public async Task EnviarAsync(string destinatario, string assunto, string corpoHtml)
        {
            var host = _configuration["Smtp:Host"];
            var usuario = _configuration["Smtp:User"];
            var senha = _configuration["Smtp:Password"];
            var fromEmail = string.IsNullOrWhiteSpace(_configuration["Smtp:FromEmail"]) ? usuario : _configuration["Smtp:FromEmail"];
            var fromName = _configuration["Smtp:FromName"] ?? "Churrasdora";

            if (string.IsNullOrWhiteSpace(host) || string.IsNullOrWhiteSpace(usuario) || string.IsNullOrWhiteSpace(senha) || string.IsNullOrWhiteSpace(fromEmail))
            {
                _logger.LogError("Envio de e-mail não configurado (variáveis Smtp:* ausentes no Render). E-mail para {Destinatario} não foi enviado.", destinatario);
                throw new InvalidOperationException("O envio de e-mail não está configurado no servidor.");
            }

            var port = int.TryParse(_configuration["Smtp:Port"], out var portConfigurada) ? portConfigurada : 587;

            using var mensagem = new MailMessage
            {
                From = new MailAddress(fromEmail!, fromName),
                Subject = assunto,
                Body = corpoHtml,
                IsBodyHtml = true
            };
            mensagem.To.Add(destinatario);

            using var cliente = new SmtpClient(host, port)
            {
                Credentials = new NetworkCredential(usuario, senha),
                EnableSsl = true
            };

            await cliente.SendMailAsync(mensagem);
        }
    }
}
