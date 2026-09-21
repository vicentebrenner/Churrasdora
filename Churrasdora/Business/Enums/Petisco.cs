namespace Churrasdora.Business.Enums
{
    public enum Petisco
    {
        PaoDeAlho, Coracaozinho, Salsichao, Linguica, Farofa, Pao, QueijoCoalho, Maionese, Vinagrete, BatataAssada, AbacaxiAssado, SalGrosso, Arroz,
        LinguicaCalabresa, LinguicaToscana, LinguicaSuina, LinguicaCuiabana, PaoDeQueijo, MilhoAssado, Torresmo, Mandioca,
        Provolone, Coxinha,
        BananaAssada, Kibe, BolinhoDeAipim, PimentaBiquinho, AlhoFrito,
        // Card #59 (2026-09-21) -- SalGrosso acima permanece no enum (nunca remover/reordenar,
        // ver regra do card #33), mas passa a ser exibido via categoria Tempero (Business/Enums/Tempero.cs)
        // em vez desta lista -- ver OrdemExibicaoPetisco em app.js, que já não inclui mais o índice dele.
        Bacon, BatataFrita, AneisDeCebola, PolentaFrita,
    }
}