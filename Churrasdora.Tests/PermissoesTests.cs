namespace Churrasdora.Tests;

[Collection("site")]
public sealed class PermissoesTests(SiteDeTeste site)
{
    private const string Qualquer = "11111111-1111-4111-8111-111111111111";

    [Fact]
    public async Task Cada_papel_so_faz_o_que_pode()
    {
        var dono = await site.NovaConta("Ana Dona");
        var editor = await site.NovaConta("Edu Editor");
        var ajudante = await site.NovaConta("Aju Dante");
        var estranho = await site.NovaConta("Bia Outra");
        var churrasco = await site.NovoChurrasco(dono.Token);
        var id = churrasco.GetProperty("id").GetString()!;
        var item = churrasco.GetProperty("listaDeCompras")[0].GetProperty("id").GetString();
        await site.Colaborar(id, dono.Token, editor.Token, "Editor");
        await site.Colaborar(id, dono.Token, ajudante.Token, "Ajudante");
        var raiz = $"/api/churrasco/{id}";

        // Método, rota, corpo, ajudante pode, editor pode.
        (HttpMethod, string, object?, bool, bool)[] acoes =
        [
            (HttpMethod.Get, raiz, null, true, true),
            (HttpMethod.Patch, $"/api/churrasco/item/{item}/comprado", new { comprado = true }, true, true),
            (HttpMethod.Patch, $"{raiz}/itens/comprado", new { comprado = true, ids = new[] { item } }, true, true),
            (HttpMethod.Patch, $"/api/churrasco/item/{item}/preco", new { novoValor = 10 }, false, true),
            (HttpMethod.Patch, $"/api/churrasco/item/{item}/quantidade", new { quantidade = 2 }, false, true),
            (HttpMethod.Post, $"{raiz}/avulsos", new { nome = "Gelo", valor = 10 }, false, true),
            (HttpMethod.Get, $"{raiz}/convidados", null, false, true),
            (HttpMethod.Post, $"{raiz}/convidados", new { nome = "Fulano", tipo = 0 }, false, true),
            (HttpMethod.Put, $"{raiz}/divisao", new { dividirConta = true, cobrarCriancas = false }, false, true),
            (HttpMethod.Put, raiz, SiteDeTeste.Churrasco(), false, true),
            (HttpMethod.Get, $"{raiz}/convite", null, false, false),
            (HttpMethod.Post, $"{raiz}/convite/link", null, false, false),
            (HttpMethod.Put, $"{raiz}/chave-pix", new { chave = (string?)null }, false, false),
            (HttpMethod.Get, $"{raiz}/colaboracao", null, false, false),
            (HttpMethod.Delete, $"{raiz}/colaboracao/colaboradores/{Qualquer}", null, false, false),
            (HttpMethod.Delete, raiz, null, false, false)
        ];

        foreach (var (metodo, rota, corpo, ajudantePode, editorPode) in acoes)
        {
            Assert.True((await site.Pedir(metodo, rota, corpo)).Status == 401, $"sem login: {metodo} {rota}");
            Assert.True((await site.Pedir(metodo, rota, corpo, estranho.Token)).Status is 403 or 404, $"estranho: {metodo} {rota}");
            Assert.True((await site.Pedir(metodo, rota, corpo, ajudante.Token)).Status == (ajudantePode ? 200 : 403), $"ajudante: {metodo} {rota}");
            Assert.True((await site.Pedir(metodo, rota, corpo, editor.Token)).Status == (editorPode ? 200 : 403), $"editor: {metodo} {rota}");
        }
    }

    [Fact]
    public async Task Painel_admin_recusa_conta_comum()
    {
        var conta = await site.NovaConta();
        foreach (var secao in new[] { "dashboard", "usuarios", "churrascos", "logs", "monitor", "feedbacks" })
        {
            Assert.Equal(401, (await site.Pedir(HttpMethod.Get, $"/api/admin/{secao}")).Status);
            Assert.Equal(403, (await site.Pedir(HttpMethod.Get, $"/api/admin/{secao}", token: conta.Token)).Status);
        }
    }
}
