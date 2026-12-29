namespace Churrasdora.Tests;

[Collection("site")]
public sealed class ConviteTests(SiteDeTeste site)
{
    private async Task<(Conta Dono, string Rota, string Publico)> ChurrascoComLink()
    {
        var dono = await site.NovaConta("Ana Dona");
        var rota = $"/api/churrasco/{(await site.NovoChurrasco(dono.Token)).GetProperty("id").GetString()}";
        var link = await site.Pedir(HttpMethod.Post, $"{rota}/convite/link", token: dono.Token);
        return (dono, rota, $"/api/publico/churrasco/{link.Json.GetProperty("token").GetString()}");
    }

    [Fact]
    public async Task Resposta_do_convidado_nao_se_perde_durante_uma_edicao()
    {
        var (dono, rota, publico) = await ChurrascoComLink();
        for (var i = 0; i < 40; i++)
        {
            var edicao = site.Pedir(HttpMethod.Put, rota, SiteDeTeste.Churrasco(), dono.Token);
            await Task.Delay(i % 20 * 2);
            var resposta = await site.Pedir(HttpMethod.Post, $"{publico}/convidados", new { nome = $"Convidado {i}", tipo = 0 });
            await edicao;
            Assert.Equal(200, resposta.Status);
            Assert.Equal(200, (await site.Pedir(HttpMethod.Get, $"{publico}/convidados/{resposta.Json.GetProperty("id").GetString()}")).Status);
        }
    }

    [Fact]
    public async Task O_que_o_convidado_leva_e_paga_sobrevive_a_uma_edicao()
    {
        var (dono, rota, publico) = await ChurrascoComLink();
        await site.Pedir(HttpMethod.Put, $"{rota}/divisao", new { dividirConta = true, cobrarCriancas = false }, dono.Token);
        await site.Pedir(HttpMethod.Put, $"{rota}/convite/opcoes", new { leva = true, pagamento = true }, dono.Token);
        for (var i = 0; i < 12; i++)
        {
            var id = (await site.Pedir(HttpMethod.Post, $"{publico}/convidados", new { nome = $"Convidado {i}", tipo = 0 })).Json.GetProperty("id").GetString();
            var edicao = site.Pedir(HttpMethod.Put, rota, SiteDeTeste.Churrasco(), dono.Token);
            await Task.Delay(i * 3);
            var leva = await site.Pedir(HttpMethod.Put, $"{publico}/convidados/{id}/leva", new { leva = new[] { "0|Costela" } });
            var pagou = await site.Pedir(HttpMethod.Post, $"{publico}/convidados/{id}/pagou", new { valor = 10 });
            await edicao;
            Assert.Equal((200, 200), (leva.Status, pagou.Status));
            var itens = await site.Pedir(HttpMethod.Get, $"{publico}/itens?convidado={id}");
            Assert.Equal(1, itens.Json.GetProperty("levo").GetArrayLength());
            Assert.Equal("informado", (await site.Pedir(HttpMethod.Get, $"{publico}/convidados/{id}")).Json.GetProperty("pagamento").GetString());
        }
    }

    [Fact]
    public async Task Com_numero_de_pagantes_so_cobra_quem_foi_marcado()
    {
        var (dono, rota, publico) = await ChurrascoComLink();
        await site.Pedir(HttpMethod.Put, $"{rota}/convite/opcoes", new { pagamento = true }, dono.Token);
        await site.Pedir(HttpMethod.Put, $"{rota}/divisao", new { dividirConta = true, cobrarCriancas = false, pagantesManual = 3 }, dono.Token);
        var pendente = (await site.Pedir(HttpMethod.Post, $"{publico}/convidados", new { nome = "Convidado", tipo = 0 })).Json.GetProperty("id").GetString();
        async Task<double> Devido() => (await site.Pedir(HttpMethod.Get, $"{publico}/convidados/{pendente}/pagamento")).Json.GetProperty("meuValor").GetProperty("devido").GetDouble();

        Assert.Equal(0, await Devido());
        await site.Pedir(HttpMethod.Post, $"{rota}/convite/pendentes/{pendente}/aprovar", token: dono.Token);
        Assert.Equal(0, await Devido());

        var convidado = (await site.Pedir(HttpMethod.Get, $"{rota}/convidados", token: dono.Token)).Json[0].GetProperty("id").GetString();
        await site.Pedir(HttpMethod.Put, $"{rota}/convidados/{convidado}", new { nome = "Convidado", tipo = 0, pagaManual = true }, dono.Token);
        await site.Pedir(HttpMethod.Put, $"{rota}/convidados/{convidado}", new { nome = "Convidado", tipo = 0 }, dono.Token);
        await site.Pedir(HttpMethod.Put, rota, SiteDeTeste.Churrasco(), dono.Token);
        await site.Pedir(HttpMethod.Put, $"{rota}/divisao", new { dividirConta = true, cobrarCriancas = false }, dono.Token);
        var churrasco = (await site.Pedir(HttpMethod.Get, rota, token: dono.Token)).Json;
        Assert.Equal(3, churrasco.GetProperty("pagantesManual").GetInt32());
        var total = churrasco.GetProperty("listaDeCompras").EnumerateArray().Sum(i => i.GetProperty("valorAproximado").GetDouble());
        Assert.Equal(total / 3, await Devido(), 6);

        Assert.Equal(400, (await site.Pedir(HttpMethod.Put, $"{rota}/divisao", new { dividirConta = true, pagantesManual = -1 }, dono.Token)).Status);
        await site.Pedir(HttpMethod.Put, $"{rota}/divisao", new { dividirConta = true, cobrarCriancas = false, pagantesManual = 0 }, dono.Token);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, (await site.Pedir(HttpMethod.Get, rota, token: dono.Token)).Json.GetProperty("pagantesManual").ValueKind);
    }

    [Fact]
    public async Task Aprovar_varias_vezes_cria_um_convidado_so()
    {
        var (dono, rota, publico) = await ChurrascoComLink();
        var id = (await site.Pedir(HttpMethod.Post, $"{publico}/convidados", new { nome = "Convidado", tipo = 0 })).Json.GetProperty("id").GetString();
        await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => site.Pedir(HttpMethod.Post, $"{rota}/convite/pendentes/{id}/aprovar", token: dono.Token)));
        Assert.Equal(1, (await site.Pedir(HttpMethod.Get, $"{rota}/convidados", token: dono.Token)).Json.GetArrayLength());
    }

    [Fact]
    public async Task Copiar_convidados_ao_mesmo_tempo_nao_duplica()
    {
        var dono = await site.NovaConta();
        var origem = (await site.NovoChurrasco(dono.Token)).GetProperty("id").GetString();
        await site.Pedir(HttpMethod.Post, $"/api/churrasco/{origem}/convidados", new { nome = "Convidado", tipo = 0 }, dono.Token);
        for (var i = 0; i < 5; i++)
        {
            var destino = $"/api/churrasco/{(await site.NovoChurrasco(dono.Token)).GetProperty("id").GetString()}/convidados";
            await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => site.Pedir(HttpMethod.Post, $"{destino}/copiar", new { de = origem }, dono.Token)));
            Assert.Equal(1, (await site.Pedir(HttpMethod.Get, destino, token: dono.Token)).Json.GetArrayLength());
        }
    }
}
