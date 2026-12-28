using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Text;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/csp-report")]
    public class CspController : ControllerBase
    {
        private readonly ILogger<CspController> _logger;

        public CspController(ILogger<CspController> logger)
        {
            _logger = logger;
        }

        // O navegador envia o relatório como application/csp-report; sem parâmetro [FromBody] o
        // ASP.NET não tenta fazer o binding (e não responde 415), então lemos o corpo cru, limitado a 4 KB.
        [HttpPost]
        [AllowAnonymous]
        [EnableRateLimiting("csp")]
        [RequestSizeLimit(8192)]
        public async Task<IActionResult> Receber()
        {
            using var leitor = new StreamReader(Request.Body, Encoding.UTF8);
            var buffer = new char[4096];
            var lidos = await leitor.ReadBlockAsync(buffer, 0, buffer.Length);
            var texto = new string(buffer, 0, lidos).Replace('\r', ' ').Replace('\n', ' ');

            _logger.LogWarning("[CSP] {Relatorio}", texto);
            return NoContent();
        }
    }
}
