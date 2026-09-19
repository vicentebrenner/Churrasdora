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

        // Card #22 -- preço ajustado manualmente pelo usuário PRA ESSE churrasco (ex: comprou na
        // promoção, ou o preço automático tá desatualizado pro mercado que ele usa). Diferente do
        // ajuste manual do admin (PrecoProduto.AjustadoManualmente), que muda o preço de referência
        // pra TODO MUNDO -- esse aqui só sobrescreve ValorAproximado deste item específico, sem
        // tocar em nenhum preço padrão do sistema. Só serve pra mostrar um indicador visual (ver
        // renderizarListaComprasDetalhes em app.js); recalcular o total e a divisão por pessoa não
        // depende dele, os dois já são computados a partir de ValorAproximado (Resultado.ValorTotal
        // é propriedade calculada, e a divisão por pessoa é recalculada no cliente).
        public bool AjustadoPeloUsuario { get; set; } = false;
    }
}