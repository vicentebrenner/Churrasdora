using System.Net;
using System.Text.Json;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.Extensions.Logging.Abstractions;

namespace Churrasdora.Tests;

public sealed class ScraperTests
{
    private static async Task<decimal?> PrecoColetado(string produto, string busca, params (string Nome, decimal Preco)[] naLoja)
    {
        var precos = new PrecosEmMemoria();
        await new ScraperSupermercadoService(new HttpClient(new LojaFalsa(busca, naLoja)), precos, NullLogger<ScraperSupermercadoService>.Instance).ExecutarScraping();
        return precos.Salvos.SingleOrDefault(p => p.NomeProduto == produto)?.ValorPorKg;
    }

    [Fact]
    public async Task Preco_por_quilo_entra_em_item_vendido_por_kg()
    {
        Assert.Equal(90m, await PrecoColetado("Picanha", "picanha bovina kg",
            ("Picanha Bovina a Vácuo Kg", 100m), ("Carne Bovina Picanha Resf Preço por quilo na peça", 80m)));
    }

    [Fact]
    public async Task Preco_por_quilo_fica_fora_de_item_vendido_por_pacote()
    {
        Assert.Equal(20m, await PrecoColetado("QueijoCoalho", "queijo coalho kg",
            ("Queijo Coalho Espeto 400g", 20m), ("Queijo Coalho Preço por quilo na peça", 80m)));
    }

    [Theory]
    [InlineData("Hambúrguer de Carne Bovina Picanha 150g")]
    [InlineData("Hamburguer Bovino de Picanha Bovina 150g")]
    public async Task Hamburguer_nao_conta_como_picanha(string hamburguer)
    {
        Assert.Equal(100m, await PrecoColetado("Picanha", "picanha bovina kg",
            ("Picanha Bovina a Vácuo Kg", 100m), (hamburguer, 9m)));
    }

    [Fact]
    public async Task Filtro_de_racao_nao_descarta_coracao()
    {
        Assert.Equal(40m, await PrecoColetado("Coracaozinho", "coracao de frango", ("Coração de Frango Congelado 1kg", 40m)));
        Assert.Equal(5m, await PrecoColetado("Arroz1kg", "arroz branco 1kg", ("Arroz Branco 1kg", 5m), ("Ração Cães Arroz Branco 1kg", 50m)));
    }

    [Fact]
    public async Task Carvao_de_5kg_nao_mistura_com_o_de_3kg()
    {
        Assert.Equal(35m, await PrecoColetado("Carvão", "carvao vegetal 5kg",
            ("Carvão Vegetal 5 Kg", 35m), ("Carvão Vegetal 3kg", 19m), ("Creme Dental Menta & Carvão Vegetal 90g", 17m)));
    }

    [Fact]
    public async Task Sal_grosso_ignora_o_temperado_e_o_pao()
    {
        Assert.Equal(4m, await PrecoColetado("SalGrosso", "sal grosso para churrasco",
            ("Sal Grosso para Churrasco Cisne 1kg", 5m), ("Sal Grosso Para Churrasco Pacote 1kg", 3m),
            ("Sal Grosso Swift Chimichurri 500g", 15.9m), ("Foccacia com Tomate, Alecrim e Sal Grosso", 26.9m)));
    }

    // Só a primeira loja responde, e só para a busca do teste.
    private sealed class LojaFalsa(string busca, (string Nome, decimal Preco)[] produtos) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage pedido, CancellationToken cancelamento)
        {
            var achou = pedido.RequestUri!.Host == "www.zaffari.com.br" && pedido.RequestUri.AbsoluteUri.Contains($"?ft={Uri.EscapeDataString(busca)}&");
            var json = achou
                ? JsonSerializer.Serialize(produtos.Select(p => new
                {
                    productName = p.Nome,
                    items = new[] { new { sellers = new[] { new { commertialOffer = new { Price = p.Preco } } } } }
                }))
                : "[]";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json) });
        }
    }

    private sealed class PrecosEmMemoria : IPrecoProdutoRepository
    {
        public List<PrecoProduto> Salvos { get; } = [];

        public Task SalvarOuAtualizar(IEnumerable<PrecoProduto> precos)
        {
            Salvos.AddRange(precos);
            return Task.CompletedTask;
        }

        public Task<PrecoProduto?> ObterPrecoAtual(string nomeProduto) => throw new NotSupportedException();
        public Task<IEnumerable<PrecoProduto>> ObterTodos() => throw new NotSupportedException();
        public Task<PrecoProduto> DefinirPrecoManual(string nomeProduto, string categoria, decimal novoValor) => throw new NotSupportedException();
        public Task<bool> RestaurarAtualizacaoAutomatica(string nomeProduto) => throw new NotSupportedException();
        public Task<bool> Remover(string nomeProduto) => throw new NotSupportedException();
    }
}
