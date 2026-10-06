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
    [Route("api/admin/novidades")]
    [Authorize(Roles = "SuperAdmin")]
    public class AdminNovidadesController : ControllerBase
    {
        private readonly INotificacaoRepository _notificacaoRepository;
        private readonly AuditLogService _auditLogService;
        private readonly ILogger<AdminNovidadesController> _logger;

        public AdminNovidadesController(INotificacaoRepository notificacaoRepository, AuditLogService auditLogService, ILogger<AdminNovidadesController> logger)
        {
            _notificacaoRepository = notificacaoRepository;
            _auditLogService = auditLogService;
            _logger = logger;
        }

        [HttpGet]
        public async Task<IActionResult> Listar()
        {
            try
            {
                var novidades = await _notificacaoRepository.ListarGlobais();
                var alcance = await _notificacaoRepository.ContarAlcance(novidades.Select(n => n.Id));
                return Ok(new
                {
                    totalUsuarios = await _notificacaoRepository.ContarUsuarios(),
                    itens = novidades.Select(n => NotificacaoValidacao.Projetar(n, alcance.GetValueOrDefault(n.Id)))
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar novidades");
                return StatusCode(500, new { mensagem = "Erro ao carregar as novidades." });
            }
        }

        [HttpPost]
        public async Task<IActionResult> Criar([FromBody] NovidadeModel modelo)
        {
            try
            {
                if ((await _notificacaoRepository.ListarGlobais()).Count >= NotificacaoValidacao.LimiteNovidades)
                    return BadRequest(new { mensagem = $"Limite de {NotificacaoValidacao.LimiteNovidades} novidades atingido. Exclua as antigas." });

                var novidade = new Notificacao();
                var erro = NotificacaoValidacao.Aplicar(modelo, novidade, nova: true);
                if (erro != null) return BadRequest(new { mensagem = erro });

                await _notificacaoRepository.Adicionar(novidade);

                await _auditLogService.RegistrarAsync(HttpContext, "Novidades", DescreverPublicacao("Publicou", "Agendou", novidade));
                return Ok(NotificacaoValidacao.Projetar(novidade));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar novidade");
                return StatusCode(500, new { mensagem = "Erro ao publicar a novidade." });
            }
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> Editar(Guid id, [FromBody] NovidadeModel modelo)
        {
            try
            {
                var novidade = await _notificacaoRepository.ObterGlobal(id);
                if (novidade == null) return NotFound(new { mensagem = "Novidade não encontrada." });

                var estavaAgendada = novidade.DataCriacao > DateTime.UtcNow;
                var erro = NotificacaoValidacao.Aplicar(modelo, novidade, nova: false);
                if (erro != null) return BadRequest(new { mensagem = erro });

                await _notificacaoRepository.Salvar();

                await _auditLogService.RegistrarAsync(HttpContext, "Novidades",
                    estavaAgendada ? DescreverPublicacao("Editou e publicou", "Editou e reagendou", novidade) : $"Editou a novidade \"{novidade.Titulo}\"");
                return Ok(NotificacaoValidacao.Projetar(novidade));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao editar novidade {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao editar a novidade." });
            }
        }

        // Brasil sem horário de verão: o servidor roda em UTC, o painel mostra UTC-3.
        private static string DescreverPublicacao(string verboAgora, string verboAgendada, Notificacao novidade)
        {
            return novidade.DataCriacao > DateTime.UtcNow
                ? $"{verboAgendada} a novidade \"{novidade.Titulo}\" para {novidade.DataCriacao.AddHours(-3):dd/MM/yyyy HH:mm}"
                : $"{verboAgora} a novidade \"{novidade.Titulo}\"";
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Excluir(Guid id)
        {
            try
            {
                var novidade = await _notificacaoRepository.ObterGlobal(id);
                if (novidade == null) return NotFound(new { mensagem = "Novidade não encontrada." });

                await _notificacaoRepository.RemoverGlobal(novidade);

                await _auditLogService.RegistrarAsync(HttpContext, "Novidades", $"Excluiu a novidade \"{novidade.Titulo}\"");
                return Ok(new { mensagem = "Novidade excluída." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir novidade {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao excluir a novidade." });
            }
        }
    }
}
