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
        public int? DuracaoHoras { get; set; }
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

        // Itens que o usuário tirou da lista à mão ("categoria|nome"), pra editar o churrasco não trazer eles de volta.
        [System.Text.Json.Serialization.JsonIgnore]
        public List<string> ItensRemovidos { get; set; } = new List<string>();

        public static string ChaveDoItem(ItemCompra item) => $"{(int)item.Categoria}|{item.Nome}";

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

        // ItemCompra.Nome guarda o nome de EXIBIÇÃO ("Frango Inteiro"), não o do enum.
        public static double? PesoUnidadeKg(string nomeItem) => nomeItem switch
        {
            "Frango Inteiro" or "FrangoInteiro" => PesoMedioFrangoInteiroKg,
            "Leitão" or "Leitao" => PesoMedioLeitaoKg,
            _ => null
        };

        private static double ConverterParaKg(ItemCompra item)
        {
            if (item.UnidadeMedida == "kg") return item.Quantidade;
            var pesoUnidade = PesoUnidadeKg(item.Nome);
            return pesoUnidade.HasValue ? item.Quantidade * pesoUnidade.Value : 0;
        }
    }
}