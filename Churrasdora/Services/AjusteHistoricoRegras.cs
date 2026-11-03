using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Services;

public record ItemHistorico(CategoriaItem Categoria, double Quantidade, double? QuantidadeSobra, bool Faltou, bool Avulso = false);
public record EventoHistorico(string DataEvento, DateTime DataCriacao, List<ItemHistorico> Itens);
public record AjusteHistorico(int Percentual, int BaseadoEm);

public static class AjusteHistoricoRegras
{
    public static string? Grupo(CategoriaItem categoria) => categoria switch
    {
        CategoriaItem.CarneBovina or CategoriaItem.CarneFrango or CategoriaItem.CarneSuina or CategoriaItem.CarneCordeiro => "carnes",
        CategoriaItem.Bebida => "bebidas",
        CategoriaItem.Petisco => "petiscos",
        _ => null
    };

    public static double Fator(IReadOnlyDictionary<string, AjusteHistorico>? ajustes, string? grupo) =>
        grupo != null && ajustes != null && ajustes.TryGetValue(grupo, out var ajuste)
            ? 1 + Math.Clamp(ajuste.Percentual, -20, 10) / 100.0 : 1;

    public static Dictionary<string, AjusteHistorico> Calcular(IEnumerable<EventoHistorico> eventos, DateOnly hoje)
    {
        var ultimos = eventos.Where(e => DateOnly.TryParseExact(e.DataEvento, "yyyy-MM-dd", out var data) && data < hoje
                && e.Itens.Any(Respondido))
            .OrderByDescending(e => e.DataEvento).ThenByDescending(e => e.DataCriacao).Take(5).ToList();
        var ajustes = new Dictionary<string, AjusteHistorico>();
        foreach (var grupo in new[] { "carnes", "bebidas", "petiscos" })
        {
            var fracoes = new List<double>();
            foreach (var evento in ultimos)
            {
                var itens = evento.Itens.Where(i => Respondido(i) && Grupo(i.Categoria) == grupo).ToList();
                var quantidade = itens.Sum(i => i.Quantidade);
                if (quantidade <= 0) continue;
                fracoes.Add(itens.Sum(i => i.Faltou ? -.1 * i.Quantidade : i.QuantidadeSobra ?? 0) / quantidade);
            }
            if (fracoes.Count < 2) continue;
            var media = fracoes.Average();
            if (Math.Abs(media) + 1e-9 < .05) continue;
            var fator = Math.Clamp(1 - media, .80, 1.10);
            ajustes[grupo] = new AjusteHistorico((int)Math.Round((fator - 1) * 100, MidpointRounding.AwayFromZero), fracoes.Count);
        }
        return ajustes;
    }

    private static bool Respondido(ItemHistorico item) => !item.Avulso && double.IsFinite(item.Quantidade)
        && item.Quantidade > 0 && (item.Faltou || item.QuantidadeSobra.HasValue && double.IsFinite(item.QuantidadeSobra.Value));
}
