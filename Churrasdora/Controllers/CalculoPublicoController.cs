using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.RateLimiting;

namespace Churrasdora.Controllers;

[ApiController]
[Route("api/calculo")]
[AllowAnonymous]
[EnableRateLimiting("calculoPublico")]
public class CalculoPublicoController(ICalculadoraService calculadora) : ControllerBase
{
    [HttpPost]
    [RequestSizeLimit(65536)]
    [TamanhoCalculoPublico]
    public async Task<ActionResult<Resultado>> Calcular([FromBody] RequisicaoChurrasco request)
    {
        var erro = RequisicaoChurrascoRegras.Validar(request);
        if (erro != null) return BadRequest(new { mensagem = erro });
        if (request.Configuracao.ProdutosGenericos.Count > 0)
            return BadRequest(new { mensagem = "Outros produtos exigem uma conta. Entre para incluí-los no churrasco." });
        request.Convidados.SincronizarTotais();
        request.Configuracao.UsarHistorico = false;
        request.Configuracao.Id = Guid.NewGuid();
        request.Convidados.Id = Guid.NewGuid();
        var resultado = await calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento, request.DuracaoHoras);
        resultado.UsuarioId = null;
        resultado.Configuracao = request.Configuracao;
        resultado.Convidados = request.Convidados;
        resultado.DataEvento = request.DataEvento;
        resultado.HorarioEvento = request.HorarioEvento;
        resultado.DuracaoHoras = request.DuracaoHoras;
        resultado.IsNoite = request.IsNoite;
        return Ok(resultado);
    }
}

public sealed class TamanhoCalculoPublicoAttribute : Attribute, IAsyncResourceFilter
{
    public async Task OnResourceExecutionAsync(ResourceExecutingContext context, ResourceExecutionDelegate next)
    {
        const int limite = 65536;
        var request = context.HttpContext.Request;
        ObjectResult MuitoGrande() => new(new { mensagem = "O cálculo pode ter no máximo 64 KB de dados." }) { StatusCode = 413 };
        if (request.ContentLength > limite) { context.Result = MuitoGrande(); return; }
        var original = request.Body;
        using var corpo = new MemoryStream();
        try
        {
            var buffer = new byte[8192];
            int lidos;
            while ((lidos = await original.ReadAsync(buffer.AsMemory(0, Math.Min(buffer.Length, limite + 1 - (int)corpo.Length)), context.HttpContext.RequestAborted)) > 0)
            {
                await corpo.WriteAsync(buffer.AsMemory(0, lidos), context.HttpContext.RequestAborted);
                if (corpo.Length > limite) { context.Result = MuitoGrande(); return; }
            }
            corpo.Position = 0;
            request.Body = corpo;
            await next();
        }
        catch (BadHttpRequestException ex) when (ex.StatusCode == 413) { context.Result = MuitoGrande(); }
        finally { request.Body = original; }
    }
}
