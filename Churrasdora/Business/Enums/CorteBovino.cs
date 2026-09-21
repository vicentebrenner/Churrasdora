namespace Churrasdora.Business.Enums
{
    public enum CorteBovino
    {
        Picanha, Costela, Fraldinha, Alcatra, ContraFile, Maminha, Vazio, Entrecot, Chuleta, Cupim, FileMignon, Matambre,
        CoxaoMole, CoxaoDuro, Patinho, BifeAncho, BifeChorizo, Peixinho, Lagarto, LinguaBovina
        // Removidos em 2026-09-21 (avaliação de cortes fracos/nicho, card relacionado ao #59):
        // MioloDePaleta (era o ÚLTIMO valor -- remoção segura, não desalinha nada) e Rabada (não
        // era o último -- essa remoção FOI AUTORIZADA explicitamente pelo dono mesmo sabendo do
        // risco, porque os únicos churrascos com esse corte selecionado no banco eram dele mesmo,
        // de teste, sem cliente real afetado. LinguaBovina herdou o índice que era do Rabada.
        // NUNCA reaproveitar essas posições pra um corte novo -- um corte novo sempre vai no final.
    }
}