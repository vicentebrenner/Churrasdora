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
        public PorcaoConvidado Porcao { get; set; } = PorcaoConvidado.Media;
        public bool NaoBebeAlcool { get; set; }
        public bool NaoComeCarne { get; set; }
        public bool NaoPaga { get; set; }
        public string? MotivoNaoPaga { get; set; }

        // Só vale quando o churrasco tem PagantesManual: a pessoa é uma das que pagam.
        public bool PagaManual { get; set; }
        public bool ConfirmouPresenca { get; set; }
        public bool JaPagou { get; set; }

        // Quanto a pessoa realmente entregou (nulo = não pagou, ou marcou "pagou" antes do valor ser guardado) e quanto
        // quer pagar a mais para ajudar os outros; a divisão desconta a ajuda do que os demais pagam.
        public double? ValorPago { get; set; }
        public double Ajuda { get; set; }

        // Itens do churrasco que a pessoa leva, no formato "categoria|nome" (ver ConvidadoNomeadoValidacao.ChaveDoItem).
        public List<string> Leva { get; set; } = new List<string>();

        // Como cada item levado entra na conta (modo e custo), no formato de LevaDetalhes; itens sem detalhe não mexem na divisão.
        public List<string> LevaDetalhes { get; set; } = new List<string>();
    }
}
