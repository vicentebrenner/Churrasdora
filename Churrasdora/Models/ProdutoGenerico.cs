using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models
{
    public class ProdutoGenerico : Base
    {
        public string Nome { get; set; } = string.Empty;
        public CategoriaItem Categoria { get; set; } = CategoriaItem.Outros;
        public UnidadeProduto Unidade { get; set; } = UnidadeProduto.Unidade;
        public PublicoProduto Publico { get; set; } = PublicoProduto.Todos;

        // Kg e Litro: quanto uma pessoa consome. Unidade e Pacote: quantas pessoas uma unidade serve.
        public double Rendimento { get; set; }

        // Por unidade escolhida (kg, litro, unidade ou pacote).
        public decimal Preco { get; set; }

        // Só vale pra Categoria Bebida: decide se o item entra na divisão do valor por bebida alcoólica.
        public bool Alcoolico { get; set; }

        public bool Ativo { get; set; } = true;
        public int Ordem { get; set; }
    }
}
