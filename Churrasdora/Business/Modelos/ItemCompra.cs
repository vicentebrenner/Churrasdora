using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Modelos
{
    public class ItemCompra : Base
    {
        public string NomeEvento { get; set; } = string.Empty; 
        
        public string Nome { get; set; } = string.Empty;

        public CategoriaItem Categoria { get; set; }

        public double Quantidade { get; set; }
        public string UnidadeMedida { get; set; } = "kg"; 
        public double ValorAproximado { get; set; }
        public bool Comprado { get; set; } = false; 
    }
}