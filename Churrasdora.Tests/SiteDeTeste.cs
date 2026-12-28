using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Data;
using Churrasdora.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace Churrasdora.Tests;

// Sobe o site inteiro contra um PostgreSQL descartável (variável TESTES_BANCO). As migrations rodam no início.
public sealed class SiteDeTeste : WebApplicationFactory<Program>
{
    public const string EmailAdmin = "admin@example.com";
    public static readonly string SenhaAdmin = NovaSenha();

    static SiteDeTeste()
    {
        void Definir(string nome, string valor) => Environment.SetEnvironmentVariable(nome, valor);
        Definir("ConnectionStrings__DefaultConnection", Environment.GetEnvironmentVariable("TESTES_BANCO")
            ?? throw new InvalidOperationException("Defina TESTES_BANCO com a conexão de um PostgreSQL descartável."));
        Definir("Jwt__Key", Convert.ToHexString(RandomNumberGenerator.GetBytes(32)));
        Definir("SuperAdmin__Email", EmailAdmin);
        Definir("SuperAdmin__Password", SenhaAdmin);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder) => builder.ConfigureServices(servicos =>
    {
        // Nada de rede nos testes: sem coleta de preços e sem consulta de senha vazada.
        foreach (var servico in servicos.Where(s => s.ServiceType == typeof(IHostedService) && s.ImplementationType == typeof(AtualizadorPrecosWorker)
            || s.ServiceType == typeof(IPasswordValidator<Usuario>) && s.ImplementationType == typeof(SenhaVazadaValidator)).ToList())
            servicos.Remove(servico);
    });

    public static string NovaSenha() => "Zq" + Convert.ToHexString(RandomNumberGenerator.GetBytes(9)).ToLowerInvariant() + "k7";

    // Cada pedido sai de um IP diferente, para os limites por IP não atrapalharem os testes.
    public async Task<Resposta> Pedir(HttpMethod metodo, string rota, object? corpo = null, string? token = null, string? ip = null, string? cookie = null)
    {
        using var pedido = new HttpRequestMessage(metodo, rota);
        pedido.Headers.Add("CF-Connecting-IP", ip ?? string.Join('.', RandomNumberGenerator.GetBytes(4).Select(b => b % 250 + 1)));
        if (token != null) pedido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (cookie != null) pedido.Headers.Add("Cookie", cookie);
        if (corpo != null) pedido.Content = JsonContent.Create(corpo);
        using var resposta = await CreateClient().SendAsync(pedido);
        var texto = await resposta.Content.ReadAsStringAsync();
        JsonElement json = default;
        try { json = JsonSerializer.Deserialize<JsonElement>(texto); } catch (JsonException) { }
        return new Resposta((int)resposta.StatusCode, json, resposta.Headers.TryGetValues("Set-Cookie", out var cookies) ? cookies.First() : null);
    }

    public async Task<Conta> NovaConta(string nome = "Fulano Teste")
    {
        var email = Guid.NewGuid().ToString("N") + "@example.com";
        var senha = NovaSenha();
        Assert.Equal(200, (await Pedir(HttpMethod.Post, "/api/auth/registrar", new { nome, email, password = senha })).Status);
        return new Conta(email, senha, await Entrar(email, senha));
    }

    public async Task<string> Entrar(string email, string senha)
    {
        var resposta = await Pedir(HttpMethod.Post, "/api/auth/login", new { email, password = senha });
        Assert.Equal(200, resposta.Status);
        return resposta.Json.GetProperty("token").GetString()!;
    }

    public static object Churrasco(string nome = "Churrasco de teste", int homens = 5, int mulheres = 5) => new
    {
        nomeEvento = nome,
        dataEvento = "2030-01-20",
        convidados = new { homens, mulheres, criancas = 0 },
        configuracao = new { cortesBovinos = new[] { 0, 1 }, petiscos = new[] { 0, 1 }, bebidas = new[] { 0 }, calcularCarvao = true, margemExtra = 10 }
    };

    public async Task<JsonElement> NovoChurrasco(string token, object? corpo = null)
    {
        var resposta = await Pedir(HttpMethod.Post, "/api/churrasco", corpo ?? Churrasco(), token);
        Assert.Equal(200, resposta.Status);
        return resposta.Json;
    }

    public async Task Colaborar(string id, string tokenDono, string tokenConvidado, string papel)
    {
        var convite = await Pedir(HttpMethod.Post, $"/api/churrasco/{id}/colaboracao/convites", new { papel }, tokenDono);
        Assert.Equal(200, (await Pedir(HttpMethod.Post, "/api/colaboracao/aceitar", new { token = convite.Json.GetProperty("token").GetString() }, tokenConvidado)).Status);
    }

    public T NoBanco<T>(Func<ApplicationDbContext, T> consulta)
    {
        using var escopo = Services.CreateScope();
        return consulta(escopo.ServiceProvider.GetRequiredService<ApplicationDbContext>());
    }
}

public sealed record Resposta(int Status, JsonElement Json, string? Cookie = null);
public sealed record Conta(string Email, string Senha, string Token);

[CollectionDefinition("site")]
public sealed class ColecaoDoSite : ICollectionFixture<SiteDeTeste>;
