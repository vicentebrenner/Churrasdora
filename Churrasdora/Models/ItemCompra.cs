using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models
{
    public class ItemCompra : Base
    {
        public string NomeEvento { get; set; } = string.Empty;

        public Guid ResultadoId { get; set; }
        public Resultado Resultado { get; set; }

        public string Nome { get; set; } = string.Empty;

        public CategoriaItem Categoria { get; set; }

        public double Quantidade { get; set; }
        public string UnidadeMedida { get; set; } = "kg";
        public double ValorAproximado { get; set; }
        public bool Comprado { get; set; } = false;

        // Só indicador visual (ícone de editar) -- não afeta cálculo, que depende só de ValorAproximado.
        public bool AjustadoPeloUsuario { get; set; } = false;

        // Só indicador visual do botão de quantidade; o valor acompanha a quantidade pelo preço unitário.
        public bool QuantidadeAjustadaPeloUsuario { get; set; } = false;
    }
}