using System.IdentityModel.Tokens.Jwt;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Http;

namespace Churrasdora.Business.Services
{
    /// <summary>
    /// Registra logs de auditoria das ações do Super Admin no painel (login, edições,
    /// exclusões, disparo de tarefas). Extrai ator/IP/dispositivo direto do HttpContext
    /// da requisição, pra cada controller não precisar repetir essa lógica.
    /// </summary>
    public class AuditLogService
    {
        private readonly ILogAuditoriaRepository _logAuditoriaRepository;

        public AuditLogService(ILogAuditoriaRepository logAuditoriaRepository)
        {
            _logAuditoriaRepository = logAuditoriaRepository;
        }

        /// <summary>
        /// Registra uma ação de auditoria. "categoria" agrupa os logs pro filtro do painel
        /// (ex: "Precos", "Usuarios", "Dicas", "Feedback", "Churrascos", "Sistema", "Login").
        /// "acao" é a frase já pronta pra exibir (ex: 'Alterou o preço de "Alcatra" de
        /// R$ 45,00 para R$ 50,00'). Por padrão, ator/sessão são lidos do JWT já autenticado
        /// em httpContext.User — os overrides só existem pro caso do login, onde o token
        /// ainda não existe na hora de registrar o log (é gerado na mesma chamada).
        /// </summary>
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
                AtorEmail = atorEmailOverride ?? httpContext.User.FindFirst(JwtRegisteredClaimNames.Email)?.Value ?? string.Empty,
                Ip = httpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido",
                Dispositivo = ExtrairDispositivo(httpContext.Request.Headers.UserAgent.ToString()),
                Categoria = categoria,
                Acao = acao,
                SessionId = sessionIdOverride ?? httpContext.User.FindFirst(JwtRegisteredClaimNames.Jti)?.Value ?? string.Empty
            };

            await _logAuditoriaRepository.Adicionar(log);
        }

        // Identificação simples de navegador/sistema a partir do User-Agent — o bastante pra
        // diferenciar dispositivos num log (ex: "Chrome (Windows)"), sem precisar de uma lib
        // externa só pra isso. A ordem dos "Contains" importa: navegadores mobile/baseados em
        // Chromium (Edge) incluem "Chrome" no User-Agent, então precisam ser checados antes.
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
