namespace Churrasdora.Business.Enums
{
    // Categoria nova (card #59, 2026-09-21) -- condimentos sólidos usados em pouca quantidade
    // pra temperar a carne, separados de Petisco. SalGrosso é o mesmo item que já existia em
    // Petisco (Business/Enums/Petisco.cs) -- aquele índice antigo continua existindo (nunca
    // remover/reordenar enum já salvo), só deixou de ser exibido na tela de Petisco.
    public enum Tempero
    {
        SalGrosso, PimentaDoReino,
        // Fase 2 (2026-09-21) -- PimentaBiquinho e AlhoFrito são os MESMOS itens que já existiam
        // em Petisco, reposicionados pra Tempero (índices antigos preservados lá).
        PimentaBiquinho, AlhoFrito,
        Paprica, Alecrim, Oregano, Cominho, AlhoPicado, TemperoProntoParaCarne, MolhoIngles, Limao
    }
}
