namespace Churrasdora.Business.Enums
{
    public enum CorteFrango
    {
        Coxa, Sobrecoxa, Asa, Peito, Tulipa, CoxinhaDaAsa, FileDePeito,
        FrangoInteiro, Sassami, FrangoPassarinho, FileDeCoxa, MeioDaAsa, PeitoComOsso
        // PontaDaAsa removido em 2026-09-21 -- nunca existiu como produto separado nas 3 fontes do
        // scraper (sempre vem embutido em "Asa"/"Meio da Asa"), e o único churrasco com esse corte
        // selecionado no banco era de teste do próprio dono, sem cliente real afetado. PeitoComOsso
        // herdou o índice que era do PontaDaAsa.
    }
}