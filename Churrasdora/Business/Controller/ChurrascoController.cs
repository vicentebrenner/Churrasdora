using Microsoft.AspNetCore.Mvc;
using Churrasdora.Business.Modelos;
using Churrasdora.Business.Servicos;

[ApiController]
[Route("api/[controller]")]
public class ChurrascoController : ControllerBase
{
    private readonly CalculadoraService _calculadora;

    public ChurrascoController()
    {
        _calculadora = new CalculadoraService();
    }

    [HttpPost("calcular")]
    public ActionResult<Resultado> CalcularChurrasco([FromBody] RequisicaoChurrasco request)
    {
        var resultado = _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

        return Ok(resultado);
    }
}

public class RequisicaoChurrasco
{
    public string NomeEvento { get; set; } = "Churrasco";
    public Convidados Convidados { get; set; } = new();
    public Configuracao Configuracao { get; set; } = new();
}