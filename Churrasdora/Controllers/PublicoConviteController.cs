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
        private readonly ILogger<PublicoConviteController> _logger;

        public PublicoConviteController(IConviteRepository convites, ILogger<PublicoConviteController> logger)
        {
            _convites = convites;
            _logger = logger;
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
                return Ok(new { id = novo.Id, nome = novo.Nome, status = NomeDoStatus(novo.Status) });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao registrar a resposta de um convidado");
                return StatusCode(500, new { mensagem = "Não foi possível enviar agora. Tente de novo em instantes." });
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

    public class DadosRespostaConvite
    {
        public Guid? Id { get; set; }
        public string? Nome { get; set; }
        public TipoConvidado Tipo { get; set; }
        public bool NaoBebeAlcool { get; set; }
        public bool NaoComeCarne { get; set; }
    }
}
