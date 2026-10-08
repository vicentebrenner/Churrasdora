using System;
using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models
{
    public enum StatusConvidadoPendente
    {
        Pendente = 0,
        Aprovado = 1,
        Recusado = 2
    }

    // Resposta que um convidado mandou pelo link público: só vira ConvidadoNomeado (e entra na conta) quando o dono aprova.
    public class ConvidadoPendente : Base
    {
        public Guid ResultadoId { get; set; }

        public string Nome { get; set; } = string.Empty;
        public TipoConvidado Tipo { get; set; }
        public bool NaoBebeAlcool { get; set; }
        public bool NaoComeCarne { get; set; }

        public StatusConvidadoPendente Status { get; set; }

        // Preenchido ao aprovar: liga a resposta ao convidado criado na lista do dono.
        public Guid? ConvidadoNomeadoId { get; set; }
    }
}
