using System;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/admin/combos")]
    [Authorize(Roles = "SuperAdmin")]
    public class AdminCombosController : ControllerBase
    {
        private readonly IComboRepository _comboRepository;
        private readonly AuditLogService _auditLogService;
        private readonly ILogger<AdminCombosController> _logger;

        public AdminCombosController(IComboRepository comboRepository, AuditLogService auditLogService, ILogger<AdminCombosController> logger)
        {
            _comboRepository = comboRepository;
            _auditLogService = auditLogService;
            _logger = logger;
        }

        [HttpGet]
        public async Task<IActionResult> Listar()
        {
            try
            {
                var gerais = await _comboRepository.ListarGerais(incluirOcultosPeloAdmin: true);
                return Ok(gerais.Select(c => ComboValidacao.Projetar(c)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar combos gerais");
                return StatusCode(500, new { mensagem = "Erro ao carregar os combos." });
            }
        }

        [HttpPost]
        public async Task<IActionResult> Criar([FromBody] ComboModel modelo)
        {
            try
            {
                var combo = new ComboPredefinido { UsuarioId = null };
                var erro = ComboValidacao.Aplicar(modelo, combo);
                if (erro != null) return BadRequest(new { mensagem = erro });

                combo.Ordem = await _comboRepository.ProximaOrdemGeral();
                await _comboRepository.Adicionar(combo);
                if (modelo.Ordem.HasValue) await _comboRepository.ReposicionarGeral(combo.Id, modelo.Ordem.Value);

                await _auditLogService.RegistrarAsync(HttpContext, "Combos", $"Criou o combo geral \"{combo.Nome}\"");
                return Ok(ComboValidacao.Projetar(combo));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar combo geral");
                return StatusCode(500, new { mensagem = "Erro ao criar o combo." });
            }
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> Editar(Guid id, [FromBody] ComboModel modelo)
        {
            try
            {
                var combo = await _comboRepository.ObterGeral(id);
                if (combo == null) return NotFound(new { mensagem = "Combo não encontrado." });

                var nomeAntigo = combo.Nome;
                var erro = ComboValidacao.Aplicar(modelo, combo);
                if (erro != null) return BadRequest(new { mensagem = erro });

                await _comboRepository.Salvar();
                if (modelo.Ordem.HasValue) await _comboRepository.ReposicionarGeral(combo.Id, modelo.Ordem.Value);

                await _auditLogService.RegistrarAsync(HttpContext, "Combos",
                    nomeAntigo == combo.Nome ? $"Editou o combo geral \"{combo.Nome}\"" : $"Editou o combo geral \"{nomeAntigo}\" (agora \"{combo.Nome}\")");
                return Ok(ComboValidacao.Projetar(combo));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao editar combo geral {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao editar o combo." });
            }
        }

        [HttpPut("{id}/oculto")]
        public async Task<IActionResult> Ocultar(Guid id, [FromBody] OcultoModel modelo)
        {
            try
            {
                var combo = await _comboRepository.ObterGeral(id);
                if (combo == null) return NotFound(new { mensagem = "Combo não encontrado." });

                combo.Oculto = modelo.Oculto;
                await _comboRepository.Salvar();

                await _auditLogService.RegistrarAsync(HttpContext, "Combos",
                    modelo.Oculto ? $"Ocultou o combo geral \"{combo.Nome}\" de todos os usuários" : $"Voltou a mostrar o combo geral \"{combo.Nome}\" para todos os usuários");
                return Ok(ComboValidacao.Projetar(combo));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao ocultar combo geral {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao ocultar o combo." });
            }
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Excluir(Guid id)
        {
            try
            {
                var combo = await _comboRepository.ObterGeral(id);
                if (combo == null) return NotFound(new { mensagem = "Combo não encontrado." });

                await _comboRepository.Remover(combo);

                await _auditLogService.RegistrarAsync(HttpContext, "Combos", $"Excluiu o combo geral \"{combo.Nome}\"");
                return Ok(new { mensagem = "Combo excluído." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir combo geral {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao excluir o combo." });
            }
        }
    }
}
