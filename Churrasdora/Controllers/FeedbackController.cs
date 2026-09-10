using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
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
        private readonly ILogger<FeedbackController> _logger;

        // Mesma caixa de e-mail interna já usada para os avisos de novo cadastro.
        private const string EmailNotificacaoFeedback = "avisos@example.com";

        public FeedbackController(IFeedbackRepository feedbackRepository, IEmailSender emailSender, ILogger<FeedbackController> logger)
        {
            _feedbackRepository = feedbackRepository;
            _emailSender = emailSender;
            _logger = logger;
        }

        // [POST] Envia o feedback (1 a 5 estrelas + mensagem opcional) do usuário logado.
        [HttpPost]
        public async Task<IActionResult> Enviar([FromBody] FeedbackModel model)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? string.Empty;
                var nome = User.FindFirstValue("nome") ?? "Usuário";
                var email = User.FindFirstValue(ClaimTypes.Email) ?? string.Empty;

                if (await _feedbackRepository.JaEnviouHoje(userId))
                {
                    return BadRequest(new { mensagem = "Você já enviou um feedback hoje. Só é possível enviar outro feedback amanhã!" });
                }

                await _feedbackRepository.Adicionar(userId, nome, email, model.Estrelas, model.Mensagem);

                NotificarNovoFeedback(nome, email, model.Estrelas, model.Mensagem);

                return Ok(new { mensagem = "Feedback enviado. Obrigado!" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao registrar feedback");
                return StatusCode(500, new { mensagem = "Não foi possível enviar seu feedback." });
            }
        }

        // Dispara em segundo plano — nunca deve atrasar nem falhar o envio do feedback
        // por causa de um problema no e-mail de aviso (mesmo padrão de NotificarNovoCadastro).
        private void NotificarNovoFeedback(string nome, string email, int estrelas, string? mensagem)
        {
            _ = Task.Run(async () =>
            {
                try
                {
                    var estrelasTexto = new string('★', estrelas) + new string('☆', 5 - estrelas);
                    var mensagemHtml = string.IsNullOrWhiteSpace(mensagem)
                        ? ""
                        : $"<p><strong>Mensagem:</strong><br>{WebUtility.HtmlEncode(mensagem)}</p>";

                    var corpoHtml = $@"
                        <div style=""font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #1F1B1A;"">
                            <h2 style=""color: #FF4E00; margin-bottom: 4px;"">🔥 Churrasdora</h2>
                            <p>Novo feedback recebido em {DateTime.UtcNow:dd/MM/yyyy HH:mm} UTC:</p>
                            <p style=""font-size: 22px; letter-spacing: 2px; color: #FFA000;"">{estrelasTexto}</p>
                            <p><strong>Nome:</strong> {WebUtility.HtmlEncode(nome)}<br>
                            <strong>E-mail:</strong> {WebUtility.HtmlEncode(email)}</p>
                            {mensagemHtml}
                        </div>";

                    await _emailSender.EnviarAsync(EmailNotificacaoFeedback, $"Churrasdora — Novo feedback ({estrelas}★)", corpoHtml);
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
}
