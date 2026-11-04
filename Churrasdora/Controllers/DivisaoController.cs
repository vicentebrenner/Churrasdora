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
    [Route("api/churrasco/{churrascoId:guid}/divisao")]
    [Authorize]
    [ExigirAcessoChurrasco(AcessoChurrasco.Editor, "churrascoId")]
    public class DivisaoController : ControllerBase
    {
        private readonly IResultadoRepository _repositorio;
        private readonly ILogger<DivisaoController> _logger;

        public DivisaoController(IResultadoRepository repositorio, ILogger<DivisaoController> logger)
        {
            _repositorio = repositorio;
            _logger = logger;
        }

        [HttpPut]
        public async Task<IActionResult> Atualizar(Guid churrascoId, [FromBody] DadosDivisao dados)
        {
            try
            {
                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);
                if (userId == null || !await _repositorio.AtualizarDivisaoAsync(churrascoId, userId, dados.DividirConta, dados.CobrarCriancas))
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });

                return Ok(new { dividirConta = dados.DividirConta, cobrarCriancas = dados.CobrarCriancas });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao atualizar a divisão do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }

    public class DadosDivisao
    {
        public bool? DividirConta { get; set; }
        public bool CobrarCriancas { get; set; }
    }
}
