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
        // Card #59 fase 2 (2026-09-21) -- Maionese, Vinagrete, PimentaBiquinho e AlhoFrito acima
        // permanecem no enum (mesma regra de nunca remover/reordenar), mas migraram pra
        // Molho/Tempero -- ver OrdemExibicaoPetisco em app.js.
        CebolaAssada, PimentaoAssado, Croquete, BolinhoDeQueijo, BolinhoDeBacalhau,
        // MaioneseDeBatata (2026-09-21) -- reaberto depois de descartado na fase 2: mesmo caso do
        // Vinagrete (achado do dono), prato específico e reconhecível sem produto único vendido
        // no mercado -- preço manual, sem entrada no scraper (ver PrecosFallback.cs).
        MaioneseDeBatata,
    }
}