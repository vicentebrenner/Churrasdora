using System.Security.Claims;
using System.IdentityModel.Tokens.Jwt;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Http;

namespace Churrasdora.Business.Services
{
    public class AuditLogService
    {
        private readonly ILogAuditoriaRepository _logAuditoriaRepository;

        public AuditLogService(ILogAuditoriaRepository logAuditoriaRepository)
        {
            _logAuditoriaRepository = logAuditoriaRepository;
        }

        // Os overrides existem só pro login, onde o token ainda não existe no momento de registrar o log.
        public async Task RegistrarAsync(
            HttpContext httpContext,
            string categoria,
            string acao,
            string? atorNomeOverride = null,
            string? atorEmailOverride = null,
            string? sessionIdOverride = null)
        {
            var log = new LogAuditoria
            {
                AtorNome = atorNomeOverride ?? httpContext.User.FindFirst("nome")?.Value ?? "Super Admin",
                AtorEmail = atorEmailOverride ?? httpContext.User.FindFirst(ClaimTypes.Email)?.Value ?? string.Empty,
                Ip = httpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
                Dispositivo = ExtrairDispositivo(httpContext.Request.Headers.UserAgent.ToString()),
                Categoria = categoria,
                Acao = acao,
                SessionId = sessionIdOverride ?? httpContext.User.FindFirst(JwtRegisteredClaimNames.Jti)?.Value ?? string.Empty
            };

            await _logAuditoriaRepository.Adicionar(log);
        }

        // A ordem dos "Contains" importa: navegadores baseados em Chromium (Edge) incluem
        // "Chrome" no User-Agent, então precisam ser checados antes.
        private static string ExtrairDispositivo(string? userAgent)
        {
            if (string.IsNullOrWhiteSpace(userAgent)) return "Dispositivo desconhecido";

            string navegador = userAgent switch
            {
                var ua when ua.Contains("Edg/") => "Edge",
                var ua when ua.Contains("OPR/") || ua.Contains("Opera") => "Opera",
                var ua when ua.Contains("SamsungBrowser") => "Samsung Internet",
                var ua when ua.Contains("Firefox/") => "Firefox",
                var ua when ua.Contains("CriOS") || ua.Contains("Chrome/") => "Chrome",
                var ua when ua.Contains("Safari/") => "Safari",
                _ => "Navegador desconhecido"
            };

            string sistema = userAgent switch
            {
                var ua when ua.Contains("Windows") => "Windows",
                var ua when ua.Contains("Android") => "Android",
                var ua when ua.Contains("iPhone") || ua.Contains("iPad") => "iOS",
                var ua when ua.Contains("Mac OS X") => "Mac",
                var ua when ua.Contains("Linux") => "Linux",
                _ => "dispositivo desconhecido"
            };

            return $"{navegador} ({sistema})";
        }
    }
}
