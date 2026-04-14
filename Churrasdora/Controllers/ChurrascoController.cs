using Microsoft.AspNetCore.Mvc;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;

namespace Churrasdora.Controllers // Adicionado o namespace
{
    [ApiController]
    [Route("api/[controller]")]
    public class ChurrascoController : ControllerBase
    {
        private readonly ICalculadoraService _calculadora; // Usar a interface

        // O .NET injeta automaticamente o serviço aqui (graças ao AddScoped no Program.cs)
        public ChurrascoController(ICalculadoraService calculadora)
        {
            _calculadora = calculadora;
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
}