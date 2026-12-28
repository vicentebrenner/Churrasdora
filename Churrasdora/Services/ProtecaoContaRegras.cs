using System.Security.Cryptography;
using System.Text;

namespace Churrasdora.Business.Services;

public static class ProtecaoContaRegras
{
    public const int LimiteChurrascos = 100;
    public const string LimiteChurrascosMensagem = "Você chegou ao limite de 100 churrascos. Exclua algum para criar outro.";
    public static bool LoginRecente(long? emitidoEm, long agora) => emitidoEm.HasValue && agora - emitidoEm.Value <= 600;

    // Vai no token do Super Admin: trocar a senha muda a marca e derruba os tokens antigos.
    public static string MarcaDaSenha(string chaveJwt, string senha) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(chaveJwt), Encoding.UTF8.GetBytes("superadmin:" + senha)));
}
