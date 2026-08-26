using System.Collections.Generic;
using System.Linq;
using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models
{
    public class Resultado : Base
    {
        public string NomeEvento { get; set; } = string.Empty;
        public string? LocalEvento { get; set; }
        public string? DataEvento { get; set; }
        public bool IsNoite { get; set; } = false;
        public string? HorarioEvento { get; set; }
        public double TotalCarneKg { get; set; } = 0.0;
        public double TotalPetiscosKg { get; set; } = 0.0;
        public int SacosCarvao { get; set; } = 0;
        public double GramasPorPessoa { get; set; } = 0.0;
        public double ValorTotal => ListaDeCompras?.Sum(item => item.ValorAproximado) ?? 0;
        public double ValorPorPagante { get; set; } = 0.0;

        // Relacionamentos EF Core
        public string? UsuarioId { get; set; }
        public Usuario? Usuario { get; set; }

        public Guid ConfiguracaoId { get; set; }
        public Configuracao Configuracao { get; set; }

        public Guid ConvidadosId { get; set; }
        public Convidados Convidados { get; set; }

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