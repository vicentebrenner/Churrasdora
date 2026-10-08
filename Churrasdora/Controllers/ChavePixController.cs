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
                if (userId == null) return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });

                var (existe, chaveAnterior) = await _repositorio.ObterChaveEfetivaAsync(churrascoId, userId);
                if (!existe || !await _repositorio.AtualizarChavePixAsync(churrascoId, userId, chave))
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });

                // O Pix na página do convidado nasce ligado quando o churrasco ganha a primeira chave; sem chave, desliga. Trocar a chave não mexe na escolha.
                bool? pixPublico = null;
                if (chave == null) pixPublico = false;
                else if (chaveAnterior == null) pixPublico = true;
                if (pixPublico.HasValue) await _repositorio.AtualizarPixPublicoAsync(churrascoId, userId, pixPublico.Value);

                return Ok(new { chave, tipo, pixPublico });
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

    [ApiController]
    [Route("api/churrasco/{churrascoId:guid}/pix-publico")]
    [Authorize]
    public class PixPublicoController : ControllerBase
    {
        private readonly IResultadoRepository _repositorio;
        private readonly ILogger<PixPublicoController> _logger;

        public PixPublicoController(IResultadoRepository repositorio, ILogger<PixPublicoController> logger)
        {
            _repositorio = repositorio;
            _logger = logger;
        }

        // Só liga com uma chave Pix no churrasco.
        [HttpPut]
        public async Task<IActionResult> Atualizar(Guid churrascoId, [FromBody] DadosPixPublico dados)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
                if (userId == null) return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });

                var (existe, chave) = await _repositorio.ObterChaveEfetivaAsync(churrascoId, userId);
                if (!existe) return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                if (dados.Ativo && chave == null) return BadRequest(new { mensagem = "Adicione uma chave Pix antes de mostrar o Pix na página do convidado." });

                await _repositorio.AtualizarPixPublicoAsync(churrascoId, userId, dados.Ativo);
                return Ok(new { ativo = dados.Ativo });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao atualizar o Pix público do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }

    public class DadosPixPublico
    {
        public bool Ativo { get; set; }
    }
}
