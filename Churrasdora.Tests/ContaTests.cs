using Churrasdora.Business.Services;
using Microsoft.Extensions.Configuration;
using System.Diagnostics;

namespace Churrasdora.Tests;

[Collection("site")]
public sealed class ContaTests(SiteDeTeste site)
{
    [Fact]
    public async Task Email_longo_demais_da_400()
    {
        var resposta = await site.Pedir(HttpMethod.Post, "/api/auth/registrar",
            new { nome = "Fulano", email = new string('a', 300) + "@example.com", password = SiteDeTeste.NovaSenha() });
        Assert.Equal(400, resposta.Status);
    }

    [Fact]
    public async Task Trocar_a_senha_derruba_as_outras_sessoes()
    {
        var conta = await site.NovaConta();
        var outra = await site.Entrar(conta.Email, conta.Senha);
        Assert.Equal(200, (await site.Pedir(HttpMethod.Post, "/api/auth/alterar-senha", new { senhaAtual = conta.Senha, novaSenha = SiteDeTeste.NovaSenha() }, conta.Token)).Status);
        Assert.Equal(401, (await site.Pedir(HttpMethod.Get, "/api/churrasco", token: outra)).Status);
    }

    [Fact]
    public async Task Limite_de_login_vale_para_a_rede_ipv6_inteira()
    {
        var bloqueadas = 0;
        for (var i = 1; i <= 25; i++)
            if ((await site.Pedir(HttpMethod.Post, "/api/auth/login", new { email = "ninguem@example.com", password = "x" }, ip: $"2001:db8:1:1::{i:x}")).Status == 429) bloqueadas++;
        Assert.Equal(5, bloqueadas);
    }

    [Fact]
    public async Task Auditoria_guarda_o_email_de_quem_fez()
    {
        var conta = await site.NovaConta();
        await site.Pedir(HttpMethod.Put, "/api/auth/nome", new { nome = "Nome Novo" }, conta.Token);
        Assert.Equal(1, site.NoBanco(db => db.LogsAuditoria.Count(l => l.AtorEmail == conta.Email && l.Categoria == "Usuarios")));
    }

    [Fact]
    public async Task Login_demora_parecido_com_e_sem_conta()
    {
        async Task<double> Mediana(Func<Task<string>> email)
        {
            var tempos = new List<double>();
            for (var i = 0; i < 9; i++)
            {
                var alvo = await email();
                var relogio = Stopwatch.StartNew();
                await site.Pedir(HttpMethod.Post, "/api/auth/login", new { email = alvo, password = "senha-errada-1" });
                tempos.Add(relogio.Elapsed.TotalMilliseconds);
            }
            return tempos.Order().ElementAt(4);
        }

        var comConta = await Mediana(async () => (await site.NovaConta()).Email);
        var semConta = await Mediana(() => Task.FromResult(Guid.NewGuid().ToString("N") + "@example.com"));
        Assert.True(semConta > comConta * 0.5, $"com conta {comConta:F0} ms, sem conta {semConta:F0} ms");
    }

    [Fact]
    public async Task Token_do_admin_cai_quando_a_senha_muda()
    {
        var token = await site.Entrar(SiteDeTeste.EmailAdmin, SiteDeTeste.SenhaAdmin);
        Assert.Equal(200, (await site.Pedir(HttpMethod.Get, "/api/admin/dicas", token: token)).Status);
        Assert.Equal(24, (new System.IdentityModel.Tokens.Jwt.JwtSecurityToken(token).ValidTo - DateTime.UtcNow).TotalHours, 0.1);

        var configuracao = (IConfiguration)site.Services.GetService(typeof(IConfiguration))!;
        configuracao["SuperAdmin:Password"] = SiteDeTeste.NovaSenha();
        try { Assert.Equal(401, (await site.Pedir(HttpMethod.Get, "/api/admin/dicas", token: token)).Status); }
        finally { configuracao["SuperAdmin:Password"] = SiteDeTeste.SenhaAdmin; }
    }

