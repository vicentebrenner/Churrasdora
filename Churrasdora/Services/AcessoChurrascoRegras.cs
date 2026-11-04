using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Services;

public enum AcessoChurrasco { Nenhum, Ajudante, Editor, Dono }

public static class AcessoChurrascoRegras
{
    public static AcessoChurrasco Determinar(string? dono, string? usuario, PapelColaborador? papel)
    {
        if (string.IsNullOrEmpty(usuario)) return AcessoChurrasco.Nenhum;
        if (dono == usuario) return AcessoChurrasco.Dono;
        return papel switch
        {
            PapelColaborador.Ajudante => AcessoChurrasco.Ajudante,
            PapelColaborador.Editor => AcessoChurrasco.Editor,
            _ => AcessoChurrasco.Nenhum
        };
    }

    public static bool Permite(AcessoChurrasco acesso, AcessoChurrasco minimo) =>
        Enum.IsDefined(acesso) && Enum.IsDefined(minimo) && minimo != AcessoChurrasco.Nenhum && acesso >= minimo;

    public static string Nome(AcessoChurrasco acesso) => acesso switch
    {
        AcessoChurrasco.Dono => "dono",
        AcessoChurrasco.Editor => "editor",
        AcessoChurrasco.Ajudante => "ajudante",
        _ => "nenhum"
    };
}
