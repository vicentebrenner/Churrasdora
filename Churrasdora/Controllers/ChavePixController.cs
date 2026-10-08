using System;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/churrasco/{churrascoId:guid}/chave-pix")]
    [Authorize]
    public class ChavePixController : ControllerBase
    {
        private readonly IResultadoRepository _repositorio;
        private readonly ILogger<ChavePixController> _logger;

        public ChavePixController(IResultadoRepository repositorio, ILogger<ChavePixController> logger)
        {
            _repositorio = repositorio;
            _logger = logger;
        }

        [HttpPut]
        public async Task<IActionResult> Atualizar(Guid churrascoId, [FromBody] DadosChavePix dados)
        {
            try
            {
                var erro = ChavePixValidacao.Normalizar(dados.Chave, out var chave, out var tipo);
                if (erro != null) return BadRequest(new { mensagem = erro });

                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
                if (userId == null || !await _repositorio.AtualizarChavePixAsync(churrascoId, userId, chave))
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });

                return Ok(new { chave, tipo });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao atualizar a chave Pix do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }

    public class DadosChavePix
    {
        public string? Chave { get; set; }
    }
}
