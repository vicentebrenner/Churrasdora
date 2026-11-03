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

        // Quanto do item o usuário já comprou. Em item marcado como comprado é a quantidade inteira; só fica
        // parcial depois de editar o churrasco e a quantidade crescer.
        public double QuantidadeComprada { get; set; } = 0;
        public double? QuantidadeSobra { get; set; }
        public bool Faltou { get; set; }

        // O que o sistema calculou na criação do churrasco (botão "Redefinir"). Nulo nos itens que já
        // tinham sido ajustados antes dessas colunas existirem -- esses não têm como voltar.
        public double? QuantidadeOriginal { get; set; }
        public double? ValorOriginal { get; set; }

        // Só os produtos genéricos alcoólicos marcam isso; as bebidas alcoólicas fixas o app reconhece pelo nome.
        public bool BebidaAlcoolica { get; set; } = false;

        // Despesa digitada pelo usuário (gelo, aluguel...): vale 1 unidade com o valor informado e sobrevive a editar o churrasco.
        public bool Avulso { get; set; } = false;
    }
}
