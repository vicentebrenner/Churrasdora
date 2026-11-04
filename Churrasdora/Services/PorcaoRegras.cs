using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;

namespace Churrasdora.Business.Services;

public readonly record struct QuantidadesPorPorcao(double Homens, double Mulheres, double Criancas, double NaoBebemAlcool)
{
    public double Adultos => Homens + Mulheres;
    public double Total => Adultos + Criancas;
    public double Bebedores => Math.Max(0, Adultos - NaoBebemAlcool);
}

public static class PorcaoRegras
{
    public const double Pequena = 0.75;
    public const double Media = 1;
    public const double Grande = 1.25;

    public static double Fator(PorcaoConvidado porcao) => porcao switch
    {
        PorcaoConvidado.Pequena => Pequena,
        PorcaoConvidado.Grande => Grande,
        _ => Media
    };

    public static QuantidadesPorPorcao SemAjuste(Convidados convidados) =>
        new(convidados.Homens, convidados.Mulheres, convidados.Criancas, convidados.NaoBebemAlcool);

    public static QuantidadesPorPorcao Calcular(Convidados convidados, IEnumerable<ConvidadoNomeado> nomeados)
    {
        var ordenados = nomeados.OrderBy(c => c.DataCriacao).ThenBy(c => c.Id).ToList();
        double Efetiva(TipoConvidado tipo, int quantidade) => Math.Max(0, quantidade +
            ordenados.Where(c => c.Tipo == tipo).Take(quantidade).Sum(c => Fator(c.Porcao) - Media));

        var homens = Efetiva(TipoConvidado.Homem, convidados.Homens);
        var mulheres = Efetiva(TipoConvidado.Mulher, convidados.Mulheres);
        var criancas = Efetiva(TipoConvidado.Crianca, convidados.Criancas);
        var naoBebem = convidados.NaoBebemAlcool;
        var ajusteHomens = convidados.Homens > 0 ? (homens - convidados.Homens) * convidados.NaoBebemHomens / convidados.Homens : 0;
        var ajusteMulheres = convidados.Mulheres > 0 ? (mulheres - convidados.Mulheres) * convidados.NaoBebemMulheres / convidados.Mulheres : 0;
        return new(homens, mulheres, criancas, naoBebem + ajusteHomens + ajusteMulheres);
    }
}
