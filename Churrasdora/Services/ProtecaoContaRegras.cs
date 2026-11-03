namespace Churrasdora.Business.Services;

public static class ProtecaoContaRegras
{
    public const int LimiteChurrascos = 100;
    public const string LimiteChurrascosMensagem = "Você chegou ao limite de 100 churrascos. Exclua algum para criar outro.";
    public static bool LoginRecente(long? emitidoEm, long agora) => emitidoEm.HasValue && agora - emitidoEm.Value <= 600;
}
