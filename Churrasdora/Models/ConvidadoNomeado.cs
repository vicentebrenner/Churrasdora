using System;
using System.Collections.Generic;
using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models
{
    public class ConvidadoNomeado : Base
    {
        public Guid ResultadoId { get; set; }

        public string Nome { get; set; } = string.Empty;
        public TipoConvidado Tipo { get; set; }
        public bool NaoBebeAlcool { get; set; }
        public bool NaoComeCarne { get; set; }
        public bool NaoPaga { get; set; }
        public bool ConfirmouPresenca { get; set; }
        public bool JaPagou { get; set; }

        // Itens do churrasco que a pessoa leva, no formato "categoria|nome" (ver ConvidadoNomeadoValidacao.ChaveDoItem).
        public List<string> Leva { get; set; } = new List<string>();
    }
}
