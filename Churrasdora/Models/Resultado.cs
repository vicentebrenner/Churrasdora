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
        // Antes era um campo salvo (setado uma vez em CalculadoraService.Calcular, no momento da
        // criação) e nunca mais recalculado -- achado do dono: remover um item de carne do
        // Checklist deixava esse número "errado" (mostrando o total de antes da remoção),
        // enquanto ValorTotal (preço, linha de baixo) já recalculava certinho por já ser
        // propriedade calculada -- uma inconsistência visível entre os dois números do mesmo
        // card. Virou propriedade calculada, mesmo padrão de ValorTotal, somando só os itens de
        // carne que CONTINUAM na lista.
        public double TotalCarneKg => ListaDeCompras?
            .Where(item => item.Categoria == CategoriaItem.CarneBovina
                || item.Categoria == CategoriaItem.CarneFrango
                || item.Categoria == CategoriaItem.CarneSuina)
            .Sum(ConverterParaKg) ?? 0;

        public double TotalPetiscosKg { get; set; } = 0.0;
        public int SacosCarvao { get; set; } = 0;
        public double GramasPorPessoa { get; set; } = 0.0;
        public double ValorTotal => ListaDeCompras?.Sum(item => item.ValorAproximado) ?? 0;
        public double ValorPorPagante { get; set; } = 0.0;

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