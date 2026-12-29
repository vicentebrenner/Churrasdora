using System.Text.Json;

namespace Churrasdora.Tests;

[Collection("site")]
public sealed class ChurrascoTests(SiteDeTeste site)
{
    private static JsonElement Item(JsonElement churrasco, string nome) =>
        churrasco.GetProperty("listaDeCompras").EnumerateArray().Single(i => i.GetProperty("nome").GetString() == nome);

    [Theory]
    [InlineData(1.7e308, 400)]
    [InlineData(100000.01, 400)]
    [InlineData(-1, 400)]
    [InlineData(100000, 200)]
    [InlineData(0, 200)]
    public async Task Preco_tem_limite(double valor, int esperado)
    {
        var dono = await site.NovaConta();
        var item = Item(await site.NovoChurrasco(dono.Token), "Costela").GetProperty("id").GetString();
        Assert.Equal(esperado, (await site.Pedir(HttpMethod.Patch, $"/api/churrasco/item/{item}/preco", new { novoValor = valor }, dono.Token)).Status);
    }

    [Fact]
    public async Task Edicao_preserva_preco_compra_id_e_despesa_avulsa()
    {
        var dono = await site.NovaConta();
        var churrasco = await site.NovoChurrasco(dono.Token);
        var rota = $"/api/churrasco/{churrasco.GetProperty("id").GetString()}";
        var item = Item(churrasco, "Costela").GetProperty("id").GetString();
        await site.Pedir(HttpMethod.Patch, $"/api/churrasco/item/{item}/preco", new { novoValor = 99 }, dono.Token);
        await site.Pedir(HttpMethod.Patch, $"/api/churrasco/item/{item}/comprado", new { comprado = true }, dono.Token);
        await site.Pedir(HttpMethod.Post, $"{rota}/avulsos", new { nome = "Aluguel", valor = 200 }, dono.Token);

        var editado = (await site.Pedir(HttpMethod.Put, rota, SiteDeTeste.Churrasco("Editado"), dono.Token)).Json;

        var costela = Item(editado, "Costela");
        Assert.Equal(item, costela.GetProperty("id").GetString());
        Assert.Equal(99, costela.GetProperty("valorAproximado").GetDouble(), 6);
        Assert.True(costela.GetProperty("comprado").GetBoolean());
        Assert.Equal(200, Item(editado, "Aluguel").GetProperty("valorAproximado").GetDouble(), 6);
    }

    [Fact]
    public async Task Itens_mantem_a_ordem_da_criacao_depois_de_alterados()
    {
        static string[] Nomes(JsonElement churrasco) =>
            churrasco.GetProperty("listaDeCompras").EnumerateArray().Select(i => i.GetProperty("nome").GetString()!).ToArray();

        var dono = await site.NovaConta();
        var churrasco = await site.NovoChurrasco(dono.Token);
        var primeiro = churrasco.GetProperty("listaDeCompras")[0].GetProperty("id").GetString();
        await site.Pedir(HttpMethod.Patch, $"/api/churrasco/item/{primeiro}/preco", new { novoValor = 99 }, dono.Token);

        var reaberto = (await site.Pedir(HttpMethod.Get, $"/api/churrasco/{churrasco.GetProperty("id").GetString()}", token: dono.Token)).Json;
        Assert.True(Nomes(churrasco).Length > 1);
        Assert.Equal(Nomes(churrasco), Nomes(reaberto));

        var comPeso = (await site.Pedir(HttpMethod.Patch, $"/api/churrasco/{churrasco.GetProperty("id").GetString()}/carne/0", new { pesoKg = 3 }, dono.Token)).Json;
        Assert.Equal(Nomes(churrasco), Nomes(comPeso));
    }

    [Fact]
    public async Task Marca_de_comprado_nao_se_perde_durante_uma_edicao()
    {
        var dono = await site.NovaConta();
        var churrasco = await site.NovoChurrasco(dono.Token);
        var rota = $"/api/churrasco/{churrasco.GetProperty("id").GetString()}";
        for (var i = 0; i < 15; i++)
        {
            var item = Item((await site.Pedir(HttpMethod.Get, rota, token: dono.Token)).Json, "Costela").GetProperty("id").GetString();
            await site.Pedir(HttpMethod.Patch, $"/api/churrasco/item/{item}/comprado", new { comprado = false }, dono.Token);
            var edicao = site.Pedir(HttpMethod.Put, rota, SiteDeTeste.Churrasco(), dono.Token);
            await Task.Delay(i * 3);
            var marca = await site.Pedir(HttpMethod.Patch, $"/api/churrasco/item/{item}/comprado", new { comprado = true }, dono.Token);
            await edicao;
            Assert.Equal(200, marca.Status);
            Assert.True(Item((await site.Pedir(HttpMethod.Get, rota, token: dono.Token)).Json, "Costela").GetProperty("comprado").GetBoolean());
        }
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Nome_vazio_e_recusado(string nome)
    {
        var dono = await site.NovaConta();
        Assert.Equal(400, (await site.Pedir(HttpMethod.Post, "/api/churrasco", SiteDeTeste.Churrasco(nome), dono.Token)).Status);
    }

    [Fact]
    public async Task Caractere_nulo_no_texto_nao_vira_erro_500()
    {
        var dono = await site.NovaConta();
        Assert.Equal("Festa boa", (await site.NovoChurrasco(dono.Token, SiteDeTeste.Churrasco("Festa\0 boa"))).GetProperty("nomeEvento").GetString());
    }

    [Fact]
    public async Task Quantidade_de_evento_grande_pode_ser_ajustada()
    {
        var dono = await site.NovaConta();
        var cerveja = Item(await site.NovoChurrasco(dono.Token, SiteDeTeste.Churrasco(homens: 500, mulheres: 500)), "Cerveja");
        Assert.True(cerveja.GetProperty("quantidade").GetDouble() > 1000);
        var rota = $"/api/churrasco/item/{cerveja.GetProperty("id").GetString()}/quantidade";
        Assert.Equal(200, (await site.Pedir(HttpMethod.Patch, rota, new { quantidade = 1500 }, dono.Token)).Status);
        Assert.Equal(400, (await site.Pedir(HttpMethod.Patch, rota, new { quantidade = 20001 }, dono.Token)).Status);
    }
}
