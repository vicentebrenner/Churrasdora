using System;

namespace Churrasdora.Business.Models
{
    /// <summary>
    /// Histórico de revisões/edições de um feedback.
    /// Armazena o estado do feedback antes de cada edição para consulta no painel admin.
    /// </summary>
    public class FeedbackHistorico
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        /// <summary>ID do feedback pai a que este histórico pertence.</summary>
        public Guid FeedbackId { get; set; }
        public Feedback? Feedback { get; set; }

        public int Estrelas { get; set; }
        public string? Mensagem { get; set; }

        /// <summary>Número sequencial da edição: 0 = Versão Original, 1 = 1ª Edição, 2 = 2ª Edição...</summary>
        public int NumeroEdicao { get; set; }

        /// <summary>Data e hora em que a versão foi registrada/modificada.</summary>
        public DateTime DataRegistro { get; set; } = DateTime.UtcNow;
    }
}
