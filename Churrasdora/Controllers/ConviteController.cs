using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    // Lado do dono: link de convite do churrasco e respostas dos convidados aguardando aprovação.
    [ApiController]
    [Route("api/churrasco/{churrascoId:guid}/convite")]
    [Authorize]
    [ExigirAcessoChurrasco(AcessoChurrasco.Dono, "churrascoId")]
    public class ConviteController : ControllerBase
    {
        private const string NaoEncontrado = "Churrasco não encontrado ou não pertence a você.";

        private readonly IConviteRepository _convites;
        private readonly IResultadoRepository _resultados;
        private readonly IConvidadoNomeadoRepository _convidados;
        private readonly INotificacaoRepository _notificacoes;
        private readonly ILogger<ConviteController> _logger;

        public ConviteController(IConviteRepository convites, IConvidadoNomeadoRepository convidados, INotificacaoRepository notificacoes, ILogger<ConviteController> logger, IResultadoRepository resultados)
        {
            _convites = convites;
            _resultados = resultados;
            _convidados = convidados;
            _notificacoes = notificacoes;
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
            pagamentoStatus = (int)p.PagamentoStatus,
            pagamentoValor = p.PagamentoValor,
            dataCriacao = p.DataCriacao
        };

        private static object DtoPagamento(ConvidadoPendente p) => new
        {
            id = p.Id,
            nome = p.Nome,
            valor = p.PagamentoValor,
            aprovado = p.Status == StatusConvidadoPendente.Aprovado
        };

        [HttpGet]
        public async Task<IActionResult> Obter(Guid churrascoId)
        {
            try
            {
                if (UserId == null) return NotFound(new { mensagem = NaoEncontrado });
                var (existe, token, opcoes, prazo, _) = await _convites.ObterConviteAsync(churrascoId, UserId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });

                var pendentes = await _convites.ListarPendentesAsync(churrascoId);
                var pagamentos = await _convites.ListarPagamentosParaConferirAsync(churrascoId);
                return Ok(new { token, prazo, opcoes = ConviteOpcoesRegras.DtoDoDono(opcoes), pendentes = pendentes.Select(DtoPendente), pagamentos = pagamentos.Select(DtoPagamento) });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao carregar o convite do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro ao carregar o convite." });
            }
        }

        [HttpPut("prazo")]
        [RequestSizeLimit(512)]
        public async Task<IActionResult> DefinirPrazo(Guid churrascoId, [FromBody] DadosPrazoConvite dados)
        {
            try
            {
                if (UserId == null) return NotFound(new { mensagem = NaoEncontrado });
                var (existe, _, _, _, dataEvento) = await _convites.ObterConviteAsync(churrascoId, UserId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });
                var erro = PrazoConviteRegras.Validar(dados.Prazo, dataEvento);
                if (erro != null) return BadRequest(new { mensagem = erro });
                if (!await _convites.DefinirPrazoAsync(churrascoId, UserId, dados.Prazo))
                    return NotFound(new { mensagem = NaoEncontrado });
                return Ok(new { prazo = dados.Prazo });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao salvar o prazo do convite do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro ao salvar o prazo do convite." });
            }
        }

        [HttpPut("opcoes")]
        [RequestSizeLimit(512)]
        public async Task<IActionResult> DefinirOpcoes(Guid churrascoId, [FromBody] DadosOpcoesConvite dados)
        {
            try
            {
                if (UserId == null) return NotFound(new { mensagem = NaoEncontrado });
                var (existe, atual) = await _convites.ObterOpcoesAsync(churrascoId, UserId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });

                var novas = ConviteOpcoesRegras.Definir(atual, OpcoesConvite.PerguntaCarne, dados.PerguntaCarne);
                novas = ConviteOpcoesRegras.Definir(novas, OpcoesConvite.PerguntaAlcool, dados.PerguntaAlcool);
                novas = ConviteOpcoesRegras.Definir(novas, OpcoesConvite.Leva, dados.Leva);
                novas = ConviteOpcoesRegras.Definir(novas, OpcoesConvite.Pagamento, dados.Pagamento);
                novas = ConviteOpcoesRegras.Definir(novas, OpcoesConvite.Agenda, dados.Agenda);

                if (!await _convites.DefinirOpcoesAsync(churrascoId, UserId, novas))
                    return NotFound(new { mensagem = NaoEncontrado });
                return Ok(new { opcoes = ConviteOpcoesRegras.DtoDoDono(novas) });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao salvar as opções do convite do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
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

                return await _resultados.ExecutarEmTransacaoAsync<IActionResult>(async () =>
                {
                    var pendente = await _convites.ObterAsync(pendenteId, churrascoId);
                    if (pendente == null || pendente.Status != StatusConvidadoPendente.Pendente)
                        return NotFound(new { mensagem = "Resposta não encontrada (talvez já tenha sido tratada)." });

                    var chaves = await _convidados.ObterChavesDosItensAsync(churrascoId, UserId);
                    if (chaves == null) return NotFound(new { mensagem = NaoEncontrado });

                    if (await _convidados.ContarAsync(churrascoId) >= ConvidadoNomeadoValidacao.LimiteConvidados)
                        return BadRequest(new { mensagem = $"A lista aceita no máximo {ConvidadoNomeadoValidacao.LimiteConvidados} convidados." });

                    if (!await _convites.TentarTratarAsync(pendente, StatusConvidadoPendente.Aprovado))
                        return NotFound(new { mensagem = "Resposta não encontrada (talvez já tenha sido tratada)." });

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
                    if (pendente.PagamentoStatus == StatusPagamentoConvidado.Confirmado)
                    {
                        convidado.JaPagou = true;
                        convidado.ValorPago = pendente.PagamentoValor;
                    }

                    pendente.ConvidadoNomeadoId = convidado.Id;
                    await _convidados.AdicionarAsync(new[] { convidado });
                    return Ok(ConvidadoNomeadoDto.De(convidado));
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao aprovar a resposta {PendenteId} do churrasco {Id}", pendenteId, churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // O dono confere o extrato: recebido = true confirma (e, se a pessoa já foi aprovada, marca "Pagou" nela); false nega.
        [HttpPost("pendentes/{pendenteId:guid}/pagamento")]
        public async Task<IActionResult> ConferirPagamento(Guid churrascoId, Guid pendenteId, [FromBody] DadosConferirPagamento dados)
        {
            try
            {
                if (UserId == null) return NotFound(new { mensagem = NaoEncontrado });
                var (existe, _) = await _convites.ObterLinkAsync(churrascoId, UserId);
                if (!existe) return NotFound(new { mensagem = NaoEncontrado });

                return await _resultados.ExecutarEmTransacaoAsync<IActionResult>(async () =>
                {
                    var resposta = await _convites.ObterAsync(pendenteId, churrascoId);
                    if (resposta == null || resposta.Status == StatusConvidadoPendente.Recusado || resposta.PagamentoStatus != StatusPagamentoConvidado.Informado)
                        return NotFound(new { mensagem = "Não há pagamento para conferir (talvez já tenha sido tratado)." });

                    if (!await _convites.TentarConferirPagamentoAsync(resposta, dados.Recebido))
                        return NotFound(new { mensagem = "Não há pagamento para conferir (talvez já tenha sido tratado)." });

                    if (!dados.Recebido)
                    {
                        return Ok(new { status = "negado" });
                    }

                    if (resposta.Status == StatusConvidadoPendente.Aprovado && resposta.ConvidadoNomeadoId.HasValue)
                    {
                        var nomeado = await _convidados.ObterAsync(resposta.ConvidadoNomeadoId.Value, churrascoId);
                        if (nomeado != null)
                        {
                            nomeado.JaPagou = true;
                            nomeado.ValorPago = resposta.PagamentoValor;
                        }
                    }
                    await _convites.SalvarAsync();
                    return Ok(new { status = "confirmado" });
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao conferir o pagamento {PendenteId} do churrasco {Id}", pendenteId, churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // Recusar quem disse que pagou deixa um aviso no sino para o dono não esquecer de devolver.
        private async Task AvisarDevolucao(Guid churrascoId, ConvidadoPendente pendente)
        {
            if (UserId == null) return;
            try
            {
                var quanto = pendente.PagamentoValor.HasValue ? $" R$ {pendente.PagamentoValor.Value.ToString("N2", new System.Globalization.CultureInfo("pt-BR"))}" : string.Empty;
                await _notificacoes.AdicionarSeNaoExiste(new Notificacao
                {
                    UsuarioId = UserId,
                    Tipo = TipoNotificacao.Churrasco,
                    Titulo = "Devolva o pagamento",
                    Texto = $"{pendente.Nome} disse que pagou{quanto}, mas a resposta foi recusada. Devolva o valor se ele caiu.",
                    Destino = $"convidados:{churrascoId}",
                    Chave = $"devolver:{pendente.Id}"
                });
                await _notificacoes.LimparExcedentes(UserId);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Não foi possível avisar sobre a devolução do pagamento");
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

                var pendente = await _resultados.ExecutarEmTransacaoAsync<ConvidadoPendente?>(async () =>
                {
                    var resposta = await _convites.ObterAsync(pendenteId, churrascoId);
                    if (resposta == null || resposta.Status != StatusConvidadoPendente.Pendente)
                        return null;
                    return await _convites.TentarTratarAsync(resposta, StatusConvidadoPendente.Recusado) ? resposta : null;
                });
                if (pendente == null)
                    return NotFound(new { mensagem = "Resposta não encontrada (talvez já tenha sido tratada)." });

                var avisouPagamento = pendente.PagamentoStatus == StatusPagamentoConvidado.Informado
                    || pendente.PagamentoStatus == StatusPagamentoConvidado.Confirmado;
                if (avisouPagamento) await AvisarDevolucao(churrascoId, pendente);
                return Ok(new { mensagem = "Recusado.", devolver = avisouPagamento, valor = pendente.PagamentoValor });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao recusar a resposta {PendenteId} do churrasco {Id}", pendenteId, churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }

    public class DadosPrazoConvite
    {
        public string? Prazo { get; set; }
    }

    public class DadosOpcoesConvite
    {
        public bool? PerguntaCarne { get; set; }
        public bool? PerguntaAlcool { get; set; }
        public bool? Leva { get; set; }
        public bool? Pagamento { get; set; }
        public bool? Agenda { get; set; }
    }

    public class DadosConferirPagamento
    {
        public bool Recebido { get; set; }
    }
}
