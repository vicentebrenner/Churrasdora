using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Security.Claims;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Linq;
using System;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces;
using Churrasdora.Data;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class ChurrascoController : ControllerBase
    {
        private readonly ICalculadoraService _calculadora;
        private readonly ApplicationDbContext _db;
        private readonly AcessoChurrascoService _acesso;
        private readonly ClimaService _clima;
        private readonly IResultadoRepository _resultadoRepository;
        private readonly IConvidadoNomeadoRepository _convidadoRepository;
        private readonly IConviteRepository _conviteRepository;
        private readonly IDicaRepository _dicaRepository;
        private readonly INotificacaoRepository _notificacaoRepository;
        private readonly UserManager<Usuario> _userManager;
        private readonly ILogger<ChurrascoController> _logger;

        public ChurrascoController(ICalculadoraService calculadora, ClimaService clima, IResultadoRepository resultadoRepository, IConvidadoNomeadoRepository convidadoRepository, IConviteRepository conviteRepository, IDicaRepository dicaRepository, INotificacaoRepository notificacaoRepository, UserManager<Usuario> userManager, ILogger<ChurrascoController> logger, ApplicationDbContext db, AcessoChurrascoService acesso)
        {
            _calculadora = calculadora;
            _db = db;
            _acesso = acesso;
            _clima = clima;
            _resultadoRepository = resultadoRepository;
            _convidadoRepository = convidadoRepository;
            _conviteRepository = conviteRepository;
            _dicaRepository = dicaRepository;
            _notificacaoRepository = notificacaoRepository;
            _userManager = userManager;
            _logger = logger;
        }

        // O aviso é só um complemento: se falhar, a ação do churrasco já aconteceu e não pode virar erro.
        private async Task AvisarChurrasco(string? userId, string titulo, string nomeEvento, string? horario, Guid? churrascoId)
        {
            if (userId == null || User.IsInRole("SuperAdmin")) return;
            try
            {
                await _notificacaoRepository.Adicionar(new Notificacao
                {
                    UsuarioId = userId,
                    Tipo = TipoNotificacao.Churrasco,
                    Titulo = titulo,
                    Texto = NotificacaoValidacao.TextoDoChurrasco(nomeEvento, horario),
                    Destino = churrascoId.HasValue ? $"churrasco:{churrascoId}" : null
                });
                await _notificacaoRepository.LimparExcedentes(userId);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Não foi possível registrar a notificação do churrasco");
            }
        }

        private async Task LimparLembretes(string? userId, Guid churrascoId, bool churrascoExcluido = false)
        {
            if (userId == null || User.IsInRole("SuperAdmin")) return;
            try
            {
                await _notificacaoRepository.RemoverLembretesDoChurrasco(userId, churrascoId);
                if (churrascoExcluido) await _notificacaoRepository.DesvincularChurrasco(userId, churrascoId);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Não foi possível limpar os lembretes do churrasco {Id}", churrascoId);
            }
        }

        // Editar recria o churrasco (e a lista de convidados vai junto no delete em cascata): devolve a lista com o que cada um leva que ainda existe.
        private async Task RestaurarConvidadosNomeados(List<ConvidadoNomeado> convidados, Resultado novoResultado)
        {
            if (convidados.Count == 0) return;

            var chaves = novoResultado.ListaDeCompras.Select(ConvidadoNomeadoValidacao.ChaveDoItem).ToHashSet();
            foreach (var convidado in convidados)
            {
                convidado.Leva = ConvidadoNomeadoValidacao.ManterExistentes(convidado.Leva, chaves);
                convidado.LevaDetalhes = LevaDetalhes.Manter(convidado.LevaDetalhes, convidado.Leva);
            }

            await _convidadoRepository.AdicionarAsync(convidados);
        }

        // Temperatura prevista para o dia e o horário do churrasco (só com ponto no mapa e data). Falhou = o serviço de clima não respondeu.
        private async Task<(int? Temperatura, bool Falhou)> TemperaturaPrevista(RequisicaoChurrasco request)
        {
            if (!request.Latitude.HasValue || !request.Longitude.HasValue) return (null, false);
            var (previsao, falhou) = await _clima.ObterAsync(request.Latitude.Value, request.Longitude.Value, request.DataEvento, request.HorarioEvento, request.DuracaoHoras, HttpContext.RequestAborted);
            return (previsao?.Temperatura, falhou);
        }

        private ActionResult? ValidarRequisicao(RequisicaoChurrasco request)
        {
            var erro = RequisicaoChurrascoRegras.Validar(request);
            return erro == null ? null : BadRequest(new { mensagem = erro });
        }

        [HttpPost("orcamento")]
        [RequestSizeLimit(65536)]
        [EnableRateLimiting("orcamento")]
        public async Task<IActionResult> CompararOrcamento([FromBody] RequisicaoOrcamento request)
        {
            var validacao = new RequisicaoChurrasco { Convidados = request.Convidados!, DuracaoHoras = request.DuracaoHoras,
                Configuracao = new() { MargemExtra = request.MargemExtra, CalcularCarvao = request.CalcularCarvao } };
            var erro = RequisicaoChurrascoRegras.Validar(validacao) ?? CardapiosPorOrcamento.Validar(request.OrcamentoPorPessoa);
            if (erro != null) return BadRequest(new { mensagem = erro });
            request.Convidados!.SincronizarTotais();
            var opcoes = new List<OpcaoOrcamento>();
            foreach (var faixa in CardapiosPorOrcamento.Faixas())
            {
                var calculo = await _calculadora.CalcularComReferencias(faixa.Selecao.Configuracao(request.MargemExtra, request.CalcularCarvao), request.Convidados, faixa.Nome, request.DuracaoHoras);
                opcoes.Add(CardapiosPorOrcamento.Apresentar(faixa, calculo, request.Convidados.CalcularTotalPessoas(), request.OrcamentoPorPessoa));
            }
            return Ok(new { opcoes });
        }

        [HttpGet("dicas")]
        public async Task<IActionResult> ListarDicas()
        {
            try
            {
                var dicas = await _dicaRepository.ObterTodas();
                return Ok(dicas.Select(d => d.Texto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar dicas do dia");
                return StatusCode(500, new { mensagem = "Erro ao carregar as dicas." });
            }
        }

        [HttpPost]
        [RequestSizeLimit(65536)]
        public async Task<ActionResult<Resultado>> CriarChurrasco([FromBody] RequisicaoChurrasco request)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                // Checa se a conta ainda existe antes de calcular/salvar — evita violação de FK em
                // Resultados.UsuarioId se a conta foi excluída em outro lugar enquanto esse token
                // (ainda válido) continuava em uso.
                if (await _userManager.FindByIdAsync(userId!) == null)
                {
                    return Unauthorized(new { mensagem = "Sua conta não existe mais. Faça login novamente." });
                }

                var requisicaoInvalida = ValidarRequisicao(request);
                if (requisicaoInvalida != null) return requisicaoInvalida;

                if (!User.IsInRole("SuperAdmin") && await _resultadoRepository.ContarChurrascosPorUsuarioIdAsync(userId!) >= ProtecaoContaRegras.LimiteChurrascos)
                    return BadRequest(new { mensagem = ProtecaoContaRegras.LimiteChurrascosMensagem });

                request.Convidados?.SincronizarTotais();

                var (temperatura, _) = await TemperaturaPrevista(request);
                var ajusteHistorico = request.Configuracao.UsarHistorico ? await _resultadoRepository.ObterAjusteHistoricoAsync(userId!) : null;
                var resultado = await _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento, request.DuracaoHoras, CalculadoraService.AjusteBebidaPorCalor(temperatura), ajusteHistorico);

                resultado.TemperaturaNoCalculo = temperatura;
                resultado.UsuarioId = userId;
                resultado.Configuracao = request.Configuracao;
                resultado.Convidados = request.Convidados;
                resultado.LocalEvento = request.LocalEvento;
                resultado.Latitude = request.Latitude;
                resultado.Longitude = request.Longitude;
                resultado.DataEvento = request.DataEvento;
                resultado.IsNoite = request.IsNoite;
                resultado.HorarioEvento = request.HorarioEvento;
                resultado.DuracaoHoras = request.DuracaoHoras;

                // Nunca confia no Id vindo do cliente (mass assignment) — gera Ids novos sempre.
                resultado.Id = Guid.NewGuid();
                resultado.ConfiguracaoId = Guid.NewGuid();
                resultado.Configuracao.Id = resultado.ConfiguracaoId;
                resultado.ConvidadosId = Guid.NewGuid();
                resultado.Convidados.Id = resultado.ConvidadosId;

                if (User.IsInRole("SuperAdmin")) await _resultadoRepository.AdicionarResultadoAsync(resultado);
                else if (!await _resultadoRepository.AdicionarResultadoComLimiteAsync(resultado))
                    return BadRequest(new { mensagem = ProtecaoContaRegras.LimiteChurrascosMensagem });
                await AvisarChurrasco(userId, "Churrasco criado", resultado.NomeEvento, resultado.HorarioEvento, resultado.Id);

                return Ok(resultado);
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException pgEx && pgEx.SqlState == PostgresErrorCodes.ForeignKeyViolation)
            {
                // Rede de segurança para a janela de corrida entre a checagem acima e este INSERT.
                _logger.LogWarning(ex, "Tentativa de criar churrasco com UsuarioId que não existe mais (conta excluída)");
                return Unauthorized(new { mensagem = "Sua conta não existe mais. Faça login novamente." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar churrasco");
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpGet]
        public async Task<ActionResult<IEnumerable<Resultado>>> ListarChurrascos()
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var resultados = await _resultadoRepository.ObterResultadosPorUsuarioIdAsync(userId);

                return Ok(resultados);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao carregar histórico do usuário");
                return StatusCode(500, new { mensagem = "Erro ao carregar histórico." });
            }
        }

        private async Task<object> DadosDoChurrasco(Resultado resultado)
        {
            var acesso = _acesso.Atual!;
            var nome = acesso.Papel == AcessoChurrasco.Dono ? null : await _db.Users.AsNoTracking()
                .Where(u => u.Id == acesso.DonoId).Select(u => u.Nome).SingleOrDefaultAsync();
            return ChurrascoColaboracaoDto.De(resultado, acesso.Papel,
                acesso.Papel == AcessoChurrasco.Dono ? null : ChurrascoColaboracaoDto.PrimeiroNome(nome));
        }

        [HttpGet("{id}")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Ajudante)]
        public async Task<ActionResult<Resultado>> ObterChurrasco(Guid id)
        {
            try
            {
                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);

                var resultado = await _resultadoRepository.ObterResultadoComDetalhesAsync(id, userId);

                if (resultado == null)
                {
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                }

                return Ok(await DadosDoChurrasco(resultado));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao buscar churrasco {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao buscar churrasco." });
            }
        }

        [HttpPut("{id}")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor)]
        [RequestSizeLimit(65536)]
        public async Task<ActionResult<Resultado>> AtualizarChurrasco(Guid id, [FromBody] RequisicaoChurrasco request)
        {
            try
            {
                var requisicaoInvalida = ValidarRequisicao(request);
                if (requisicaoInvalida != null) return requisicaoInvalida;

                request.Convidados?.SincronizarTotais();

                var usuario = User.FindFirstValue(ClaimTypes.NameIdentifier);
                var (temperatura, climaFalhou) = await TemperaturaPrevista(request);
                var ajusteCalor = CalculadoraService.AjusteBebidaPorCalor(temperatura);
                AcessoAoChurrasco? acesso = null;
                var resultadoAtualizado = await _resultadoRepository.ExecutarEmTransacaoAsync<Resultado?>(async () =>
                {
                    await _acesso.BloquearEdicaoAsync(id);
                    acesso = await _acesso.ObterAcessoAsync(id, usuario);
                    if (acesso == null || !AcessoChurrascoRegras.Permite(acesso.Papel, AcessoChurrasco.Editor)) return null;
                    var churrascoExistente = await _resultadoRepository.ObterResultadoComDetalhesAsync(id, acesso.DonoId);
                    if (churrascoExistente == null) { acesso = null; return null; }

                    if (climaFalhou && churrascoExistente.TemperaturaNoCalculo.HasValue)
                    {
                        temperatura = churrascoExistente.TemperaturaNoCalculo;
                        ajusteCalor = churrascoExistente.AjusteCalorPercentual;
                    }
                    var ajusteHistorico = request.Configuracao.UsarHistorico
                        ? await _resultadoRepository.ObterAjusteHistoricoAsync(acesso.DonoId, id) : null;

                    var itensAnteriores = ChecklistEdicao.Capturar(churrascoExistente.ListaDeCompras.Where(i => !i.Avulso));
                    var avulsos = churrascoExistente.ListaDeCompras.Where(i => i.Avulso).Select(CopiarAvulso).ToList();
                    var convidadosAnteriores = await _convidadoRepository.ListarSemRastreioAsync(id);
                    var respostasAnteriores = await _conviteRepository.ListarTodosSemRastreioAsync(id);

                    var colaboradores = await _db.ColaboradoresChurrasco.AsNoTracking().Where(c => c.ResultadoId == id).ToListAsync();
                    var convites = await _db.ConvitesColaboracao.AsNoTracking().Where(c => c.ResultadoId == id).ToListAsync();

                    await _resultadoRepository.RemoverResultadoAsync(churrascoExistente);

                    var porcoes = PorcaoRegras.Calcular(request.Convidados, convidadosAnteriores);
                    var novoResultado = await _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento, request.DuracaoHoras, ajusteCalor, ajusteHistorico, porcoes);
                    novoResultado.TemperaturaNoCalculo = temperatura;
                    ChecklistEdicao.Aplicar(itensAnteriores, novoResultado.ListaDeCompras);
                    foreach (var avulso in avulsos)
                    {
                        avulso.NomeEvento = novoResultado.NomeEvento;
                        novoResultado.ListaDeCompras.Add(avulso);
                    }

                    novoResultado.UsuarioId = acesso.DonoId;
                    novoResultado.Configuracao = request.Configuracao;
                    novoResultado.Convidados = request.Convidados;
                    novoResultado.LocalEvento = request.LocalEvento;
                    novoResultado.Latitude = request.Latitude;
                    novoResultado.Longitude = request.Longitude;
                    novoResultado.DataEvento = request.DataEvento;
                    novoResultado.IsNoite = request.IsNoite;
                    novoResultado.HorarioEvento = request.HorarioEvento;
                    novoResultado.DuracaoHoras = request.DuracaoHoras;
                    novoResultado.DividirConta = churrascoExistente.DividirConta;
                    novoResultado.CobrarCriancas = churrascoExistente.CobrarCriancas;
                    novoResultado.PagantesManual = churrascoExistente.PagantesManual;
                    novoResultado.ChavePix = churrascoExistente.ChavePix;
                    novoResultado.TextoEventoEditado = churrascoExistente.TextoEventoEditado;
                    novoResultado.TextoEventoBase = churrascoExistente.TextoEventoBase;
                    novoResultado.PixPublico = churrascoExistente.PixPublico;
                    novoResultado.LinkConvidadoToken = churrascoExistente.LinkConvidadoToken;
                    novoResultado.ConviteOpcoes = churrascoExistente.ConviteOpcoes;
                    novoResultado.PrazoConvite = churrascoExistente.PrazoConvite;

                    novoResultado.Id = id;
                    novoResultado.ConfiguracaoId = Guid.NewGuid();
                    novoResultado.Configuracao.Id = novoResultado.ConfiguracaoId;
                    novoResultado.ConvidadosId = Guid.NewGuid();
                    novoResultado.Convidados.Id = novoResultado.ConvidadosId;

                    novoResultado.DataCriacao = DateTime.UtcNow;
                    novoResultado.Configuracao.DataCriacao = DateTime.UtcNow;
                    novoResultado.Convidados.DataCriacao = DateTime.UtcNow;
                    foreach (var item in novoResultado.ListaDeCompras)
                    {
                        item.DataCriacao = DateTime.UtcNow;
                    }

                    await _resultadoRepository.AdicionarResultadoAsync(novoResultado);
                    await RestaurarConvidadosNomeados(convidadosAnteriores, novoResultado);
                    if (respostasAnteriores.Count > 0) await _conviteRepository.AdicionarAsync(respostasAnteriores);
                    _db.ColaboradoresChurrasco.AddRange(colaboradores);
                    _db.ConvitesColaboracao.AddRange(convites);
                    await _db.SaveChangesAsync();
                    return novoResultado;
                });
                if (resultadoAtualizado == null) return AcessoChurrascoService.Negar(acesso);
                _acesso.Atual = acesso;
                await LimparLembretes(acesso!.DonoId, id);
                await AvisarChurrasco(acesso.DonoId, "Churrasco atualizado", resultadoAtualizado.NomeEvento, resultadoAtualizado.HorarioEvento, id);

                return Ok(await DadosDoChurrasco(resultadoAtualizado));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao atualizar churrasco {Id}", id);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        public record ComoFoiRequest(double? Sobra, bool Faltou);
        public record ItensCompradosRequest(bool Comprado, List<Guid>? Ids);

        [HttpPatch("{id}/itens/comprado")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Ajudante)]
        public async Task<IActionResult> AtualizarItensComprados(Guid id, [FromBody] ItensCompradosRequest request)
        {
            if (request.Ids == null || request.Ids.Count > 500)
                return BadRequest(new { mensagem = "Informe até 500 itens para marcar de uma vez." });
            var (existe, atualizados) = await _acesso.ComTravaDeEdicaoAsync(id, () => _resultadoRepository.AtualizarItensCompradosAsync(
                id, AcessoChurrascoService.DonoAutorizado(HttpContext)!, request.Comprado, request.Ids.Distinct().ToArray()));
            if (!existe) return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
            return Ok(new { atualizados, ignorados = request.Ids.Count - atualizados });
        }

        [HttpGet("ajuste-historico")]
        public async Task<IActionResult> ObterAjusteHistorico([FromQuery] Guid? excluirId = null) =>
            Ok(await _resultadoRepository.ObterAjusteHistoricoAsync(User.FindFirstValue(ClaimTypes.NameIdentifier)!, excluirId));

        [HttpGet("{id:guid}/ajuste-historico")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor)]
        public async Task<IActionResult> ObterAjusteHistoricoDoChurrasco(Guid id) =>
            Ok(await _resultadoRepository.ObterAjusteHistoricoAsync(AcessoChurrascoService.DonoAutorizado(HttpContext), id));

        [HttpPatch("item/{itemId}/como-foi")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor, "itemId", item: true)]
        public async Task<IActionResult> AtualizarComoFoi(Guid itemId, [FromBody] ComoFoiRequest request)
        {
            var (existe, erro) = await _resultadoRepository.AtualizarComoFoiAsync(
                itemId, AcessoChurrascoService.DonoAutorizado(HttpContext)!, request.Sobra, request.Faltou);
            if (!existe) return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
            if (erro != null) return BadRequest(new { mensagem = erro });
            return Ok(new { mensagem = "Resposta salva." });
        }

        [HttpPatch("item/{itemId}/comprado")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Ajudante, "itemId", item: true)]
        public async Task<IActionResult> AlternarItemComprado(Guid itemId, [FromBody] AlternarCompradoRequest request)
        {
            try
            {
                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);

                var atualizado = await _acesso.ComTravaDeEdicaoAsync(_acesso.Atual!.ResultadoId,
                    () => _resultadoRepository.AtualizarItemCompradoAsync(itemId, userId, request.Comprado));

                if (!atualizado)
                {
                    return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
                }

                return Ok(new { mensagem = "Atualizado." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao marcar item {ItemId} como comprado", itemId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPatch("item/{itemId}/preco")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor, "itemId", item: true)]
        public async Task<IActionResult> AjustarPrecoItem(Guid itemId, [FromBody] AjustarPrecoRequest request)
        {
            try
            {
                if (!double.IsFinite(request.NovoValor) || request.NovoValor < 0 || request.NovoValor > ConvidadoNomeadoValidacao.LimiteValor)
                {
                    return BadRequest(new { mensagem = "Informe um preço entre R$ 0,00 e R$ 100.000,00." });
                }

                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);

                var atualizado = await _resultadoRepository.AjustarPrecoItemAsync(itemId, userId, request.NovoValor);

                if (!atualizado)
                {
                    return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
                }

                return Ok(new { mensagem = "Preço ajustado." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao ajustar preço do item {ItemId}", itemId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPatch("item/{itemId}/quantidade")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor, "itemId", item: true)]
        public async Task<IActionResult> AjustarQuantidadeItem(Guid itemId, [FromBody] AjustarQuantidadeRequest request)
        {
            try
            {
                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);

                var (item, erro) = await _resultadoRepository.AjustarQuantidadeItemAsync(itemId, userId, request.Quantidade);

                if (erro != null)
                {
                    return BadRequest(new { mensagem = erro });
                }

                if (item == null)
                {
                    return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
                }

                return Ok(new { quantidade = item.Quantidade, valorAproximado = item.ValorAproximado, quantidadeAjustadaPeloUsuario = item.QuantidadeAjustadaPeloUsuario, comprado = item.Comprado, quantidadeComprada = item.QuantidadeComprada });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao ajustar quantidade do item {ItemId}", itemId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPatch("item/{itemId}/redefinir")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor, "itemId", item: true)]
        public async Task<IActionResult> RedefinirItem(Guid itemId)
        {
            try
            {
                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);

                var (item, erro) = await _resultadoRepository.RedefinirItemAsync(itemId, userId);

                if (erro != null)
                {
                    return BadRequest(new { mensagem = erro });
                }

                if (item == null)
                {
                    return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
                }

                return Ok(new { quantidade = item.Quantidade, valorAproximado = item.ValorAproximado, quantidadeAjustadaPeloUsuario = false, ajustadoPeloUsuario = false, comprado = item.Comprado, quantidadeComprada = item.QuantidadeComprada });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao redefinir item {ItemId}", itemId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPatch("{id}/carne/{categoria}")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor)]
        public async Task<ActionResult<Resultado>> AjustarPesoCarneCategoria(Guid id, CategoriaItem categoria, [FromBody] AjustarPesoRequest request)
        {
            try
            {
                if (categoria is not (CategoriaItem.CarneBovina or CategoriaItem.CarneFrango or CategoriaItem.CarneSuina or CategoriaItem.CarneCordeiro))
                {
                    return BadRequest(new { mensagem = "Categoria de carne inválida." });
                }

                if (double.IsNaN(request.PesoKg) || double.IsInfinity(request.PesoKg) || request.PesoKg < 0.1 || request.PesoKg > 1000)
                {
                    return BadRequest(new { mensagem = "Informe uma quantidade entre 0,1 kg e 1.000 kg." });
                }

                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);

                var ajustado = await _resultadoRepository.AjustarPesoCategoriaAsync(id, userId, categoria, request.PesoKg);

                if (!ajustado)
                {
                    return NotFound(new { mensagem = "Churrasco ou categoria não encontrados." });
                }

                var atualizado = await _resultadoRepository.ObterResultadoComDetalhesAsync(id, userId);
                return Ok(atualizado == null ? null : await DadosDoChurrasco(atualizado));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao ajustar peso da categoria {Categoria} do churrasco {Id}", categoria, id);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        private static ItemCompra CopiarAvulso(ItemCompra i) => new()
        {
            Id = i.Id,
            Nome = i.Nome,
            Categoria = i.Categoria,
            Quantidade = i.Quantidade,
            UnidadeMedida = i.UnidadeMedida,
            ValorAproximado = i.ValorAproximado,
            Comprado = i.Comprado,
            AjustadoPeloUsuario = i.AjustadoPeloUsuario,
            QuantidadeAjustadaPeloUsuario = i.QuantidadeAjustadaPeloUsuario,
            QuantidadeComprada = i.QuantidadeComprada,
            QuantidadeSobra = i.QuantidadeSobra,
            Faltou = i.Faltou,
            QuantidadeOriginal = i.QuantidadeOriginal,
            ValorOriginal = i.ValorOriginal,
            Avulso = true
        };

        [HttpPost("{id}/avulsos")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor)]
        public async Task<IActionResult> AdicionarItemAvulso(Guid id, [FromBody] ItemAvulsoRequest request)
        {
            try
            {
                var nome = ConvidadoNomeadoValidacao.NormalizarNome(request.Nome);
                if (nome == null)
                {
                    return BadRequest(new { mensagem = "Informe o nome da despesa." });
                }
                if (nome.Length > ConvidadoNomeadoValidacao.LimiteNome)
                {
                    return BadRequest(new { mensagem = $"O nome pode ter no máximo {ConvidadoNomeadoValidacao.LimiteNome} caracteres." });
                }

                var valor = double.IsFinite(request.Valor) ? Math.Round(request.Valor, 2) : 0;
                if (valor < 0.01 || valor > 100000)
                {
                    return BadRequest(new { mensagem = "Informe um valor entre R$ 0,01 e R$ 100.000,00." });
                }

                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);
                var (item, erro) = await _resultadoRepository.AdicionarItemAvulsoAsync(id, userId, nome, valor);
                if (erro != null)
                {
                    return BadRequest(new { mensagem = erro });
                }
                if (item == null)
                {
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                }

                return Ok(new { id = item.Id });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao adicionar despesa avulsa no churrasco {Id}", id);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpDelete("item/{itemId}")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Editor, "itemId", item: true)]
        public async Task<IActionResult> RemoverItemCompra(Guid itemId)
        {
            try
            {
                var userId = AcessoChurrascoService.DonoAutorizado(HttpContext);

                var removido = await _resultadoRepository.RemoverItemCompraAsync(itemId, userId);

                if (!removido)
                {
                    return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
                }

                return Ok(new { mensagem = "Item removido." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover item {ItemId}", itemId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpDelete("{id}")]
        [ExigirAcessoChurrasco(AcessoChurrasco.Dono)]
        public async Task<IActionResult> DeletarChurrasco(Guid id)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var resultado = await _resultadoRepository.ObterResultadoComDetalhesAsync(id, userId);

                if (resultado == null)
                {
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                }

                await _resultadoRepository.RemoverResultadoAsync(resultado);
                await LimparLembretes(userId, id, churrascoExcluido: true);
                await AvisarChurrasco(userId, "Churrasco excluído", resultado.NomeEvento, null, null);

                return Ok(new { mensagem = "Churrasco deletado com sucesso" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao deletar churrasco {Id}", id);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }

    public class RequisicaoOrcamento
    {
        public Convidados? Convidados { get; set; }
        public int? DuracaoHoras { get; set; }
        public double MargemExtra { get; set; }
        public bool CalcularCarvao { get; set; } = true;
        public double? OrcamentoPorPessoa { get; set; }
    }

    public class RequisicaoChurrasco
    {
        public string NomeEvento { get; set; } = "Churrasco";
        public string? LocalEvento { get; set; }
        public double? Latitude { get; set; }
        public double? Longitude { get; set; }
        public string? DataEvento { get; set; }
        public bool IsNoite { get; set; } = false;
        public string? HorarioEvento { get; set; }
        public int? DuracaoHoras { get; set; }
        public Convidados Convidados { get; set; } = new();
        public Configuracao Configuracao { get; set; } = new();
    }

    public class AlternarCompradoRequest
    {
        public bool Comprado { get; set; }
    }

    public class ItemAvulsoRequest
    {
        public string? Nome { get; set; }
        public double Valor { get; set; }
    }

    public class AjustarPrecoRequest
    {
        public double NovoValor { get; set; }
    }

    public class AjustarQuantidadeRequest
    {
        public double Quantidade { get; set; }
    }

    public class AjustarPesoRequest
    {
        public double PesoKg { get; set; }
    }
}
