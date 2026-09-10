using System;

namespace Churrasdora.Business.Models
{
    /// <summary>
    /// Feedback (nota de 1 a 5 estrelas + mensagem opcional) enviado por um usuário
    /// logado através do app. Nome/e-mail são guardados aqui no momento do envio
    /// (sem FK pra AspNetUsers) pra o registro sobreviver mesmo se a conta for excluída depois.
    /// Se o usuário excluir a conta, nome/e-mail são anonimizados (ver
    /// AuthController.ExcluirMinhaConta) e só a nota/mensagem permanecem, sem
    /// identificar quem enviou — evita manter dado pessoal de conta já excluída.
    /// </summary>
    public class Feedback
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public string UsuarioId { get; set; } = string.Empty;
        public string NomeUsuario { get; set; } = string.Empty;
        public string EmailUsuario { get; set; } = string.Empty;
        public int Estrelas { get; set; }
        public string? Mensagem { get; set; }
        public DateTime DataCriacao { get; set; } = DateTime.UtcNow;

        /// <summary>Indica se o feedback foi editado após a criação inicial.</summary>
        public bool FoiEditado { get; set; } = false;

        /// <summary>Data e hora da última edição.</summary>
        public DateTime? DataAtualizacao { get; set; }

        /// <summary>Histórico de versões anteriores deste feedback.</summary>
        public System.Collections.Generic.ICollection<FeedbackHistorico> Historico { get; set; } = new System.Collections.Generic.List<FeedbackHistorico>();
    }
}