    [Fact]
    public async Task Codigo_do_admin_nao_e_pedido_de_novo_no_aparelho_lembrado()
    {
        const string segredo = "JBSWY3DPEHPK3PXP";
        var configuracao = (IConfiguration)site.Services.GetService(typeof(IConfiguration))!;
        Task<Resposta> Entrar(string? codigo2fa = null, string? cookie = null) => site.Pedir(HttpMethod.Post, "/api/auth/login",
            new { email = SiteDeTeste.EmailAdmin, password = configuracao["SuperAdmin:Password"], codigo2fa }, cookie: cookie);

        configuracao["SuperAdmin:TotpSecret"] = segredo;
        try
        {
            Assert.True((await Entrar()).Json.GetProperty("requer2fa").GetBoolean());

            var comCodigo = await Entrar(Totp.Gerar(Totp.DecodificarBase32(segredo)!, DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30));
            Assert.Equal(200, comCodigo.Status);
            Assert.Contains("httponly", comCodigo.Cookie);
            Assert.Contains("secure", comCodigo.Cookie);
            var cookie = comCodigo.Cookie!.Split(';')[0];

            Assert.Equal(200, (await Entrar(cookie: cookie)).Status);
            Assert.Equal(401, (await Entrar(cookie: cookie[..^1] + (cookie[^1] == '0' ? '1' : '0'))).Status);
            Assert.Equal(401, (await site.Pedir(HttpMethod.Post, "/api/auth/login",
                new { email = SiteDeTeste.EmailAdmin, password = SiteDeTeste.NovaSenha() }, cookie: cookie)).Status);

            configuracao["SuperAdmin:Password"] = SiteDeTeste.NovaSenha();
            Assert.Equal(401, (await Entrar(cookie: cookie)).Status);
        }
        finally
        {
            configuracao["SuperAdmin:Password"] = SiteDeTeste.SenhaAdmin;
            configuracao["SuperAdmin:TotpSecret"] = null;
        }
    }

    [Fact]
    public void Aparelho_lembrado_vence_e_nao_aceita_prazo_alterado()
    {
        var valor = ProtecaoContaRegras.LembrarAparelho("chave", "senha", "segredo", 1000);
        Assert.True(ProtecaoContaRegras.AparelhoLembrado(valor, "chave", "senha", "segredo", 999));
        Assert.False(ProtecaoContaRegras.AparelhoLembrado(valor, "chave", "senha", "segredo", 1000));
        Assert.False(ProtecaoContaRegras.AparelhoLembrado("9" + valor, "chave", "senha", "segredo", 999));
        Assert.False(ProtecaoContaRegras.AparelhoLembrado(valor, "chave", "senha", "outro", 999));
        foreach (var ruim in new[] { null, "", ".", "abc", "9999" })
            Assert.False(ProtecaoContaRegras.AparelhoLembrado(ruim, "chave", "senha", "segredo", 999));
    }

    [Fact]
    public async Task Admin_ve_o_ultimo_acesso_do_usuario()
    {
        var conta = await site.NovaConta();
        await site.Pedir(HttpMethod.Get, "/api/churrasco", token: conta.Token);
        var usuarios = await site.Pedir(HttpMethod.Get, "/api/admin/usuarios", token: await site.Entrar(SiteDeTeste.EmailAdmin, SiteDeTeste.SenhaAdmin));
        var usuario = usuarios.Json.EnumerateArray().Single(u => u.GetProperty("email").GetString() == conta.Email);
        Assert.True(DateTime.UtcNow - usuario.GetProperty("ultimaAtividade").GetDateTime().ToUniversalTime() < TimeSpan.FromMinutes(5));
    }

    [Fact]
    public async Task Saude_responde_com_o_banco_no_ar() => Assert.Equal(200, (await site.Pedir(HttpMethod.Get, "/api/saude")).Status);
}
