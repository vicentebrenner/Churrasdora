using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Churrasdora.Business.Services;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/clima")]
    [Authorize]
    public class ClimaController : ControllerBase
    {
        private readonly ClimaService _clima;

        public ClimaController(ClimaService clima)
        {
            _clima = clima;
        }

        // Sem previsão (data fora da janela, sem dados ou serviço fora do ar) não é erro: devolve disponivel = false e o app segue normal.
        [HttpGet]
        [EnableRateLimiting("clima")]
        public async Task<IActionResult> Obter([FromQuery] double? lat, [FromQuery] double? lng, [FromQuery] string? data, [FromQuery] string? hora, [FromQuery] int? duracao)
        {
            if (!lat.HasValue || !lng.HasValue || !double.IsFinite(lat.Value) || !double.IsFinite(lng.Value) || lat < -90 || lat > 90 || lng < -180 || lng > 180)
                return BadRequest(new { mensagem = "Ponto inválido." });

            var (previsao, _) = await _clima.ObterAsync(lat.Value, lng.Value, data, hora, duracao, HttpContext.RequestAborted);
            return previsao == null
                ? Ok(new { disponivel = false })
                : Ok(new { disponivel = true, temperatura = previsao.Temperatura, minima = previsao.Minima, maxima = previsao.Maxima, chuva = previsao.ChanceDeChuva });
        }
    }
}
