namespace Churrasdora.Business.Enums
{
    // Categoria nova (2026-09-21) -- clássico de churrasco gaúcho/tradicional que faltava no app
    // (nenhum corte de carne fora Bovino/Suíno/Frango). Cabrito foi avaliado junto (também
    // clássico, forte no Nordeste) mas testado ao vivo e não tem NENHUM produto real nas 3 fontes
    // do scraper (Zaffari/Atacadão/Muffato são redes do Sul/atacado nacional, não focadas no
    // Nordeste) -- fica de fora por enquanto, só Cordeiro (que tem produto real em todos os
    // cortes) entra nesta rodada.
    public enum CorteCordeiro
    {
        CostelaDeCordeiro, PernilDeCordeiro, PaletaDeCordeiro, CarreDeCordeiro
    }
}
