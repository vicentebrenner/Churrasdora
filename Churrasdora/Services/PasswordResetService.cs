using System.Net;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;

namespace Churrasdora.Business.Services
{
    public class PasswordResetService : IPasswordResetService
    {
        private readonly UserManager<Usuario> _userManager;
        private readonly IEmailSender _emailSender;
        private readonly IConfiguration _configuration;

        public PasswordResetService(UserManager<Usuario> userManager, IEmailSender emailSender, IConfiguration configuration)
        {
            _userManager = userManager;
            _emailSender = emailSender;
            _configuration = configuration;
        }

        public async Task EnviarLinkRedefinicaoAsync(Usuario usuario)
        {
            var (destino, assunto, corpoHtml) = await MontarEmailAsync(usuario);
            await _emailSender.EnviarAsync(destino, assunto, corpoHtml);
        }

        public async Task EnviarLinkRedefinicaoEmSegundoPlanoAsync(Usuario usuario)
        {
            var (destino, assunto, corpoHtml) = await MontarEmailAsync(usuario);
            _ = Task.Run(async () =>
            {
                try
                {
                    await _emailSender.EnviarAsync(destino, assunto, corpoHtml);
                }
                catch (Exception ex)
                {
                    Console.Error.WriteLine($"[EsqueciSenha] Falha ao enviar e-mail para {destino}: {ex}");
                }
            });
        }

        private async Task<(string Destino, string Assunto, string CorpoHtml)> MontarEmailAsync(Usuario usuario)
        {
            var token = await _userManager.GeneratePasswordResetTokenAsync(usuario);
            var baseUrl = _configuration["App:BaseUrl"] ?? "https://churrasdora-cigf.onrender.com";
            var link = $"{baseUrl}/churrasdora/redefinir-senha.html#email={WebUtility.UrlEncode(usuario.Email)}&token={WebUtility.UrlEncode(token)}";

            var corpoHtml = $@"
                <div style=""font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #1F1B1A;"">
                    <h2 style=""color: #FF4E00; margin-bottom: 4px;"">🔥 Churrasdora</h2>
                    <p>Olá, {WebUtility.HtmlEncode(usuario.Nome)}!</p>
                    <p>Recebemos um pedido para redefinir a senha da sua conta. Clique no botão abaixo para criar uma nova senha:</p>
                    <p style=""text-align: center; margin: 32px 0;"">
                        <a href=""{link}"" style=""background: #FF4E00; color: #ffffff; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; display: inline-block;"">Redefinir minha senha</a>
                    </p>
                    <p style=""font-size: 13px; color: #888;"">Se você não pediu essa redefinição, ignore este e-mail com segurança — sua senha atual continua a mesma. Este link expira em 24 horas.</p>
                </div>";

            return (usuario.Email!, "Redefinir sua senha - Churrasdora", corpoHtml);
        }
    }
}
