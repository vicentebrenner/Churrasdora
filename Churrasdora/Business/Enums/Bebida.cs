namespace Churrasdora.Business.Enums
{
    public enum Bebida
    {
        Cerveja,
        Agua,
        Refrigerante,
        Suco,
        Vinho,
        AguaDeCoco,
        Isotonico,
        Energetico,
        // Card #59 fase 2 (2026-09-21), testados ao vivo contra Zaffari/Atacadão/Muffato.
        CervejaSemAlcool,
        ChaGelado,
        // Ice (tipo Skol Beats/Smirnoff Ice) -- entra na divisão de custo de bebida alcoólica do
        // card #52 (é bebida alcoólica de verdade), ver NOMES_BEBIDA_ALCOOLICA em app.js.
        Ice,
        // Água com Gás -- NUNCA reaproveitar a troca automática pro formato galão de 5L
        // (AguaGalao, card #53) -- confirmado ao vivo que não existe galão de água com gás no
        // mercado. Fica só em garrafa pequena, tratada como extra opcional (mesmo padrão de
        // AguaDeCoco), não como substituto da Água comum.
        AguaComGas
    }
}
