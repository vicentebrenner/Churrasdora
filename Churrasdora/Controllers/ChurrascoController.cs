using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using System.IdentityModel.Tokens.Jwt;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;
using Churrasdora.Data;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize] // Exige que o usuário esteja logado
    public class ChurrascoController : ControllerBase
    {
        private readonly ICalculadoraService _calculadora;
        private readonly ApplicationDbContext _context;

        public ChurrascoController(ICalculadoraService calculadora, ApplicationDbContext context)
        {
            _calculadora = calculadora;
            _context = context;
        }

        // [POST] Criar novo churrasco
        [HttpPost]
        public async Task<ActionResult<Resultado>> CriarChurrasco([FromBody] RequisicaoChurrasco request)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
                if (string.IsNullOrEmpty(userId)) return Unauthorized(new { mensagem = "Token inválido ou expirado." });

                // 1. Calcula os dados do churrasco
                var resultado = _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

                // 2. Associa os dados extras para histórico
                resultado.UsuarioId = userId;
                resultado.Configuracao = request.Configuracao;
                resultado.Convidados = request.Convidados;

                // 3. Salva no banco de dados
                _context.Resultados.Add(resultado);
                await _context.SaveChangesAsync();

                return Ok(resultado);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro interno no servidor: " + ex.Message, stack = ex.StackTrace, inner = ex.InnerException?.Message });
            }
        }

        // [GET] Listar todos os churrascos do usuário
        [HttpGet]
        public async Task<ActionResult<IEnumerable<Resultado>>> ListarChurrascos()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
            if (string.IsNullOrEmpty(userId)) return Unauthorized();

            var resultados = await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras)
                .Where(r => r.UsuarioId == userId)
                .OrderByDescending(r => r.DataCriacao)
                .ToListAsync();

            return Ok(resultados);
        }

        // [GET] Obter churrasco específico
        [HttpGet("{id}")]
        public async Task<ActionResult<Resultado>> ObterChurrasco(Guid id)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
            if (string.IsNullOrEmpty(userId)) return Unauthorized();

            var resultado = await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras)
                .FirstOrDefaultAsync(r => r.Id == id && r.UsuarioId == userId);

            if (resultado == null)
            {
                return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
            }

            return Ok(resultado);
        }

        // [PUT] Atualizar churrasco (ex: alterou convidados)
        [HttpPut("{id}")]
        public async Task<ActionResult<Resultado>> AtualizarChurrasco(Guid id, [FromBody] RequisicaoChurrasco request)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
            if (string.IsNullOrEmpty(userId)) return Unauthorized();

            var churrascoExistente = await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras)
                .FirstOrDefaultAsync(r => r.Id == id && r.UsuarioId == userId);

            if (churrascoExistente == null)
            {
                return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
            }

            // Recalcula com as novas informações
            var novoResultado = _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

            // Apagamos as listas antigas para inserir as novas
            _context.ItensCompra.RemoveRange(churrascoExistente.ListaDeCompras);

            // Atualiza os valores do resultado
            churrascoExistente.NomeEvento = novoResultado.NomeEvento;
            churrascoExistente.TotalCarneKg = novoResultado.TotalCarneKg;
            churrascoExistente.TotalPetiscosKg = novoResultado.TotalPetiscosKg;
            churrascoExistente.SacosCarvao = novoResultado.SacosCarvao;
            churrascoExistente.GramasPorPessoa = novoResultado.GramasPorPessoa;
            churrascoExistente.ValorPorPagante = novoResultado.ValorPorPagante;
            churrascoExistente.ListaDeCompras = novoResultado.ListaDeCompras;

            // Atualiza a configuração
            churrascoExistente.Configuracao.CortesBovinos = request.Configuracao.CortesBovinos;
            churrascoExistente.Configuracao.CortesSuinos = request.Configuracao.CortesSuinos;
            churrascoExistente.Configuracao.CortesFrango = request.Configuracao.CortesFrango;
            churrascoExistente.Configuracao.Petiscos = request.Configuracao.Petiscos;
            churrascoExistente.Configuracao.CalcularCarvao = request.Configuracao.CalcularCarvao;

            // Atualiza os convidados
            churrascoExistente.Convidados.Homens = request.Convidados.Homens;
            churrascoExistente.Convidados.Mulheres = request.Convidados.Mulheres;
            churrascoExistente.Convidados.Idosos = request.Convidados.Idosos;
            churrascoExistente.Convidados.Criancas = request.Convidados.Criancas;

            await _context.SaveChangesAsync();

            return Ok(churrascoExistente);
        }

        // [DELETE] Deletar churrasco
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeletarChurrasco(Guid id)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue(JwtRegisteredClaimNames.Sub);
            if (string.IsNullOrEmpty(userId)) return Unauthorized();

            var resultado = await _context.Resultados
                .FirstOrDefaultAsync(r => r.Id == id && r.UsuarioId == userId);

            if (resultado == null)
            {
                return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
            }

            _context.Resultados.Remove(resultado);
            await _context.SaveChangesAsync();

            return Ok(new { mensagem = "Churrasco deletado com sucesso" });
        }
    }

    public class RequisicaoChurrasco
    {
        public string NomeEvento { get; set; } = "Churrasco";
        public Convidados Convidados { get; set; } = new();
        public Configuracao Configuracao { get; set; } = new();
    }
}