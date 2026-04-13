using System.Collections.Generic;
using System.Linq;
using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Modelos
{
    public class Resultado : Base
    {
        public string NomeEvento { get; set; } = string.Empty;
        public double TotalCarneKg { get; set; } = 0.0;
        public double TotalPetiscosKg { get; set; } = 0.0;
        public int SacosCarvao { get; set; } = 0;
        public double GramasPorPessoa { get; set; } = 0.0;
        public double ValorTotal => ListaDeCompras.Sum(item => item.ValorAproximado);
        public double ValorPorPagante { get; set; } = 0.0;

        public List<ItemCompra> ListaDeCompras { get; set; } = new List<ItemCompra>();

        public void CalcularDivisaoPorPagante(Convidados convidados)
        {
            int pagantes = convidados.CalcularTotalPagantes();
            if (pagantes > 0)
            {
                ValorPorPagante = ValorTotal / pagantes;
            }
        }

        public int CalcularItensYaComprados()
        {
            return ListaDeCompras.Count(item => item.Comprado);
        }

        public IEnumerable<IGrouping<CategoriaItem, ItemCompra>> ObterItensAgrupados()
        {
            return ListaDeCompras.GroupBy(item => item.Categoria);
        }
    }
}