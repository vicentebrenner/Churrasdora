using System.Text.Json;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Tests;

// Os mesmos casos rodam no motor em JavaScript (Churrasdora/tests/divisao-paridade.test.js): os dois têm de dar o mesmo valor.
public sealed class DivisaoTests
{
    public sealed record Leva(string Chave, int Modo, double? Custo);
    public sealed record Pessoa(int Tipo, bool NaoBebeAlcool, bool NaoComeCarne, bool NaoPaga, double Ajuda, int Porcao, List<Leva> LevaDetalhes, bool PagaManual = false);
    public sealed record Esperado(double? Valor, double Credito, double Devido, double AReceber, double AjudaDoCredito);
    public sealed record Caso(string Nome, bool CobrarCriancas, Convidados Convidados, List<ItemConta> Itens, List<Pessoa> Nomeados, List<Esperado> Esperado, int? PagantesManual = null);

    private static readonly JsonSerializerOptions Opcoes = new(JsonSerializerDefaults.Web);

    public static TheoryData<string> Nomes() => [.. Casos().Select(c => c.Nome)];
    private static List<Caso> Casos() => JsonSerializer.Deserialize<List<Caso>>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "divisao-casos.json")), Opcoes)!;

    [Theory]
    [MemberData(nameof(Nomes))]
    public void Da_o_mesmo_valor_que_o_motor_do_site(string nome)
    {
        var caso = Casos().Single(c => c.Nome == nome);
        var pessoas = caso.Nomeados.Select(p => new ConvidadoNomeado
        {
            Tipo = (Churrasdora.Business.Enums.TipoConvidado)p.Tipo,
            NaoBebeAlcool = p.NaoBebeAlcool,
            NaoComeCarne = p.NaoComeCarne,
            NaoPaga = p.NaoPaga,
            PagaManual = p.PagaManual,
            Ajuda = p.Ajuda,
            Porcao = (Churrasdora.Business.Enums.PorcaoConvidado)p.Porcao,
            LevaDetalhes = p.LevaDetalhes.Select(l => $"{l.Modo}|{(long)Math.Round((l.Custo ?? 0) * 100)}|{l.Chave}").ToList()
        }).ToList();
        var conta = new ContaPublica
        {
            CobrarCriancas = caso.CobrarCriancas,
            PagantesManual = caso.PagantesManual,
            Homens = caso.Convidados.Homens,
            Mulheres = caso.Convidados.Mulheres,
            Criancas = caso.Convidados.Criancas,
            NaoBebemAlcool = caso.Convidados.NaoBebemAlcool,
            NaoComemCarne = caso.Convidados.NaoComemCarne,
            Itens = caso.Itens,
            Nomeados = pessoas
        };

        for (var i = 0; i < pessoas.Count; i++)
        {
            var obtido = DivisaoPorcaoPublica.Calcular(conta, pessoas[i]);
            var esperado = caso.Esperado[i];
            Assert.Equal(esperado.Valor.HasValue, obtido.Valor.HasValue);
            Assert.Equal(esperado.Valor ?? 0, obtido.Valor ?? 0, 6);
            Assert.Equal(esperado.Credito, obtido.Credito, 6);
            Assert.Equal(esperado.Devido, obtido.Devido, 6);
            Assert.Equal(esperado.AReceber, obtido.AReceber, 6);
            Assert.Equal(esperado.AjudaDoCredito, obtido.AjudaDoCredito, 6);
        }
    }
}
