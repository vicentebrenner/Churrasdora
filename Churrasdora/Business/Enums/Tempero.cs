namespace Churrasdora.Business.Enums
{
    // SalGrosso é o mesmo item de Petisco.cs (índice antigo lá nunca pode ser removido/reordenado).
    public enum Tempero
    {
        SalGrosso, PimentaDoReino,
        // PimentaBiquinho e AlhoFrito também existem em Petisco.cs (índices antigos preservados lá).
        PimentaBiquinho, AlhoFrito,
        Paprica, Alecrim, Oregano, Cominho, AlhoPicado, TemperoProntoParaCarne, MolhoIngles, Limao,
        // Cominho não é mais oferecido na tela (nunca remover/reordenar) -- só removido do OrdemExibicaoTempero em app.js.
        TemperoVerde, SalDeParrilla, AzeiteDeOliva
    }
}
