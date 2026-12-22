using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System;
using System.ComponentModel.DataAnnotations;
using System.Net;
using System.Security.Claims;
using System.Threading.Tasks;
using Churrasdora.Interfaces;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class FeedbackController : ControllerBase
    {
        private readonly IFeedbackRepository _feedbackRepository;
        private readonly IEmailSender _emailSender;
        private readonly Churrasdora.Business.Services.ControleEnviosEmail _controleEnvios;
        private readonly ILogger<FeedbackController> _logger;

        private readonly IConfiguration _configuration;

        // Quem avalia sem ter conta usa um id aleatório que o próprio aparelho guarda; o prefixo
        // separa esses registros dos de usuários reais (e o admin conta quantos vieram assim).
        public const string PrefixoSemConta = "anonimo:";
        public const string NomeSemConta = "Usuário sem conta";

        public FeedbackController(IFeedbackRepository feedbackRepository, IEmailSender emailSender, ILogger<FeedbackController> logger, Churrasdora.Business.Services.ControleEnviosEmail controleEnvios, IConfiguration configuration)
        {
            _configuration = configuration;
            _feedbackRepository = feedbackRepository;
            _emailSender = emailSender;
            _logger = logger;
            _controleEnvios = controleEnvios;
        }

        [HttpGet("meu")]
        public async Task<IActionResult> ObterMeuFeedback()
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
                var feedback = await _feedbackRepository.ObterPorUsuarioId(userId);

                if (feedback == null)
                {
                    return Ok(new { existe = false });
                }

                return Ok(new
                {
                    existe = true,
                    estrelas = feedback.Estrelas,
                    mensagem = feedback.Mensagem,
                    foiEditado = feedback.FoiEditado,
                    dataCriacao = feedback.DataCriacao,
                    dataAtualizacao = feedback.DataAtualizacao
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao obter meu feedback");
                return StatusCode(500, new { mensagem = "Erro ao buscar dados do feedback." });
            }
        }

        [HttpPost]
        [EnableRateLimiting("feedback")]
        public async Task<IActionResult> Enviar([FromBody] FeedbackModel model)
        {
            try
            {
                if (model.Estrelas < 3 && string.IsNullOrWhiteSpace(model.Mensagem))
                    return BadRequest(new { mensagem = "Conte o motivo: a descrição é obrigatória para menos de 3 estrelas." });

                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
                var nome = User.FindFirstValue("nome") ?? "Usuário";
                var email = User.FindFirstValue(ClaimTypes.Email) ?? string.Empty;

                var feedbackExistente = await _feedbackRepository.ObterPorUsuarioId(userId);
                bool eEdicao = feedbackExistente != null;

                if (feedbackExistente != null
                    && feedbackExistente.Estrelas == model.Estrelas
                    && MensagemNormalizada(feedbackExistente.Mensagem) == MensagemNormalizada(model.Mensagem))
                    return Ok(new { mensagem = "Nada foi alterado no seu feedback.", editado = false, semAlteracao = true });

                await _feedbackRepository.AdicionarOuAtualizar(userId, nome, email, model.Estrelas, model.Mensagem);

                if (_controleEnvios.TentarReservar($"feedback_email_{userId}", TimeSpan.FromHours(1)))
                    NotificarNovoFeedback(nome, email, model.Estrelas, model.Mensagem, eEdicao);

                return Ok(new { mensagem = eEdicao ? "Feedback atualizado com sucesso!" : "Feedback enviado. Obrigado!", editado = eEdicao });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao registrar feedback");
                return StatusCode(500, new { mensagem = "Não foi possível salvar seu feedback." });
            }
        }

        [HttpPost("anonimo")]
        [AllowAnonymous]
        [EnableRateLimiting("feedback")]
        public async Task<IActionResult> EnviarSemConta([FromBody] FeedbackSemContaModel model)
        {
            try
            {
                if (!Guid.TryParseExact(model.IdAnonimo, "D", out var idAnonimo) || idAnonimo == Guid.Empty)
                    return BadRequest(new { mensagem = "Identificação inválida." });
                if (model.Estrelas < 3 && string.IsNullOrWhiteSpace(model.Mensagem))
                    return BadRequest(new { mensagem = "Conte o motivo: a descrição é obrigatória para menos de 3 estrelas." });

                var userId = PrefixoSemConta + idAnonimo.ToString("D");
                var feedbackExistente = await _feedbackRepository.ObterPorUsuarioId(userId);
                bool eEdicao = feedbackExistente != null;

                if (feedbackExistente != null
                    && feedbackExistente.Estrelas == model.Estrelas
                    && MensagemNormalizada(feedbackExistente.Mensagem) == MensagemNormalizada(model.Mensagem))
                    return Ok(new { mensagem = "Nada foi alterado no seu feedback.", editado = false, semAlteracao = true });

                await _feedbackRepository.AdicionarOuAtualizar(userId, NomeSemConta, string.Empty, model.Estrelas, model.Mensagem?.Trim());

                if (_controleEnvios.TentarReservar($"feedback_email_{userId}", TimeSpan.FromHours(1)))
                    NotificarNovoFeedback(NomeSemConta, "(sem conta)", model.Estrelas, model.Mensagem, eEdicao);

                return Ok(new { mensagem = eEdicao ? "Feedback atualizado com sucesso!" : "Feedback enviado. Obrigado!", editado = eEdicao });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao registrar feedback sem conta");
                return StatusCode(500, new { mensagem = "Não foi possível salvar seu feedback." });
            }
        }

        // Quem avaliou sem conta e depois entrou (ou criou a conta) no mesmo aparelho: a avaliação passa a ser da conta.
        // Só quem tem o código guardado no aparelho consegue reivindicá-la; se a conta já avaliou, nada muda.
        [HttpPost("vincular-anonimo")]
        [EnableRateLimiting("feedback")]
        public async Task<IActionResult> VincularSemConta([FromBody] FeedbackVinculoModel model)
        {
            try
            {
                if (!Guid.TryParseExact(model.IdAnonimo, "D", out var idAnonimo) || idAnonimo == Guid.Empty)
                    return BadRequest(new { mensagem = "Identificação inválida." });

                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
                if (string.IsNullOrEmpty(userId)) return Unauthorized();

                if (await _feedbackRepository.ObterPorUsuarioId(userId) != null)
                    return Ok(new { vinculado = false });

                var nome = User.FindFirstValue("nome") ?? "Usuário";
                var email = User.FindFirstValue(ClaimTypes.Email) ?? string.Empty;
                var vinculado = await _feedbackRepository.VincularAUsuario(PrefixoSemConta + idAnonimo.ToString("D"), userId, nome, email);
                return Ok(new { vinculado });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao vincular feedback sem conta");
                return StatusCode(500, new { mensagem = "Não foi possível vincular seu feedback." });
            }
        }

        private static string? MensagemNormalizada(string? mensagem) =>
            string.IsNullOrWhiteSpace(mensagem) ? null : mensagem.Trim();

        private void NotificarNovoFeedback(string nome, string email, int estrelas, string? mensagem, bool eEdicao)
        {
            var destino = _configuration["App:EmailAvisos"];
            if (string.IsNullOrWhiteSpace(destino)) destino = _configuration["SuperAdmin:Email"]!;

            _ = Task.Run(async () =>
            {
                try
                {
                    var estrelasTexto = new string('★', estrelas) + new string('☆', 5 - estrelas);
                    var mensagemHtml = string.IsNullOrWhiteSpace(mensagem)
                        ? ""
                        : $"<p><strong>Mensagem:</strong><br>{WebUtility.HtmlEncode(mensagem)}</p>";
                    var acaoTexto = eEdicao ? "Feedback atualizado (edição)" : "Novo feedback recebido";

                    var corpoHtml = $@"
                        <div style=""font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #1F1B1A;"">
                            <h2 style=""color: #FF4E00; margin-bottom: 4px;"">🔥 Churrasdora</h2>
                            <p>{acaoTexto} em {DateTime.UtcNow:dd/MM/yyyy HH:mm} UTC:</p>
                            <p style=""font-size: 22px; letter-spacing: 2px; color: #FFA000;"">{estrelasTexto}</p>
                            <p><strong>Nome:</strong> {WebUtility.HtmlEncode(nome)}<br>
                            <strong>E-mail:</strong> {WebUtility.HtmlEncode(email)}</p>
                            {mensagemHtml}
                        </div>";

                    var assunto = eEdicao
                        ? $"Churrasdora — Feedback editado ({estrelas}★)"
                        : $"Churrasdora — Novo feedback ({estrelas}★)";

                    await _emailSender.EnviarAsync(destino, assunto, corpoHtml);
                    _logger.LogInformation("E-mail de notificação de feedback enviado com sucesso");
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Erro ao enviar e-mail de notificação de feedback");
                }
            });
        }
    }

    public class FeedbackModel
    {
        [Range(1, 5, ErrorMessage = "Selecione de 1 a 5 estrelas.")]
        public int Estrelas { get; set; }

        [StringLength(2000, ErrorMessage = "Mensagem muito longa (máximo 2000 caracteres).")]
        public string? Mensagem { get; set; }
    }

    public class FeedbackSemContaModel : FeedbackModel
    {
        [Required, StringLength(36)]
        public string IdAnonimo { get; set; } = string.Empty;
    }

    public class FeedbackVinculoModel
    {
        [Required, StringLength(36)]
        public string IdAnonimo { get; set; } = string.Empty;
    }
}
