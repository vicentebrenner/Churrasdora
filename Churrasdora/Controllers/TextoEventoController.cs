using Churrasdora.Business.Services;
using System;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/churrasco/{churrascoId:guid}/texto-evento")]
    [Authorize]
    [ExigirAcessoChurrasco(AcessoChurrasco.Editor, "churrascoId")]
    public class TextoEventoController : ControllerBase
    {
        public const int LimiteCaracteres = 4000;

        private const string NaoEncontrado = "Churrasco não encontrado ou não pertence a você.";

        private readonly IResultadoRepository _repositorio;
        private readonly ILogger<TextoEventoController> _logger;

        public TextoEventoController(IResultadoRepository repositorio, ILogger<TextoEventoController> logger)
        {
            _repositorio = repositorio;
            _logger = logger;
        }

        private static string Normalizar(string? texto) => (texto ?? string.Empty).Replace("\r\n", "\n").Replace('\r', '\n').Trim();

        [HttpGet]
        public async Task<IActionResult> Obter(Guid churrascoId)
        {
            try
            {
                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);
                if (userId == null) return NotFound(new { mensagem = NaoEncontrado });

                var (existe, texto, textoBase) = await _repositorio.ObterTextoEventoAsync(churrascoId, userId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });

                return Ok(new { texto, @base = textoBase });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao buscar a mensagem editada do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPut]
        public async Task<IActionResult> Salvar(Guid churrascoId, [FromBody] DadosTextoEvento dados)
        {
            try
            {
                var texto = Normalizar(dados?.Texto);
                var textoBase = Normalizar(dados?.Base);
                if (texto.Length == 0 || textoBase.Length == 0)
                    return BadRequest(new { mensagem = "A mensagem não pode ficar vazia." });
                if (texto.Length > LimiteCaracteres || textoBase.Length > LimiteCaracteres)
                    return BadRequest(new { mensagem = $"A mensagem pode ter até {LimiteCaracteres} caracteres." });

                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);
                if (userId == null || !await _repositorio.AtualizarTextoEventoAsync(churrascoId, userId, texto, textoBase))
                    return NotFound(new { mensagem = NaoEncontrado });

                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao salvar a mensagem editada do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpDelete]
        public async Task<IActionResult> Apagar(Guid churrascoId)
        {
            try
            {
                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);
                if (userId == null || !await _repositorio.AtualizarTextoEventoAsync(churrascoId, userId, null, null))
                    return NotFound(new { mensagem = NaoEncontrado });

                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao apagar a mensagem editada do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }

    public class DadosTextoEvento
    {
        public string? Texto { get; set; }
        public string? Base { get; set; }
    }
}
