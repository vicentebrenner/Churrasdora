using Churrasdora.Business.Models;

namespace Churrasdora.Business.Services;

public static class ChurrascoColaboracaoDto
{
    public static object De(Resultado r, AcessoChurrasco papel, string? donoPrimeiroNome)
    {
        var meuPapel = AcessoChurrascoRegras.Nome(papel);
        if (papel == AcessoChurrasco.Dono)
        {
            r.MeuPapel = meuPapel;
            return r;
        }
        if (papel == AcessoChurrasco.Ajudante)
            return new
            {
                r.Id, r.NomeEvento, r.DataEvento, r.HorarioEvento, r.LocalEvento,
                convidados = new { r.Convidados.Homens, r.Convidados.Mulheres, r.Convidados.Criancas },
                r.TotalCarneKg, r.ValorTotal, meuPapel, donoPrimeiroNome,
                listaDeCompras = r.ListaDeCompras.Select(i => new
                {
                    i.Id, i.Nome, i.Categoria, i.Quantidade, i.UnidadeMedida, i.ValorAproximado,
                    i.Comprado, i.QuantidadeComprada, i.Avulso
                })
            };

        return new
        {
            r.Id, r.NomeEvento, r.DataEvento, r.HorarioEvento, r.LocalEvento, r.Latitude, r.Longitude,
            r.IsNoite, r.DuracaoHoras, r.TemperaturaNoCalculo, r.AjusteCalorPercentual, r.DividirConta,
            r.CobrarCriancas, r.PagantesManual, r.Convidados, r.Configuracao, r.TotalCarneKg, r.ValorTotal, r.DataCriacao,
            meuPapel, donoPrimeiroNome,
            listaDeCompras = r.ListaDeCompras.Select(i => new
            {
                i.Id, i.Nome, i.Categoria, i.Quantidade, i.UnidadeMedida, i.ValorAproximado, i.Comprado, i.QuantidadeComprada,
                i.QuantidadeSobra, i.Faltou, i.Avulso, i.BebidaAlcoolica, i.AjustadoPeloUsuario,
                i.QuantidadeAjustadaPeloUsuario, i.QuantidadeOriginal, i.ValorOriginal, i.ResultadoId, i.NomeEvento, i.DataCriacao
            })
        };
    }

    public static string PrimeiroNome(string? nome) =>
        nome?.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).FirstOrDefault() ?? "Organizador";
}
