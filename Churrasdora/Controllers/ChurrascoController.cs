using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;
using Churrasdora.Data;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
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
                // 1. Calcula os dados do churrasco
                var resultado = _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

                // 2. Associa os dados extras para histórico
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
            var resultados = await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras)
                .OrderByDescending(r => r.DataCriacao)
                .ToListAsync();

            return Ok(resultados);
        }

        // [GET] Obter churrasco específico
        [HttpGet("{id}")]
        public async Task<ActionResult<Resultado>> ObterChurrasco(Guid id)
        {
            var resultado = await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras)
                .FirstOrDefaultAsync(r => r.Id == id);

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
            try
            {
                var churrascoExistente = await _context.Resultados
                    .Include(r => r.Convidados)
                    .Include(r => r.Configuracao)
                    .Include(r => r.ListaDeCompras)
                    .FirstOrDefaultAsync(r => r.Id == id);

                if (churrascoExistente == null)
                {
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                }

                // Remove o registro existente e suas dependências (cascade delete) para evitar conflitos de relacionamento do EF Core
                _context.Resultados.Remove(churrascoExistente);
                await _context.SaveChangesAsync();

                // Calcula o novo resultado com as informações atualizadas
                var novoResultado = _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

                // Associa os dados extras recebidos
                novoResultado.Configuracao = request.Configuracao;
                novoResultado.Convidados = request.Convidados;

                // Garante que o mesmo ID seja preservado
                novoResultado.Id = id;
                novoResultado.ConfiguracaoId = Guid.NewGuid();
                novoResultado.Configuracao.Id = novoResultado.ConfiguracaoId;
                novoResultado.ConvidadosId = Guid.NewGuid();
                novoResultado.Convidados.Id = novoResultado.ConvidadosId;

                // Garante que todas as datas usem o formato UTC antes de enviar ao PostgreSQL
                novoResultado.DataCriacao = DateTime.UtcNow;
                novoResultado.Configuracao.DataCriacao = DateTime.UtcNow;
                novoResultado.Convidados.DataCriacao = DateTime.UtcNow;
                foreach (var item in novoResultado.ListaDeCompras)
                {
                    item.DataCriacao = DateTime.UtcNow;
                }

                // Adiciona o novo resultado recalculado
                _context.Resultados.Add(novoResultado);
                await _context.SaveChangesAsync();

                return Ok(novoResultado);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro interno no servidor: " + ex.Message, stack = ex.StackTrace, inner = ex.InnerException?.Message });
            }
        }

        // [DELETE] Deletar churrasco
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeletarChurrasco(Guid id)
        {
            try
            {
                var resultado = await _context.Resultados
                    .FirstOrDefaultAsync(r => r.Id == id);

                if (resultado == null)
                {
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                }

                _context.Resultados.Remove(resultado);
                await _context.SaveChangesAsync();

                return Ok(new { mensagem = "Churrasco deletado com sucesso" });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro interno no servidor: " + ex.Message, stack = ex.StackTrace, inner = ex.InnerException?.Message });
            }
        }
    }

    public class RequisicaoChurrasco
    {
        public string NomeEvento { get; set; } = "Churrasco";
        public Convidados Convidados { get; set; } = new();
        public Configuracao Configuracao { get; set; } = new();
    }
}