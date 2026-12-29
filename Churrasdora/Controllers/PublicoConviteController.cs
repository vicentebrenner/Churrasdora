using System;
using System.Globalization;
using System.Linq;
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
    // Página pública do convidado (sem login): o token do link é a única "credencial". Nunca devolve nome de outro
    // convidado; levar item e pagamento (com a chave Pix) só funcionam se o dono ligou essas opções no Personalizar.
    [ApiController]
    [Route("api/publico/churrasco/{token}")]
    [AllowAnonymous]
    [EnableRateLimiting("publico")]
    public class PublicoConviteController : ControllerBase
    {
        public const int LimiteRespostas = 500;
        public const int LimitePendentes = 50;

        private const string LinkInvalido = "Este link não está mais ativo. Peça um novo ao anfitrião.";
        private const string OpcaoDesligada = "Esta opção não está ativa neste convite.";

        private readonly IConviteRepository _convites;
        private readonly IConvidadoNomeadoRepository _convidados;
        private readonly INotificacaoRepository _notificacoes;
        private readonly PushService _push;
        private readonly AcessoChurrascoService _acesso;
        private readonly ILogger<PublicoConviteController> _logger;

        public PublicoConviteController(IConviteRepository convites, IConvidadoNomeadoRepository convidados, INotificacaoRepository notificacoes, PushService push, AcessoChurrascoService acesso, ILogger<PublicoConviteController> logger)
        {
            _convites = convites;
            _convidados = convidados;
            _notificacoes = notificacoes;
            _push = push;
            _acesso = acesso;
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
                var aviso = new Notificacao
                {
                    UsuarioId = evento.UsuarioId,
                    Tipo = TipoNotificacao.Churrasco,
                    Titulo = "Nova resposta de convidado",
                    Texto = $"{resposta.Nome} quer confirmar presença em \"{nomeEvento}\".",
                    Destino = $"convidados:{evento.ResultadoId}",
                    Chave = $"convite:{resposta.Id}"
                };
                if (!await _notificacoes.AdicionarSeNaoExiste(aviso)) return;
                await _notificacoes.LimparExcedentes(evento.UsuarioId);
                await _push.EnviarAsync(aviso);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Não foi possível avisar o dono sobre a resposta de um convidado");
            }
        }

        private static readonly CultureInfo PtBr = new CultureInfo("pt-BR");

        private static string NomeDoPagamento(StatusPagamentoConvidado status) => status switch
        {
            StatusPagamentoConvidado.Informado => "informado",
            StatusPagamentoConvidado.Confirmado => "confirmado",
            StatusPagamentoConvidado.Negado => "negado",
            _ => "nenhum"
        };

        // O que o motor da divisão precisa de cada convidado, sem nome nem id.
        private static object DadosDaConta(ConvidadoNomeado c) => new
        {
            tipo = (int)c.Tipo,
            naoBebeAlcool = ConvidadoNomeadoDto.NaoBebe(c.Tipo, c.NaoBebeAlcool),
            naoComeCarne = c.NaoComeCarne,
            naoPaga = c.NaoPaga,
            ajuda = c.Ajuda,
            levaDetalhes = LevaDetalhes.Dto(c.LevaDetalhes)
        };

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
                    prazo = evento.PrazoConvite,
                    encerrado = PrazoConviteRegras.Encerrado(evento.PrazoConvite),
                    horarioEvento = evento.HorarioEvento,
                    duracaoHoras = evento.DuracaoHoras,
                    localEvento = evento.LocalEvento,
                    latitude = evento.Latitude,
                    longitude = evento.Longitude,
                    opcoes = ConviteOpcoesRegras.DtoPublico(evento.Opcoes, evento.DividirConta)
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

                if (PrazoConviteRegras.Encerrado(evento.PrazoConvite))
                    return BadRequest(new { mensagem = PrazoConviteRegras.MensagemEncerrado });

                var erro = ConvidadoNomeadoValidacao.ValidarNome(dados.Nome, out var nome)
                    ?? ConvidadoNomeadoValidacao.ValidarTipo(dados.Tipo);
                if (erro != null) return BadRequest(new { mensagem = erro });

                // Pergunta que o dono desligou: a resposta enviada é ignorada (a que já estava guardada continua).
                var perguntaCarne = ConviteOpcoesRegras.Tem(evento.Opcoes, OpcoesConvite.PerguntaCarne);
                var perguntaAlcool = ConviteOpcoesRegras.Tem(evento.Opcoes, OpcoesConvite.PerguntaAlcool);

                // Reenviar corrige a resposta que ainda está aguardando; só vale com o id que o próprio aparelho guardou.
                var corrigida = !dados.Id.HasValue ? null : await _acesso.ComTravaDeEdicaoAsync(evento.ResultadoId, async () =>
                {
                    var existente = await _convites.ObterAsync(dados.Id.Value, evento.ResultadoId);
                    if (existente == null || existente.Status != StatusConvidadoPendente.Pendente) return null;
                    existente.Nome = nome;
                    existente.Tipo = dados.Tipo;
                    existente.NaoBebeAlcool = ConvidadoNomeadoDto.NaoBebe(dados.Tipo, perguntaAlcool ? dados.NaoBebeAlcool : existente.NaoBebeAlcool);
                    existente.NaoComeCarne = perguntaCarne ? dados.NaoComeCarne : existente.NaoComeCarne;
                    await _convites.SalvarAsync();
                    return existente;
                });
                if (corrigida != null)
                    return Ok(new { id = corrigida.Id, nome = corrigida.Nome, status = NomeDoStatus(corrigida.Status) });

                var novo = new ConvidadoPendente
                {
                    ResultadoId = evento.ResultadoId,
                    Nome = nome,
                    Tipo = dados.Tipo,
                    NaoBebeAlcool = ConvidadoNomeadoDto.NaoBebe(dados.Tipo, perguntaAlcool && dados.NaoBebeAlcool),
                    NaoComeCarne = perguntaCarne && dados.NaoComeCarne,
                    Status = StatusConvidadoPendente.Pendente
                };
                if (!await _convites.AdicionarSeHouverEspacoAsync(novo, LimiteRespostas, LimitePendentes))
                    return BadRequest(new { mensagem = "Já há muitas respostas aguardando. Avise o anfitrião." });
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

                if (!ConviteOpcoesRegras.Tem(evento.Opcoes, OpcoesConvite.Leva)) return BadRequest(new { mensagem = OpcaoDesligada });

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

                if (!ConviteOpcoesRegras.Tem(evento.Opcoes, OpcoesConvite.Leva)) return BadRequest(new { mensagem = OpcaoDesligada });

                return await _acesso.ComTravaDeEdicaoAsync<IActionResult>(evento.ResultadoId, async () =>
                {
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
                });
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

                return Ok(new
                {
                    id = resposta.Id,
                    nome = resposta.Nome,
                    status = NomeDoStatus(resposta.Status),
                    pagamento = NomeDoPagamento(resposta.PagamentoStatus),
                    dividir = ConviteOpcoesRegras.PagamentoAtivo(evento.Opcoes, evento.DividirConta)
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao consultar a resposta de um convidado");
                return StatusCode(500, new { mensagem = "Não foi possível consultar agora. Tente de novo." });
            }
        }

        // Tela 3: tudo o que a página precisa para calcular o valor estimado desta pessoa "como se já estivesse na lista".
        // Só responde se o dono ligou "Ver quanto pagar e o Pix"; a chave Pix sai quando o churrasco tem uma.
        [HttpGet("convidados/{id:guid}/pagamento")]
        public async Task<IActionResult> Pagamento(string token, Guid id)
        {
            try
            {
                var evento = await ObterEvento(token);
                if (evento == null) return NotFound(new { mensagem = LinkInvalido });

                if (!ConviteOpcoesRegras.PagamentoAtivo(evento.Opcoes, evento.DividirConta)) return Ok(new { dividir = false });

                var resposta = await _convites.ObterAsync(id, evento.ResultadoId);
                if (resposta == null || resposta.Status == StatusConvidadoPendente.Recusado)
                    return NotFound(new { mensagem = "Resposta não encontrada." });

                var conta = await _convites.ObterContaPublicaAsync(evento.ResultadoId);
                if (conta == null) return NotFound(new { mensagem = LinkInvalido });
                if (conta.DividirConta != true) return Ok(new { dividir = false });

                ConvidadoNomeado? nomeado = null;
                if (resposta.Status == StatusConvidadoPendente.Aprovado && resposta.ConvidadoNomeadoId.HasValue)
                    nomeado = conta.Nomeados.FirstOrDefault(c => c.Id == resposta.ConvidadoNomeadoId.Value);

                object eu = nomeado != null
                    ? DadosDaConta(nomeado)
                    : new
                    {
                        tipo = (int)resposta.Tipo,
                        naoBebeAlcool = ConvidadoNomeadoDto.NaoBebe(resposta.Tipo, resposta.NaoBebeAlcool),
                        naoComeCarne = resposta.NaoComeCarne,
                        naoPaga = false,
                        ajuda = 0.0,
                        levaDetalhes = LevaDetalhes.Dto(resposta.LevaDetalhes)
                    };

                var pix = !string.IsNullOrEmpty(conta.Chave);
                var individual = conta.Nomeados.Any(c => c.Porcao != PorcaoConvidado.Media && !c.NaoPaga
                    && (conta.CobrarCriancas || c.Tipo != TipoConvidado.Crianca));
                var pessoa = nomeado ?? new ConvidadoNomeado
                {
                    Tipo = resposta.Tipo, NaoBebeAlcool = resposta.NaoBebeAlcool,
                    NaoComeCarne = resposta.NaoComeCarne, LevaDetalhes = resposta.LevaDetalhes
                };
                if (individual || conta.PagantesManual > 0)
                {
                    return Ok(new
                    {
                        dividir = true, pix, chave = pix ? conta.Chave : null, recebedor = pix ? conta.Recebedor : null,
                        status = NomeDoPagamento(resposta.PagamentoStatus), valorInformado = resposta.PagamentoValor,
                        meuValor = DivisaoPorcaoPublica.Calcular(conta, pessoa)
                    });
                }

                return Ok(new
                {
                    dividir = true,
                    pix,
                    chave = pix ? conta.Chave : null,
                    recebedor = pix ? conta.Recebedor : null,
                    status = NomeDoPagamento(resposta.PagamentoStatus),
                    valorInformado = resposta.PagamentoValor,
                    conta = new
                    {
                        convidados = new { homens = conta.Homens, mulheres = conta.Mulheres, criancas = conta.Criancas, naoBebemAlcool = conta.NaoBebemAlcool, naoComemCarne = conta.NaoComemCarne },
                        cobrarCriancas = conta.CobrarCriancas,
                        itens = conta.Itens.Select(i => new { categoria = i.Categoria, nome = i.Nome, valorAproximado = i.ValorAproximado, bebidaAlcoolica = i.BebidaAlcoolica }),
                        nomeados = conta.Nomeados.Where(c => nomeado == null || c.Id != nomeado.Id).Select(DadosDaConta),
                        eu
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao carregar o pagamento do convite público");
                return StatusCode(500, new { mensagem = "Não foi possível carregar o pagamento. Tente de novo." });
            }
        }

        // "Já paguei": só avisa o dono (que confere no extrato); nada muda na conta até ele confirmar.
        [HttpPost("convidados/{id:guid}/pagou")]
        [RequestSizeLimit(512)]
        public async Task<IActionResult> Pagou(string token, Guid id, [FromBody] DadosPagouConvite dados)
        {
            try
            {
                var evento = await ObterEvento(token);
                if (evento == null) return NotFound(new { mensagem = LinkInvalido });
                if (evento.DividirConta != true) return BadRequest(new { mensagem = "Este churrasco não divide a conta." });
                if (!ConviteOpcoesRegras.Tem(evento.Opcoes, OpcoesConvite.Pagamento)) return BadRequest(new { mensagem = OpcaoDesligada });

                var (retorno, informada) = await _acesso.ComTravaDeEdicaoAsync<(IActionResult, ConvidadoPendente?)>(evento.ResultadoId, async () =>
                {
                    var resposta = await _convites.ObterAsync(id, evento.ResultadoId);
                    if (resposta == null || resposta.Status == StatusConvidadoPendente.Recusado)
                        return (NotFound(new { mensagem = "Resposta não encontrada." }), null);

                    if (resposta.PagamentoStatus == StatusPagamentoConvidado.Informado || resposta.PagamentoStatus == StatusPagamentoConvidado.Confirmado)
                        return (Ok(new { status = NomeDoPagamento(resposta.PagamentoStatus) }), null);

                    double? valor = null;
                    if (dados.Valor.HasValue)
                    {
                        if (!double.IsFinite(dados.Valor.Value) || dados.Valor.Value < 0 || dados.Valor.Value > ConvidadoNomeadoValidacao.LimiteValor)
                            return (BadRequest(new { mensagem = "Valor inválido." }), null);
                        valor = Math.Round(dados.Valor.Value, 2);
                    }

                    resposta.PagamentoStatus = StatusPagamentoConvidado.Informado;
                    resposta.PagamentoValor = valor > 0 ? valor : null;
                    await _convites.SalvarAsync();
                    return (Ok(new { status = NomeDoPagamento(resposta.PagamentoStatus) }), resposta);
                });
                // Fora da trava: o aviso ao celular pode demorar.
                if (informada != null) await AvisarPagamento(evento, informada);
                return retorno;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao registrar o pagamento de um convidado");
                return StatusCode(500, new { mensagem = "Não foi possível enviar agora. Tente de novo em instantes." });
            }
        }

        private async Task AvisarPagamento(EventoPublico evento, ConvidadoPendente resposta)
        {
            if (string.IsNullOrEmpty(evento.UsuarioId)) return;
            try
            {
                var quanto = resposta.PagamentoValor.HasValue ? $" R$ {resposta.PagamentoValor.Value.ToString("N2", PtBr)}" : string.Empty;
                var aviso = new Notificacao
                {
                    UsuarioId = evento.UsuarioId,
                    Tipo = TipoNotificacao.Churrasco,
                    Titulo = "Pagamento informado",
                    Texto = $"{resposta.Nome} disse que pagou{quanto}. Confira o extrato.",
                    Destino = $"convidados:{evento.ResultadoId}",
                    Chave = $"pagou:{resposta.Id}:{DateTime.UtcNow.Ticks}"
                };
                if (!await _notificacoes.AdicionarSeNaoExiste(aviso)) return;
                await _notificacoes.LimparExcedentes(evento.UsuarioId);
                await _push.EnviarAsync(aviso);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Não foi possível avisar o dono sobre um pagamento informado");
            }
        }
    }

    public class DadosPagouConvite
    {
        public double? Valor { get; set; }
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
