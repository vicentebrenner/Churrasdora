namespace Churrasdora.Business.Enums
{
    // Categoria nova (card #59, 2026-09-21) -- molhos/condimentos líquidos/pastosos, separados
    // de Petisco por fazerem mais sentido como "acabamento" do prato do que prato em si.
    public enum Molho
    {
        MolhoBarbecue, MolhoChimichurri,
        // Fase 2 (2026-09-21) -- Vinagrete e Maionese são os MESMOS itens que já existiam em
        // Petisco (Business/Enums/Petisco.cs), reposicionados pra Molho -- os índices antigos
        // continuam existindo lá (nunca remover/reordenar) só pra churrascos já salvos.
        Vinagrete, Maionese,
        MolhoDeAlho, MolhoDePimenta, Ketchup, Mostarda, MaioneseVerde,
        // Ajuste de ingredientes (2026-09-21) -- Mostarda e Mel testado ao vivo, produto real
        // (molho pronto, não a mesma coisa que Mostarda pura acima).
        MostardaComMel
    }
}
