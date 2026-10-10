using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Churrasdora.Business.Services;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/geocodificar")]
    [Authorize]
    public class GeocodificacaoController : ControllerBase
    {
        private readonly GeocodificadorService _geocodificador;

        public GeocodificacaoController(GeocodificadorService geocodificador)
        {
            _geocodificador = geocodificador;
        }

        [HttpGet("reverso")]
        [EnableRateLimiting("geocodificar")]
        public async Task<IActionResult> Reverso([FromQuery] double lat, [FromQuery] double lng)
        {
            if (!double.IsFinite(lat) || !double.IsFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180)
                return BadRequest(new { mensagem = "Ponto inválido." });

            var endereco = await _geocodificador.EnderecoDoPontoAsync(lat, lng, HttpContext.RequestAborted);
            return Ok(new { endereco });
        }

        [HttpGet]
        [EnableRateLimiting("geocodificarBusca")]
        public async Task<IActionResult> Buscar([FromQuery] string? q)
        {
            var consulta = (q ?? string.Empty).Trim();
            if (consulta.Length < 3 || consulta.Length > 120)
                return BadRequest(new { mensagem = "Digite de 3 a 120 caracteres para buscar." });

            var lugares = await _geocodificador.BuscarAsync(consulta, HttpContext.RequestAborted);
            if (lugares == null)
                return StatusCode(503, new { mensagem = "A busca de lugares está indisponível agora. Toque no mapa para marcar o ponto." });

            return Ok(lugares.Select(l => new { nome = l.Nome, latitude = l.Latitude, longitude = l.Longitude }));
        }
    }
}
