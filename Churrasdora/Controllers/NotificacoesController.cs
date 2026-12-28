using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class NotificacoesController : ControllerBase
    {
        private const string MensagemSuperAdmin = "O Super Admin não usa as notificações do app.";

        private const int ChanceDeChuvaParaAvisar = 40;
        private const int DiasDeAntecedenciaDaChuva = 3;
        private const int MaximoDeChurrascosPorConsultaDeChuva = 5;

        private readonly INotificacaoRepository _notificacaoRepository;
        private readonly ClimaService _clima;
        private readonly PushService _push;
        private readonly ILogger<NotificacoesController> _logger;

        public NotificacoesController(INotificacaoRepository notificacaoRepository, ClimaService clima, PushService push, ILogger<NotificacoesController> logger)
        {
            _notificacaoRepository = notificacaoRepository;
            _clima = clima;
            _push = push;
            _logger = logger;
        }

        private string? UsuarioId => User.FindFirstValue(ClaimTypes.NameIdentifier);

        [HttpGet]
        public async Task<IActionResult> Listar()
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();

                if (User.IsInRole("SuperAdmin"))
                    return Ok(new { itens = Array.Empty<object>(), naoLidas = 0 });

                await GerarLembretes(usuarioId);
                await GerarAvisosDeChuva(usuarioId);

                var itens = await _notificacaoRepository.ListarDoUsuario(usuarioId);
                return Ok(new
                {
                    itens = itens.Select(i => new { id = i.Id, tipo = i.Tipo, titulo = i.Titulo, texto = i.Texto, destino = i.Destino, data = i.Data, lida = i.Lida }),
                    naoLidas = itens.Count(i => !i.Lida)
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar notificações");
                return StatusCode(500, new { mensagem = "Erro ao carregar as notificações." });
            }
        }

        [HttpPost("{id}/lida")]
        public async Task<IActionResult> MarcarLida(Guid id)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();
                if (User.IsInRole("SuperAdmin")) return BadRequest(new { mensagem = MensagemSuperAdmin });

                if (!await _notificacaoRepository.MarcarLida(usuarioId, id))
                    return NotFound(new { mensagem = "Notificação não encontrada." });
                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao marcar notificação {Id} como lida", id);
                return StatusCode(500, new { mensagem = "Erro ao atualizar a notificação." });
            }
        }

        [HttpPost("lidas")]
        public async Task<IActionResult> MarcarTodasLidas()
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();
                if (User.IsInRole("SuperAdmin")) return BadRequest(new { mensagem = MensagemSuperAdmin });

                await _notificacaoRepository.MarcarTodasLidas(usuarioId);
                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao marcar notificações como lidas");
                return StatusCode(500, new { mensagem = "Erro ao atualizar as notificações." });
            }
        }

        [HttpPost("dispositivo")]
        [RequestSizeLimit(2048)]
        public async Task<IActionResult> RegistrarDispositivo([FromBody] DadosDispositivo dados)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();
                if (User.IsInRole("SuperAdmin")) return BadRequest(new { mensagem = MensagemSuperAdmin });
                if (!_push.Configurado) return StatusCode(503, new { mensagem = "Os avisos no celular ainda não estão disponíveis." });
                if (!PushService.TokenValido(dados.Token)) return BadRequest(new { mensagem = "Aparelho inválido." });

                await _push.RegistrarAsync(usuarioId, dados.Token!);
                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao registrar um aparelho para avisos");
                return StatusCode(500, new { mensagem = "Não consegui ligar os avisos. Tente de novo." });
            }
        }

        // Sem login: ao sair por sessão expirada, o aparelho ainda precisa parar de receber avisos. Só quem tem o token do aparelho consegue.
        [HttpPost("dispositivo/remover")]
        [AllowAnonymous]
        [RequestSizeLimit(2048)]
        public async Task<IActionResult> RemoverDispositivo([FromBody] DadosDispositivo dados)
        {
            try
            {
                if (PushService.TokenValido(dados.Token)) await _push.RemoverAsync(dados.Token!);
                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover um aparelho dos avisos");
                return StatusCode(500, new { mensagem = "Não consegui desligar os avisos. Tente de novo." });
            }
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Dispensar(Guid id)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();
                if (User.IsInRole("SuperAdmin")) return BadRequest(new { mensagem = MensagemSuperAdmin });

                if (!await _notificacaoRepository.Dispensar(usuarioId, id))
                    return NotFound(new { mensagem = "Notificação não encontrada." });
                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover notificação {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao remover a notificação." });
            }
        }

        [HttpDelete]
        public async Task<IActionResult> DispensarTodas()
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();
                if (User.IsInRole("SuperAdmin")) return BadRequest(new { mensagem = MensagemSuperAdmin });

                await _notificacaoRepository.DispensarTodas(usuarioId);
                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao limpar notificações");
                return StatusCode(500, new { mensagem = "Erro ao limpar as notificações." });
            }
        }

        // Churrasco com ponto no mapa nos próximos dias e chance de chuva alta: um aviso por churrasco e por dia (a Chave impede repetir).
        private async Task GerarAvisosDeChuva(string usuarioId)
        {
            try
            {
                var agoraBr = DateTime.UtcNow.AddHours(-3);
                var hoje = agoraBr.ToString("yyyy-MM-dd");
                var amanha = agoraBr.AddDays(1).ToString("yyyy-MM-dd");
                var limite = agoraBr.AddDays(DiasDeAntecedenciaDaChuva).ToString("yyyy-MM-dd");

                var churrascos = (await _notificacaoRepository.ChurrascosEntre(usuarioId, hoje, limite))
                    .Where(c => c.Latitude.HasValue && c.Longitude.HasValue)
                    .Where(c => !(c.DataEvento == hoje && TimeSpan.TryParse(c.HorarioEvento, out var inicio)
                        && agoraBr.TimeOfDay > inicio + TimeSpan.FromHours(c.DuracaoHoras ?? ClimaService.DuracaoPadraoHoras)))
                    .OrderBy(c => c.DataEvento)
                    .Take(MaximoDeChurrascosPorConsultaDeChuva)
                    .ToList();

                var previsoes = await Task.WhenAll(churrascos.Select(c =>
                    _clima.ObterAsync(c.Latitude!.Value, c.Longitude!.Value, c.DataEvento, c.HorarioEvento, c.DuracaoHoras, HttpContext.RequestAborted)));

                var criouAlgum = false;
                for (var i = 0; i < churrascos.Count; i++)
                {
                    var c = churrascos[i];
                    var previsao = previsoes[i].Item1;
                    if (previsao == null || previsao.ChanceDeChuva < ChanceDeChuvaParaAvisar) continue;

                    var ehHoje = c.DataEvento == hoje;
                    var temHorario = TimeSpan.TryParse(c.HorarioEvento, out var horario);

                    var quando = ehHoje ? "hoje" : c.DataEvento == amanha ? "amanhã" : DateTime.ParseExact(c.DataEvento!, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture).ToString("dd/MM");
                    var criou = await _notificacaoRepository.AdicionarSeNaoExiste(new Notificacao
                    {
                        UsuarioId = usuarioId,
                        Tipo = TipoNotificacao.Lembrete,
                        Titulo = "Pode chover no seu churrasco",
                        Texto = $"{NotificacaoValidacao.TextoDoChurrasco(c.NomeEvento, temHorario ? c.HorarioEvento : null)} · {previsao.ChanceDeChuva}% de chuva {quando}",
                        Destino = $"churrasco:{c.Id}",
                        Chave = $"chuva:{c.Id}:{hoje}"
                    });
                    criouAlgum |= criou;
                }

                if (criouAlgum) await _notificacaoRepository.LimparExcedentes(usuarioId);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Não foi possível gerar os avisos de chuva");
            }
        }

        // Data e horário do churrasco são relógio de parede brasileiro (sem fuso); o servidor roda em UTC e o Brasil não tem horário de verão.
        private async Task GerarLembretes(string usuarioId)
        {
            try
            {
                var agoraBr = DateTime.UtcNow.AddHours(-3);
                var hoje = agoraBr.ToString("yyyy-MM-dd");
                var amanha = agoraBr.AddDays(1).ToString("yyyy-MM-dd");

                var criouAlgum = false;
                foreach (var c in await _notificacaoRepository.ChurrascosEntre(usuarioId, hoje, amanha))
                {
                    var ehHoje = c.DataEvento == hoje;
                    var temHorario = TimeSpan.TryParse(c.HorarioEvento, out var horario);

                    if (ehHoje && temHorario && agoraBr.TimeOfDay > horario + TimeSpan.FromHours(6)) continue;

                    var criou = await _notificacaoRepository.AdicionarSeNaoExiste(new Notificacao
                    {
                        UsuarioId = usuarioId,
                        Tipo = TipoNotificacao.Lembrete,
                        Titulo = ehHoje ? "Seu churrasco é hoje!" : "Seu churrasco é amanhã!",
                        Texto = NotificacaoValidacao.TextoDoChurrasco(c.NomeEvento, temHorario ? c.HorarioEvento : null),
                        Destino = $"churrasco:{c.Id}",
                        Chave = $"lembrete-{(ehHoje ? "hoje" : "amanha")}:{c.Id}"
                    });
                    criouAlgum |= criou;
                }

                if (criouAlgum) await _notificacaoRepository.LimparExcedentes(usuarioId);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Não foi possível gerar os lembretes de churrasco");
            }
        }
    }

    public class DadosDispositivo
    {
        public string? Token { get; set; }
    }

    public class NovidadeModel
    {
        public string? Titulo { get; set; }
        public string? Texto { get; set; }
        public string? Destino { get; set; }

        // Momento (UTC) em que a novidade passa a aparecer; nulo = publicar agora.
        public DateTime? PublicarEm { get; set; }
    }

    public static class NotificacaoValidacao
    {
        public const int LimiteTitulo = 60;
        public const int LimiteTexto = 200;
        public const int LimiteNovidades = 100;

        // Telas do app pra onde uma novidade pode levar (o app mapeia cada nome pra uma seção); nunca link livre.
        public static readonly string[] DestinosPermitidos = { "home", "calculadora", "historico", "perfil", "combos" };

        public static string TextoDoChurrasco(string nomeEvento, string? horario)
        {
            var nome = nomeEvento.Trim();
            if (nome.Length > 80) nome = nome.Substring(0, 80) + "…";
            return string.IsNullOrWhiteSpace(horario) ? nome : $"{nome} · {horario}h";
        }

        public const int LimiteAgendamentoDias = 365;

        // Novidade já publicada não muda de data; a agendada pode trocar de data ou virar "publicar agora" (PublicarEm nulo).
        public static string? Aplicar(NovidadeModel modelo, Notificacao novidade, bool nova)
        {
            var agora = DateTime.UtcNow;
            DateTime? novaData = null;

            if (nova || novidade.DataCriacao > agora)
            {
                if (modelo.PublicarEm.HasValue)
                {
                    var quando = DateTime.SpecifyKind(modelo.PublicarEm.Value.ToUniversalTime(), DateTimeKind.Unspecified);
                    if (quando <= agora) return "A data de publicação precisa ser futura.";
                    if (quando > agora.AddDays(LimiteAgendamentoDias)) return $"Agende com no máximo {LimiteAgendamentoDias} dias de antecedência.";
                    novaData = quando;
                }
                else
                {
                    novaData = agora;
                }
            }

            var titulo = (modelo.Titulo ?? string.Empty).Trim();
            var texto = (modelo.Texto ?? string.Empty).Trim();
            var destino = string.IsNullOrWhiteSpace(modelo.Destino) ? null : modelo.Destino.Trim();

            if (titulo.Length == 0 || titulo.Length > LimiteTitulo)
                return $"O título deve ter de 1 a {LimiteTitulo} caracteres.";
            if (texto.Length == 0 || texto.Length > LimiteTexto)
                return $"O texto deve ter de 1 a {LimiteTexto} caracteres.";
            if (destino != null && !DestinosPermitidos.Contains(destino))
                return "Tela de destino inválida.";

            novidade.Titulo = titulo;
            novidade.Texto = texto;
            novidade.Destino = destino;
            novidade.Tipo = TipoNotificacao.Novidade;
            novidade.UsuarioId = null;
            if (novaData.HasValue) novidade.DataCriacao = novaData.Value;
            return null;
        }

        // DataCriacao de uma novidade é o momento da publicação (futuro = agendada).
        public static object Projetar(Notificacao n, AlcanceNovidade? alcance = null) => new
        {
            id = n.Id,
            titulo = n.Titulo,
            texto = n.Texto,
            destino = n.Destino,
            data = n.DataCriacao,
            agendada = n.DataCriacao > DateTime.UtcNow,
            lidas = alcance?.Lidas ?? 0,
            removidas = alcance?.Removidas ?? 0
        };
    }
}
