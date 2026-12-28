using System.Security.Claims;
using Churrasdora.Business.Enums;
using Churrasdora.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;

namespace Churrasdora.Business.Services;

public sealed record AcessoAoChurrasco(Guid ResultadoId, string DonoId, AcessoChurrasco Papel);

public sealed class AcessoChurrascoService(ApplicationDbContext db)
{
    public AcessoAoChurrasco? Atual { get; internal set; }

    public async Task<AcessoAoChurrasco?> ObterAcessoAsync(Guid resultadoId, string? usuario)
    {
        if (string.IsNullOrEmpty(usuario)) return null;
        var dados = await db.Resultados.AsNoTracking().Where(r => r.Id == resultadoId).Select(r => new
        {
            r.UsuarioId,
            Papel = db.ColaboradoresChurrasco.Where(c => c.ResultadoId == r.Id && c.UsuarioId == usuario)
                .Select(c => (PapelColaborador?)c.Papel).FirstOrDefault()
        }).SingleOrDefaultAsync();
        if (dados?.UsuarioId == null) return null;
        var papel = AcessoChurrascoRegras.Determinar(dados.UsuarioId, usuario, dados.Papel);
        return papel == AcessoChurrasco.Nenhum ? null : new(resultadoId, dados.UsuarioId, papel);
    }

    public Task<Guid?> ResultadoDoItemAsync(Guid itemId) => db.ItensCompra.AsNoTracking()
        .Where(i => i.Id == itemId).Select(i => (Guid?)i.ResultadoId).SingleOrDefaultAsync();

    public Task BloquearEdicaoAsync(Guid resultadoId) =>
        db.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({resultadoId.ToString()}, 136))");

    // Editar apaga e recria o churrasco com tudo o que é dele: quem grava em paralelo espera a edição terminar.
    public async Task<T> ComTravaDeEdicaoAsync<T>(Guid resultadoId, Func<Task<T>> gravar)
    {
        await using var transacao = await db.Database.BeginTransactionAsync();
        await BloquearEdicaoAsync(resultadoId);
        var resultado = await gravar();
        await transacao.CommitAsync();
        return resultado;
    }

    public static string DonoAutorizado(HttpContext contexto) =>
        contexto.RequestServices.GetRequiredService<AcessoChurrascoService>().Atual?.DonoId
        ?? throw new InvalidOperationException("A ação exige autorização de acesso ao churrasco.");

    public static ActionResult Negar(AcessoAoChurrasco? acesso) => acesso == null
        ? new NotFoundObjectResult(new { mensagem = "Churrasco não encontrado ou não pertence a você." })
        : new ObjectResult(new { mensagem = "Você não tem permissão para isso neste churrasco." }) { StatusCode = 403 };
}

[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class ExigirAcessoChurrascoAttribute(AcessoChurrasco minimo, string parametro = "id", bool item = false) : ActionFilterAttribute
{
    public override async Task OnActionExecutionAsync(ActionExecutingContext contexto, ActionExecutionDelegate executar)
    {
        var servico = contexto.HttpContext.RequestServices.GetRequiredService<AcessoChurrascoService>();
        var usuario = contexto.HttpContext.User.FindFirstValue(ClaimTypes.NameIdentifier);
        var valor = contexto.RouteData.Values.GetValueOrDefault(parametro)?.ToString();
        var resultadoId = Guid.TryParse(valor, out var id) ? item ? await servico.ResultadoDoItemAsync(id) : id : null;
        var acesso = resultadoId.HasValue ? await servico.ObterAcessoAsync(resultadoId.Value, usuario) : null;
        if (acesso == null || !AcessoChurrascoRegras.Permite(acesso.Papel, minimo))
        {
            contexto.Result = AcessoChurrascoService.Negar(acesso);
            return;
        }

        servico.Atual = acesso;
        await executar();
    }
}
