using System.Text.Json;

namespace Churrasdora.Tests;

[Collection("site")]
public sealed class CalculadoraTests(SiteDeTeste site)
{
    private async Task<JsonElement[]> Calcular(object convidados, object configuracao)
    {
        var resposta = await site.Pedir(HttpMethod.Post, "/api/calculo", new { nomeEvento = "Teste", convidados, configuracao });
        Assert.Equal(200, resposta.Status);
        return resposta.Json.GetProperty("listaDeCompras").EnumerateArray().ToArray();
    }

    private static double Quantidade(JsonElement[] itens, string nome) => itens.Single(i => i.GetProperty("nome").GetString() == nome).GetProperty("quantidade").GetDouble();

    // 700 ml por adulto que bebe, em latas de 350 ml.
    [Theory]
    [InlineData(10, 0, 20)]
    [InlineData(10, 10, 22)]
    [InlineData(20, 10, 44)]
    [InlineData(10, 5, 21)]
    [InlineData(4, 10, 9)]
    public async Task Cerveja_nao_arredonda_uma_lata_a_mais(int homens, double margem, double latas)
    {
        var itens = await Calcular(new { homens, mulheres = 0, criancas = 0 }, new { bebidas = new[] { 0 }, margemExtra = margem });
        Assert.Equal(latas, Quantidade(itens, "Cerveja"));
    }

    [Fact]
    public async Task Carne_segue_o_consumo_por_pessoa()
    {
        var itens = await Calcular(new { homens = 10, mulheres = 10, criancas = 5 }, new { cortesBovinos = new[] { 0 } });
        Assert.Equal(10 * 0.5 + 10 * 0.3 + 5 * 0.2, Quantidade(itens, "Picanha"), 6);
    }

    // 10 homens = 5 kg de carne; 48 homens com margem de 4% = 24,96 kg, que ainda cabe em 1 pote.
    [Theory]
    [InlineData(10, 10)]
    [InlineData(48, 4)]
    public async Task Margem_nao_conta_duas_vezes_no_sal_e_nos_temperos(int homens, double margem)
    {
        var itens = await Calcular(new { homens, mulheres = 0, criancas = 0 }, new { cortesBovinos = new[] { 0 }, temperos = new[] { 0, 1 }, margemExtra = margem });
        Assert.Equal(1, Quantidade(itens, "Sal Grosso"));
        Assert.Equal(1, Quantidade(itens, "Pimenta do Reino"));
    }

    [Fact]
    public async Task Quem_nao_bebe_nao_conta_para_cerveja()
    {
        var itens = await Calcular(new { homens = 10, mulheres = 0, criancas = 3, naoBebemHomens = 4 }, new { bebidas = new[] { 0 } });
        Assert.Equal(12, Quantidade(itens, "Cerveja"));
    }
}
