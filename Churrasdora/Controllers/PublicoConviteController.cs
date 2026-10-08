using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    // Página pública do convidado (sem login): o token do link é a única "credencial". Só devolve o que a própria
    // pessoa precisa ver (dados do evento e o andamento da resposta dela) — nunca valores, chave Pix ou outros convidados.
    [ApiController]
    [Route("api/publico/churrasco/{token}")]
    [AllowAnonymous]
    [EnableRateLimiting("publico")]
    public class PublicoConviteController : ControllerBase
    {
        public const int LimiteRespostas = 500;
        public const int LimitePendentes = 50;

        private const string LinkInvalido = "Este link não está mais ativo. Peça um novo ao anfitrião.";

        private readonly IConviteRepository _convites;
        private readonly IConvidadoNomeadoRepository _convidados;
        private readonly INotificacaoRepository _notificacoes;
        private readonly ILogger<PublicoConviteController> _logger;

        public PublicoConviteController(IConviteRepository convites, IConvidadoNomeadoRepository convidados, INotificacaoRepository notificacoes, ILogger<PublicoConviteController> logger)
        {
            _convites = convites;
            _convidados = convidados;
            _notificacoes = notificacoes;
            _logger = logger;
        }

        // Aviso no sino do dono: é só um complemento, então qualquer falha aqui não pode derrubar a resposta do convidado.
        private async Task AvisarDono(EventoPublico evento, ConvidadoPendente resposta)
        {
            if (string.IsNullOrEmpty(evento.UsuarioId)) return;
            try
            {
                var nomeEvento = evento.NomeEvento.Trim();
                if (nomeEvento.Length > 80) nomeEvento = nomeEvento.Substring(0, 80) + "…";
                await _notificacoes.AdicionarSeNaoExiste(new Notificacao
                {
                    UsuarioId = evento.UsuarioId,
                    Tipo = TipoNotificacao.Churrasco,
                    Titulo = "Nova resposta de convidado",
                    Texto = $"{resposta.Nome} quer confirmar presença em \"{nomeEvento}\".",
                    Destino = $"convidados:{evento.ResultadoId}",
                    Chave = $"convite:{resposta.Id}"
                });
                await _notificacoes.LimparExcedentes(evento.UsuarioId);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Não foi possível avisar o dono sobre a resposta de um convidado");
            }
        }

        private static string NomeDoStatus(StatusConvidadoPendente status) => status switch
        {
            StatusConvidadoPendente.Aprovado => "aprovado",
            StatusConvidadoPendente.Recusado => "recusado",
            _ => "pendente"
        };

        private async Task<EventoPublico?> ObterEvento(string token) =>
            LinkConvidado.TokenValido(token) ? await _convites.ObterEventoPorTokenAsync(token) : null;

        [HttpGet]
        public async Task<IActionResult> ObterEventoPublico(string token)
        {
            try
            {
                var evento = await ObterEvento(token);
                if (evento == null) return NotFound(new { mensagem = LinkInvalido });

                return Ok(new
                {
                    nomeEvento = evento.NomeEvento,
                    dataEvento = evento.DataEvento,
                    horarioEvento = evento.HorarioEvento,
                    duracaoHoras = evento.DuracaoHoras,
                    localEvento = evento.LocalEvento
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao carregar o convite público");
                return StatusCode(500, new { mensagem = "Não foi possível carregar o convite. Tente de novo." });
            }
        }

        [HttpPost("convidados")]
        [RequestSizeLimit(2048)]
        public async Task<IActionResult> Responder(string token, [FromBody] DadosRespostaConvite dados)
        {
            try
            {
                var evento = await ObterEvento(token);
                if (evento == null) return NotFound(new { mensagem = LinkInvalido });

                var erro = ConvidadoNomeadoValidacao.ValidarNome(dados.Nome, out var nome)
                    ?? ConvidadoNomeadoValidacao.ValidarTipo(dados.Tipo);
                if (erro != null) return BadRequest(new { mensagem = erro });

                // Reenviar corrige a resposta que ainda está aguardando; só vale com o id que o próprio aparelho guardou.
                ConvidadoPendente? existente = null;
                if (dados.Id.HasValue)
                {
                    var anterior = await _convites.ObterAsync(dados.Id.Value, evento.ResultadoId);
                    if (anterior != null && anterior.Status == StatusConvidadoPendente.Pendente) existente = anterior;
                }

                if (existente != null)
                {
                    existente.Nome = nome;
                    existente.Tipo = dados.Tipo;
                    existente.NaoBebeAlcool = ConvidadoNomeadoDto.NaoBebe(dados.Tipo, dados.NaoBebeAlcool);
                    existente.NaoComeCarne = dados.NaoComeCarne;
                    await _convites.SalvarAsync();
                    return Ok(new { id = existente.Id, nome = existente.Nome, status = NomeDoStatus(existente.Status) });
                }

                if (await _convites.ContarAsync(evento.ResultadoId) >= LimiteRespostas
                    || await _convites.ContarPendentesAsync(evento.ResultadoId) >= LimitePendentes)
                    return BadRequest(new { mensagem = "Já há muitas respostas aguardando. Avise o anfitrião." });

                var novo = new ConvidadoPendente
                {
                    ResultadoId = evento.ResultadoId,
                    Nome = nome,
                    Tipo = dados.Tipo,
                    NaoBebeAlcool = ConvidadoNomeadoDto.NaoBebe(dados.Tipo, dados.NaoBebeAlcool),
                    NaoComeCarne = dados.NaoComeCarne,
                    Status = StatusConvidadoPendente.Pendente
                };
                await _convites.AdicionarAsync(new[] { novo });
                await AvisarDono(evento, novo);
                return Ok(new { id = novo.Id, nome = novo.Nome, status = NomeDoStatus(novo.Status) });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao registrar a resposta de um convidado");
                return StatusCode(500, new { mensagem = "Não foi possível enviar agora. Tente de novo em instantes." });
            }
        }

        // Itens da lista de compras (só nomes), com a marca de quais alguém já vai levar, e o que a própria pessoa escolheu.
        [HttpGet("itens")]
        public async Task<IActionResult> ListarItens(string token, [FromQuery] Guid? convidado)
        {
            try
            {
                var evento = await ObterEvento(token);
                if (evento == null) return NotFound(new { mensagem = LinkInvalido });

                var itens = await _convites.ListarItensAsync(evento.ResultadoId);
                var chavesDosItens = itens.Select(i => $"{i.Categoria}|{i.Nome}").ToHashSet();

                ConvidadoPendente? resposta = convidado.HasValue ? await _convites.ObterAsync(convidado.Value, evento.ResultadoId) : null;
                var minhas = new List<string>();
                var meusDetalhes = new List<string>();
                Guid? nomeadoId = null;
                if (resposta != null && resposta.Status == StatusConvidadoPendente.Pendente)
                {
                    minhas = ConvidadoNomeadoValidacao.ManterExistentes(resposta.Leva, chavesDosItens);
                    meusDetalhes = LevaDetalhes.Manter(resposta.LevaDetalhes, minhas);
                }
                else if (resposta != null && resposta.Status == StatusConvidadoPendente.Aprovado && resposta.ConvidadoNomeadoId.HasValue)
                {
                    nomeadoId = resposta.ConvidadoNomeadoId;
                    var nomeado = await _convidados.ObterAsync(resposta.ConvidadoNomeadoId.Value, evento.ResultadoId);
                    if (nomeado != null)
                    {
                        minhas = ConvidadoNomeadoValidacao.ManterExistentes(nomeado.Leva, chavesDosItens);
                        meusDetalhes = LevaDetalhes.Manter(nomeado.LevaDetalhes, minhas);
                    }
                }

                var deOutros = await _convites.ListarChavesLevadasAsync(
                    evento.ResultadoId,
                    resposta != null && resposta.Status == StatusConvidadoPendente.Pendente ? resposta.Id : null,
                    nomeadoId);

                return Ok(new
                {
                    itens = itens.Select(i =>
                    {
                        var chave = $"{i.Categoria}|{i.Nome}";
                        return new { chave, categoria = i.Categoria, nome = i.Nome, outroLeva = deOutros.Contains(chave) };
                    }),
                    levo = minhas,
                    detalhes = LevaDetalhes.Dto(meusDetalhes)
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar os itens do convite público");
                return StatusCode(500, new { mensagem = "Não foi possível carregar a lista. Tente de novo." });
            }
        }

        // Guarda o que a pessoa vai levar: na resposta pendente ou, se o anfitrião já aprovou, direto no convidado.
        [HttpPut("convidados/{id:guid}/leva")]
        [RequestSizeLimit(16384)]
        public async Task<IActionResult> DefinirLeva(string token, Guid id, [FromBody] DadosLevaConvite dados)
        {
            try
            {
                var evento = await ObterEvento(token);
                if (evento == null) return NotFound(new { mensagem = LinkInvalido });

                var resposta = await _convites.ObterAsync(id, evento.ResultadoId);
                if (resposta == null || resposta.Status == StatusConvidadoPendente.Recusado)
                    return NotFound(new { mensagem = "Resposta não encontrada." });

                var itens = await _convites.ListarItensAsync(evento.ResultadoId);
                var chavesDosItens = itens.Select(i => $"{i.Categoria}|{i.Nome}").ToHashSet();
                var detalhes = new List<string>();
                var erro = ConvidadoNomeadoValidacao.ValidarLeva(dados.Leva, chavesDosItens, out var leva)
                    ?? LevaDetalhes.Validar(dados.LevaDetalhes, leva, out detalhes);
                if (erro != null) return BadRequest(new { mensagem = erro });

                if (resposta.Status == StatusConvidadoPendente.Pendente)
                {
                    resposta.Leva = leva;
                    resposta.LevaDetalhes = dados.LevaDetalhes == null ? LevaDetalhes.Manter(resposta.LevaDetalhes, leva) : detalhes;
                    await _convites.SalvarAsync();
                }
                else if (resposta.ConvidadoNomeadoId.HasValue)
                {
                    var nomeado = await _convidados.ObterAsync(resposta.ConvidadoNomeadoId.Value, evento.ResultadoId);
                    if (nomeado == null) return NotFound(new { mensagem = "Resposta não encontrada." });
                    nomeado.Leva = leva;
                    nomeado.LevaDetalhes = dados.LevaDetalhes == null ? LevaDetalhes.Manter(nomeado.LevaDetalhes, leva) : detalhes;
                    await _convidados.SalvarAsync();
                }

                return Ok(new { levo = leva });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao salvar o que um convidado vai levar");
                return StatusCode(500, new { mensagem = "Não foi possível salvar agora. Tente de novo." });
            }
        }

        [HttpGet("convidados/{id:guid}")]
        public async Task<IActionResult> Andamento(string token, Guid id)
        {
            try
            {
                var evento = await ObterEvento(token);
                if (evento == null) return NotFound(new { mensagem = LinkInvalido });

                var resposta = await _convites.ObterAsync(id, evento.ResultadoId);
                if (resposta == null) return NotFound(new { mensagem = "Resposta não encontrada." });

                return Ok(new { id = resposta.Id, nome = resposta.Nome, status = NomeDoStatus(resposta.Status) });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao consultar a resposta de um convidado");
                return StatusCode(500, new { mensagem = "Não foi possível consultar agora. Tente de novo." });
            }
        }
    }

    public class DadosLevaConvite
    {
        public List<string>? Leva { get; set; }
        public List<DadosLevaDetalhe>? LevaDetalhes { get; set; }
    }

    public class DadosRespostaConvite
    {
        public Guid? Id { get; set; }
        public string? Nome { get; set; }
        public TipoConvidado Tipo { get; set; }
        public bool NaoBebeAlcool { get; set; }
        public bool NaoComeCarne { get; set; }
    }
}
