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
        public double TotalCarneKg => ListaDeCompras?
            .Where(item => item.Categoria == CategoriaItem.CarneBovina
                || item.Categoria == CategoriaItem.CarneFrango
                || item.Categoria == CategoriaItem.CarneSuina
                || item.Categoria == CategoriaItem.CarneCordeiro)
            .Sum(ConverterParaKg) ?? 0;

        public double ValorTotal => ListaDeCompras?.Sum(item => item.ValorAproximado) ?? 0;

        public string? UsuarioId { get; set; }
        public Usuario? Usuario { get; set; }

        public Guid ConfiguracaoId { get; set; }
        public Configuracao Configuracao { get; set; }

        public Guid ConvidadosId { get; set; }
        public Convidados Convidados { get; set; }

        public List<ItemCompra> ListaDeCompras { get; set; } = new List<ItemCompra>();

        public int CalcularItensYaComprados()
        {
            return ListaDeCompras.Count(item => item.Comprado);
        }

        public IEnumerable<IGrouping<CategoriaItem, ItemCompra>> ObterItensAgrupados()
        {
            return ListaDeCompras.GroupBy(item => item.Categoria);
        }

        // Duplica PesoMedioFrangoInteiroKg/PesoMedioLeitaoKg de CalculadoraService -- manter em
        // sincronia se mudar lá.
        private const double PesoMedioFrangoInteiroKg = 1.8;
        private const double PesoMedioLeitaoKg = 7.0;

        private static double ConverterParaKg(ItemCompra item)
        {
            if (item.UnidadeMedida == "kg") return item.Quantidade;
            if (item.Nome == "FrangoInteiro") return item.Quantidade * PesoMedioFrangoInteiroKg;
            if (item.Nome == "Leitao") return item.Quantidade * PesoMedioLeitaoKg;
            return 0;
        }
    }
}