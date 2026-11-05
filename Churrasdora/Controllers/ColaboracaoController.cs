using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Data;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

namespace Churrasdora.Controllers;

[ApiController]
[Authorize]
[Route("api/churrasco/{id:guid}/colaboracao")]
public sealed class ColaboracaoController(ApplicationDbContext db, AcessoChurrascoService acesso,
    IResultadoRepository resultados, AuditLogService auditoria, IConfiguration configuracao) : ControllerBase
{
    private const int Limite = 10;
    private const string ConviteInvalido = "Este convite não está disponível. Peça um novo link ao organizador.";
    private string UsuarioId => User.FindFirstValue(ClaimTypes.NameIdentifier)!;

    private static string Papel(PapelColaborador papel) => papel == PapelColaborador.Editor ? "editor" : "ajudante";
    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(token)));
    private static DateTime Utc(DateTime valor) => DateTime.SpecifyKind(valor, DateTimeKind.Utc);

    private IQueryable<ConviteColaboracao> Pendentes(Guid id, DateTime agora) =>
        db.ConvitesColaboracao.Where(c => c.ResultadoId == id && c.UsadoEm == null && c.ExpiraEm > agora);

    private Task Registrar(string acao, Guid id) =>
        auditoria.RegistrarAsync(HttpContext, "Colaboração", $"{acao} no churrasco {id}");

    private Task<IActionResult> AlterarComoDono(Guid id, Func<Task<IActionResult>> alterar) =>
        resultados.ExecutarEmTransacaoAsync<IActionResult>(async () =>
        {
            await acesso.BloquearEdicaoAsync(id);
            var atual = await acesso.ObterAcessoAsync(id, UsuarioId);
            if (atual?.Papel != AcessoChurrasco.Dono) return AcessoChurrascoService.Negar(atual);
            return await alterar();
        });

    [HttpGet]
    [ExigirAcessoChurrasco(AcessoChurrasco.Dono)]
    public async Task<IActionResult> Listar(Guid id)
    {
        var pessoas = await (from c in db.ColaboradoresChurrasco.AsNoTracking()
                             join u in db.Users.AsNoTracking() on c.UsuarioId equals u.Id
                             where c.ResultadoId == id
                             orderby c.DataCriacao
                             select new { c.Id, u.Nome, u.Email, c.Papel, c.DataCriacao }).ToListAsync();
        var convites = await Pendentes(id, DateTime.UtcNow).AsNoTracking().OrderBy(c => c.ExpiraEm)
            .Select(c => new { c.Id, c.Papel, c.ExpiraEm }).ToListAsync();
        return Ok(new
        {
            colaboradores = pessoas.Select(c => new { c.Id, c.Nome, c.Email, papel = Papel(c.Papel), desde = Utc(c.DataCriacao) }),
            convites = convites.Select(c => new { c.Id, papel = Papel(c.Papel), expiraEm = Utc(c.ExpiraEm) })
        });
    }

    public sealed record PedidoConvite([property: JsonConverter(typeof(JsonStringEnumConverter<PapelColaborador>))] PapelColaborador? Papel);
    public sealed record PedidoAceite(string? Token);

    [HttpPost("convites")]
    [RequestSizeLimit(512)]
    [ExigirAcessoChurrasco(AcessoChurrasco.Dono)]
    public Task<IActionResult> Gerar(Guid id, PedidoConvite pedido) => AlterarComoDono(id, async () =>
    {
        if (!pedido.Papel.HasValue || !Enum.IsDefined(pedido.Papel.Value))
            return BadRequest(new { mensagem = "Escolha o papel de ajudante ou co-organizador." });
        var agora = DateTime.UtcNow;
        if (await Pendentes(id, agora).CountAsync() >= Limite)
            return BadRequest(new { mensagem = "Este churrasco já tem 10 links pendentes. Cancele um para gerar outro." });

        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        var convite = new ConviteColaboracao
        {
            ResultadoId = id, Papel = pedido.Papel.Value, TokenHash = Hash(token), CriadoEm = agora, ExpiraEm = agora.AddDays(7)
        };
        db.ConvitesColaboracao.Add(convite);
        await db.SaveChangesAsync();
        await Registrar("Gerou convite de colaboração", id);
        var raiz = (configuracao["App:BaseUrl"] ?? "https://vicentebrenner.com").TrimEnd('/');
        if (!raiz.EndsWith("/churrasdora", StringComparison.OrdinalIgnoreCase)) raiz += "/churrasdora";
        return Ok(new { id = convite.Id, link = raiz + "/#colaborar=" + token, token, expiraEm = Utc(convite.ExpiraEm) });
    });

    [HttpDelete("convites/{conviteId:guid}")]
    [ExigirAcessoChurrasco(AcessoChurrasco.Dono)]
    public Task<IActionResult> Cancelar(Guid id, Guid conviteId) => AlterarComoDono(id, async () =>
    {
        if (await Pendentes(id, DateTime.UtcNow).Where(c => c.Id == conviteId).ExecuteDeleteAsync() == 0)
            return NotFound(new { mensagem = "Link pendente não encontrado." });
        await Registrar("Revogou convite de colaboração", id);
        return NoContent();
    });

    [HttpDelete("colaboradores/{colaboradorId:guid}")]
    [ExigirAcessoChurrasco(AcessoChurrasco.Dono)]
    public Task<IActionResult> Revogar(Guid id, Guid colaboradorId) => AlterarComoDono(id, async () =>
    {
        if (await db.ColaboradoresChurrasco.Where(c => c.ResultadoId == id && c.Id == colaboradorId).ExecuteDeleteAsync() == 0)
            return NotFound(new { mensagem = "Colaborador não encontrado." });
        await Registrar("Revogou acesso de colaboração", id);
        return NoContent();
    });

    [HttpDelete("sair")]
    [ExigirAcessoChurrasco(AcessoChurrasco.Ajudante)]
    public Task<IActionResult> Sair(Guid id) => resultados.ExecutarEmTransacaoAsync<IActionResult>(async () =>
    {
        await acesso.BloquearEdicaoAsync(id);
        var atual = await acesso.ObterAcessoAsync(id, UsuarioId);
        if (atual == null || atual.Papel == AcessoChurrasco.Dono) return AcessoChurrascoService.Negar(atual);
        if (await db.ColaboradoresChurrasco.Where(c => c.ResultadoId == id && c.UsuarioId == UsuarioId).ExecuteDeleteAsync() == 0)
            return AcessoChurrascoService.Negar(null);
        await Registrar("Saiu da colaboração", id);
        return NoContent();
    });

    [HttpPost("/api/colaboracao/aceitar")]
    [EnableRateLimiting("colaboracao")]
    [RequestSizeLimit(512)]
    public async Task<IActionResult> Aceitar(PedidoAceite pedido)
    {
        IActionResult Invalido() => BadRequest(new { mensagem = ConviteInvalido });
        if (pedido.Token is not { Length: 43 } token || token.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not '-' and not '_'))
            return Invalido();

        var hash = Hash(token);
        var eventoId = await db.ConvitesColaboracao.AsNoTracking().Where(c => c.TokenHash == hash)
            .Select(c => (Guid?)c.ResultadoId).SingleOrDefaultAsync();
        if (!eventoId.HasValue) return Invalido();

        return await resultados.ExecutarEmTransacaoAsync<IActionResult>(async () =>
        {
            var id = eventoId.Value;
            await acesso.BloquearEdicaoAsync(id);
            var agora = DateTime.UtcNow;
            var convite = await Pendentes(id, agora).SingleOrDefaultAsync(c => c.TokenHash == hash);
            if (convite == null || !Enum.IsDefined(convite.Papel)) return Invalido();
            if (!await db.Users.AnyAsync(u => u.Id == UsuarioId)) return Invalido();
            if (await db.Resultados.AnyAsync(r => r.Id == id && r.UsuarioId == UsuarioId))
                return BadRequest(new { mensagem = "Você já é o dono deste churrasco." });

            var colaborador = await db.ColaboradoresChurrasco.SingleOrDefaultAsync(c => c.ResultadoId == id && c.UsuarioId == UsuarioId);
            if (colaborador?.Papel == convite.Papel)
                return BadRequest(new { mensagem = "Você já tem esse acesso ao churrasco." });
            if (colaborador == null)
            {
                if (await db.ColaboradoresChurrasco.CountAsync(c => c.ResultadoId == id) >= Limite)
                    return BadRequest(new { mensagem = "Este churrasco já tem 10 colaboradores." });
                colaborador = new ColaboradorChurrasco { ResultadoId = id, UsuarioId = UsuarioId };
                db.ColaboradoresChurrasco.Add(colaborador);
            }
            colaborador.Papel = convite.Papel;
            convite.UsadoEm = agora;
            convite.UsadoPor = UsuarioId;
            await db.SaveChangesAsync();
            await Registrar("Aceitou convite de colaboração", id);
            return Ok(new { id, meuPapel = Papel(colaborador.Papel) });
        });
    }

    // Para a tela de entrada mostrar "Fulano convidou você para ajudar no churrasco X". Exige o token completo do link
    // (que só o organizador e quem recebeu têm) e devolve só o primeiro nome de quem convidou, o nome do evento e o papel.
    [HttpPost("/api/colaboracao/consultar")]
    [AllowAnonymous]
    [EnableRateLimiting("colaboracao")]
    [RequestSizeLimit(512)]
    public async Task<IActionResult> Consultar(PedidoAceite pedido)
    {
        if (pedido.Token is not { Length: 43 } token || token.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not '-' and not '_'))
            return BadRequest(new { mensagem = ConviteInvalido });

        var hash = Hash(token);
        var agora = DateTime.UtcNow;
        var dados = await (from c in db.ConvitesColaboracao.AsNoTracking()
                           join r in db.Resultados.AsNoTracking() on c.ResultadoId equals r.Id
                           where c.TokenHash == hash && c.UsadoEm == null && c.ExpiraEm > agora
                           select new { r.NomeEvento, Nome = r.Usuario!.Nome, c.Papel }).FirstOrDefaultAsync();
        if (dados == null || !Enum.IsDefined(dados.Papel))
            return BadRequest(new { mensagem = ConviteInvalido });

        return Ok(new
        {
            donoPrimeiroNome = ChurrascoColaboracaoDto.PrimeiroNome(dados.Nome),
            nomeEvento = dados.NomeEvento,
            papel = Papel(dados.Papel)
        });
    }

    [HttpGet("/api/churrasco/compartilhados")]
    public async Task<IActionResult> Compartilhados()
    {
        var usuario = UsuarioId;
        var eventos = await (from c in db.ColaboradoresChurrasco.AsNoTracking()
                             join r in db.Resultados.AsNoTracking() on c.ResultadoId equals r.Id
                             where c.UsuarioId == usuario && r.UsuarioId != usuario
                                 && (c.Papel == PapelColaborador.Ajudante || c.Papel == PapelColaborador.Editor)
                             orderby c.DataCriacao descending
                             select new { r.Id, r.NomeEvento, r.DataEvento, r.HorarioEvento, c.Papel, Nome = r.Usuario!.Nome }).ToListAsync();
        return Ok(eventos.Select(e => new { e.Id, e.NomeEvento, e.DataEvento, e.HorarioEvento, meuPapel = Papel(e.Papel),
            donoPrimeiroNome = ChurrascoColaboracaoDto.PrimeiroNome(e.Nome) }));
    }
}
