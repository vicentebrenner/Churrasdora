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

    public const int DiasAparelhoLembrado = 30;

    // Aparelho em que o código do autenticador já foi digitado: "expiração.assinatura". Trocar a senha ou o segredo do 2FA invalida todos.
    public static string LembrarAparelho(string chaveJwt, string senha, string segredoTotp, long expiraEm) =>
        $"{expiraEm}." + Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(chaveJwt), Encoding.UTF8.GetBytes($"aparelho:{expiraEm}:{MarcaDaSenha(chaveJwt, senha)}:{segredoTotp}")));

    public static bool AparelhoLembrado(string? valor, string chaveJwt, string senha, string segredoTotp, long agora) =>
        long.TryParse(valor?.Split('.')[0], out var expiraEm) && expiraEm > agora
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(valor!), Encoding.UTF8.GetBytes(LembrarAparelho(chaveJwt, senha, segredoTotp, expiraEm)));
}
