using System;

namespace Churrasdora.Business.Models
{
    // Snapshot do estado ANTES de cada edição, não depois.
    public class FeedbackHistorico
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        public Guid FeedbackId { get; set; }
        public Feedback? Feedback { get; set; }

        public int Estrelas { get; set; }
        public string? Mensagem { get; set; }

        // 0 = Original, 1 = 1ª edição, 2 = 2ª edição...
        public int NumeroEdicao { get; set; }

        public DateTime DataRegistro { get; set; } = DateTime.UtcNow;
    }
}
