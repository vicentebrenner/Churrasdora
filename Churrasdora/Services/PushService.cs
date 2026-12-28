using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Churrasdora.Business.Models;
using Churrasdora.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Churrasdora.Business.Services;

// Envia avisos ao app Android pela API HTTP v1 do Firebase. Sem Firebase__ContaDeServico (o JSON da conta de serviço),
// fica desligado e o aviso continua só no sino.
public sealed class PushService(HttpClient http, ApplicationDbContext db, IConfiguration configuracao, IMemoryCache cache, ILogger<PushService> logger)
{
    public const int LimiteToken = 512;
    public const int LimiteDispositivos = 10;
    private const string ChaveCacheAcesso = "firebase_acesso";

    public bool Configurado => !string.IsNullOrWhiteSpace(configuracao["Firebase:ContaDeServico"]);

    public static bool TokenValido(string? token) =>
        !string.IsNullOrEmpty(token) && token.Length <= LimiteToken && token.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or ':');

    public async Task RegistrarAsync(string usuarioId, string token)
    {
        var agora = DateTime.UtcNow;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "DispositivosPush" ("Token", "UsuarioId", "AtualizadoEm") VALUES ({token}, {usuarioId}, {agora})
            ON CONFLICT ("Token") DO UPDATE SET "UsuarioId" = EXCLUDED."UsuarioId", "AtualizadoEm" = EXCLUDED."AtualizadoEm"
            """);
        var antigos = await db.DispositivosPush.Where(d => d.UsuarioId == usuarioId)
            .OrderByDescending(d => d.AtualizadoEm).Skip(LimiteDispositivos).Select(d => d.Token).ToListAsync();
        if (antigos.Count > 0) await db.DispositivosPush.Where(d => antigos.Contains(d.Token)).ExecuteDeleteAsync();
    }

    public Task RemoverAsync(string token) => db.DispositivosPush.Where(d => d.Token == token).ExecuteDeleteAsync();

    // O aviso é um complemento: nenhuma falha aqui pode chegar a quem chamou.
    public async Task EnviarAsync(Notificacao aviso)
    {
        if (!Configurado || string.IsNullOrEmpty(aviso.UsuarioId)) return;
        try
        {
            var tokens = await db.DispositivosPush.AsNoTracking().Where(d => d.UsuarioId == aviso.UsuarioId).Select(d => d.Token).ToListAsync();
            if (tokens.Count == 0) return;

            using var conta = JsonDocument.Parse(configuracao["Firebase:ContaDeServico"]!);
            var acesso = await ObterAcessoAsync(conta.RootElement);
            var url = $"https://fcm.googleapis.com/v1/projects/{conta.RootElement.GetProperty("project_id").GetString()}/messages:send";
            var resultados = await Task.WhenAll(tokens.Select(async token => (token, morto: await EnviarParaAsync(url, acesso, token, aviso))));
            var mortos = resultados.Where(r => r.morto).Select(r => r.token).ToList();
            if (mortos.Count > 0) await db.DispositivosPush.Where(d => mortos.Contains(d.Token)).ExecuteDeleteAsync();
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Não foi possível enviar o aviso ao celular");
        }
    }

    // Devolve true quando o Firebase diz que o app não está mais naquele aparelho.
    private async Task<bool> EnviarParaAsync(string url, string acesso, string token, Notificacao aviso)
    {
        using var pedido = new HttpRequestMessage(HttpMethod.Post, url)
        {
            Content = JsonContent.Create(new
            {
                message = new
                {
                    token,
                    notification = new { title = aviso.Titulo, body = aviso.Texto },
                    data = new { destino = aviso.Destino ?? string.Empty, titulo = aviso.Titulo },
                    android = new { priority = "HIGH", notification = new { channel_id = "convidados" } }
                }
            })
        };
        pedido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", acesso);
        using var resposta = await http.SendAsync(pedido);
        if (resposta.IsSuccessStatusCode) return false;
        if (resposta.StatusCode == HttpStatusCode.NotFound) return true;
        if (resposta.StatusCode == HttpStatusCode.Unauthorized) cache.Remove(ChaveCacheAcesso);
        logger.LogWarning("Firebase recusou um aviso: {Status}", (int)resposta.StatusCode);
        return false;
    }

    private async Task<string> ObterAcessoAsync(JsonElement conta)
    {
        if (cache.TryGetValue(ChaveCacheAcesso, out string? guardado) && guardado != null) return guardado;

        var destino = conta.GetProperty("token_uri").GetString()!;
        var agora = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var cabecalho = Base64Url(JsonSerializer.SerializeToUtf8Bytes(new { alg = "RS256", typ = "JWT" }));
        var corpo = Base64Url(JsonSerializer.SerializeToUtf8Bytes(new
        {
            iss = conta.GetProperty("client_email").GetString(),
            scope = "https://www.googleapis.com/auth/firebase.messaging",
            aud = destino,
            iat = agora,
            exp = agora + 3600
        }));
        using var rsa = RSA.Create();
        rsa.ImportFromPem(conta.GetProperty("private_key").GetString());
        var assinatura = Base64Url(rsa.SignData(Encoding.ASCII.GetBytes($"{cabecalho}.{corpo}"), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1));

        using var formulario = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "urn:ietf:params:oauth:grant-type:jwt-bearer",
            ["assertion"] = $"{cabecalho}.{corpo}.{assinatura}"
        });
        using var resposta = await http.PostAsync(destino, formulario);
        resposta.EnsureSuccessStatusCode();
        var acesso = (await resposta.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("access_token").GetString()!;
        cache.Set(ChaveCacheAcesso, acesso, TimeSpan.FromMinutes(50));
        return acesso;
    }

    private static string Base64Url(byte[] dados) => Convert.ToBase64String(dados).TrimEnd('=').Replace('+', '-').Replace('/', '_');
}
