using System;

namespace Churrasdora.Business.Models
{
    // Sem FK pra AspNetUsers -- nome/e-mail duplicados aqui pra sobreviver à exclusão da conta
    // (depois anonimizados, ver AuthController.ExcluirMinhaConta).
    public class Feedback
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public string UsuarioId { get; set; } = string.Empty;
        public string NomeUsuario { get; set; } = string.Empty;
        public string EmailUsuario { get; set; } = string.Empty;
        public int Estrelas { get; set; }
        public string? Mensagem { get; set; }
        public DateTime DataCriacao { get; set; } = DateTime.UtcNow;

        public bool FoiEditado { get; set; } = false;

        public DateTime? DataAtualizacao { get; set; }

        public System.Collections.Generic.ICollection<FeedbackHistorico> Historico { get; set; } = new System.Collections.Generic.List<FeedbackHistorico>();
    }
}
