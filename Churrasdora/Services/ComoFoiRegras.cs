namespace Churrasdora.Business.Services;

public static class ComoFoiRegras
{
    public static string? Validar(double? sobra, bool faltou, double quantidade, bool avulso)
    {
        if (avulso) return "Despesas avulsas não têm resposta de como foi.";
        if (sobra.HasValue && (!double.IsFinite(sobra.Value) || sobra < 0 || sobra > quantidade))
            return "A sobra deve ficar entre zero e a quantidade planejada do item.";
        if (sobra > 0 && faltou) return "Escolha se sobrou ou faltou: as duas respostas não podem ser usadas juntas.";
        return null;
    }
}
