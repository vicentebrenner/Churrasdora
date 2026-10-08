using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    // Lado do dono: link de convite do churrasco e respostas dos convidados aguardando aprovação.
    [ApiController]
    [Route("api/churrasco/{churrascoId:guid}/convite")]
    [Authorize]
    public class ConviteController : ControllerBase
    {
        private const string NaoEncontrado = "Churrasco não encontrado ou não pertence a você.";

        private readonly IConviteRepository _convites;
        private readonly IConvidadoNomeadoRepository _convidados;
        private readonly ILogger<ConviteController> _logger;

        public ConviteController(IConviteRepository convites, IConvidadoNomeadoRepository convidados, ILogger<ConviteController> logger)
        {
            _convites = convites;
            _convidados = convidados;
            _logger = logger;
        }

        private string? UserId => User.FindFirstValue(ClaimTypes.NameIdentifier);

        private static object DtoPendente(ConvidadoPendente p) => new
        {
            id = p.Id,
            nome = p.Nome,
            tipo = (int)p.Tipo,
            naoBebeAlcool = ConvidadoNomeadoDto.NaoBebe(p.Tipo, p.NaoBebeAlcool),
            naoComeCarne = p.NaoComeCarne,
            leva = p.Leva,
            levaDetalhes = LevaDetalhes.Dto(p.LevaDetalhes),
            dataCriacao = p.DataCriacao
        };

        [HttpGet]
        public async Task<IActionResult> Obter(Guid churrascoId)
        {
            try
            {
                if (UserId == null) return NotFound(new { mensagem = NaoEncontrado });
                var (existe, token) = await _convites.ObterLinkAsync(churrascoId, UserId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });

                var pendentes = await _convites.ListarPendentesAsync(churrascoId);
                return Ok(new { token, pendentes = pendentes.Select(DtoPendente) });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao carregar o convite do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro ao carregar o convite." });
            }
        }

        // Cria o link se ainda não existir; se já existir, devolve o mesmo.
        [HttpPost("link")]
        public Task<IActionResult> Ativar(Guid churrascoId) => DefinirLink(churrascoId, manterSeExistir: true);

        // Invalida o link antigo e gera outro.
        [HttpPost("link/regenerar")]
        public Task<IActionResult> Regenerar(Guid churrascoId) => DefinirLink(churrascoId, manterSeExistir: false);

        private async Task<IActionResult> DefinirLink(Guid churrascoId, bool manterSeExistir)
        {
            try
            {
                if (UserId == null) return NotFound(new { mensagem = NaoEncontrado });
                var (existe, atual) = await _convites.ObterLinkAsync(churrascoId, UserId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });
                if (manterSeExistir && atual != null) return Ok(new { token = atual });

                var novo = LinkConvidado.NovoToken();
                if (!await _convites.DefinirLinkAsync(churrascoId, UserId, novo))
                    return NotFound(new { mensagem = NaoEncontrado });
                if (!manterSeExistir) await _convites.RemoverRecusadasAsync(churrascoId);
                return Ok(new { token = novo });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao gerar o link do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpDelete("link")]
        public async Task<IActionResult> Desativar(Guid churrascoId)
        {
            try
            {
                if (UserId == null || !await _convites.DefinirLinkAsync(churrascoId, UserId, null))
                    return NotFound(new { mensagem = NaoEncontrado });
                await _convites.RemoverRecusadasAsync(churrascoId);
                return Ok(new { token = (string?)null });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao desativar o link do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPost("pendentes/{pendenteId:guid}/aprovar")]
        public async Task<IActionResult> Aprovar(Guid churrascoId, Guid pendenteId)
        {
            try
            {
                if (UserId == null) return NotFound(new { mensagem = NaoEncontrado });
                var (existe, _) = await _convites.ObterLinkAsync(churrascoId, UserId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });

                var pendente = await _convites.ObterAsync(pendenteId, churrascoId);
                if (pendente == null || pendente.Status != StatusConvidadoPendente.Pendente)
                    return NotFound(new { mensagem = "Resposta não encontrada (talvez já tenha sido tratada)." });

                var chaves = await _convidados.ObterChavesDosItensAsync(churrascoId, UserId);
                if (chaves == null) return NotFound(new { mensagem = NaoEncontrado });

                if (await _convidados.ContarAsync(churrascoId) >= ConvidadoNomeadoValidacao.LimiteConvidados)
                    return BadRequest(new { mensagem = $"A lista aceita no máximo {ConvidadoNomeadoValidacao.LimiteConvidados} convidados." });

                var convidado = new ConvidadoNomeado
                {
                    ResultadoId = churrascoId,
                    Nome = pendente.Nome,
                    Tipo = pendente.Tipo,
                    NaoBebeAlcool = ConvidadoNomeadoDto.NaoBebe(pendente.Tipo, pendente.NaoBebeAlcool),
                    NaoComeCarne = pendente.NaoComeCarne,
                    ConfirmouPresenca = true,
                    Leva = ConvidadoNomeadoValidacao.ManterExistentes(pendente.Leva, chaves)
                };
                convidado.LevaDetalhes = LevaDetalhes.Manter(pendente.LevaDetalhes, convidado.Leva);

                // O mesmo DbContext guarda as duas mudanças em um único SaveChanges.
                pendente.Status = StatusConvidadoPendente.Aprovado;
                pendente.ConvidadoNomeadoId = convidado.Id;
                await _convidados.AdicionarAsync(new[] { convidado });
                return Ok(ConvidadoNomeadoDto.De(convidado));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao aprovar a resposta {PendenteId} do churrasco {Id}", pendenteId, churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPost("pendentes/{pendenteId:guid}/recusar")]
        public async Task<IActionResult> Recusar(Guid churrascoId, Guid pendenteId)
        {
            try
            {
                if (UserId == null) return NotFound(new { mensagem = NaoEncontrado });
                var (existe, _) = await _convites.ObterLinkAsync(churrascoId, UserId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });

                var pendente = await _convites.ObterAsync(pendenteId, churrascoId);
                if (pendente == null || pendente.Status != StatusConvidadoPendente.Pendente)
                    return NotFound(new { mensagem = "Resposta não encontrada (talvez já tenha sido tratada)." });

                pendente.Status = StatusConvidadoPendente.Recusado;
                await _convites.SalvarAsync();
                return Ok(new { mensagem = "Recusado." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao recusar a resposta {PendenteId} do churrasco {Id}", pendenteId, churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }
}
