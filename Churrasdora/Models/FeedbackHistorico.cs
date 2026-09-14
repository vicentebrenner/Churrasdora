using System;

namespace Churrasdora.Business.Models
{
    /// <summary>Snapshot do estado do feedback ANTES de cada edição (não depois), para consulta no painel admin.</summary>
    public class FeedbackHistorico
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid FeedbackId { get; set; }
        public Feedback? Feedback { get; set; }

        public int Estrelas { get; set; }
        public string? Mensagem { get; set; }

        /// <summary>Número sequencial da edição: 0 = Versão Original, 1 = 1ª Edição, 2 = 2ª Edição...</summary>
        public int NumeroEdicao { get; set; }

        public DateTime DataRegistro { get; set; } = DateTime.UtcNow;
    }
}
