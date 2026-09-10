using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using System.Security.Claims;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Linq;
using System;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;
using Churrasdora.Data;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize] // Exige que o usuário esteja logado
    public class ChurrascoController : ControllerBase
    {
        private readonly ICalculadoraService _calculadora;
        private readonly IResultadoRepository _resultadoRepository;
        private readonly IDicaRepository _dicaRepository;
        private readonly ILogger<ChurrascoController> _logger;

        public ChurrascoController(ICalculadoraService calculadora, IResultadoRepository resultadoRepository, IDicaRepository dicaRepository, ILogger<ChurrascoController> logger)
        {
            _calculadora = calculadora;
            _resultadoRepository = resultadoRepository;
            _dicaRepository = dicaRepository;
            _logger = logger;
        }

        // [GET] Lista de textos das dicas de churrasco (o app sorteia uma aleatoriamente no cliente)
        [HttpGet("dicas")]
        public async Task<IActionResult> ListarDicas()
        {
            try
            {
                var dicas = await _dicaRepository.ObterTodas();
                return Ok(dicas.Select(d => d.Texto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar dicas do dia");
                return StatusCode(500, new { mensagem = "Erro ao carregar as dicas." });
            }
        }

        // [POST] Criar novo churrasco
        [HttpPost]
        public async Task<ActionResult<Resultado>> CriarChurrasco([FromBody] RequisicaoChurrasco request)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                // 1. Calcula os dados do churrasco
                var resultado = await _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

                // 2. Associa os dados extras para histórico
                resultado.UsuarioId = userId;
                resultado.Configuracao = request.Configuracao;
                resultado.Convidados = request.Convidados;
                resultado.LocalEvento = request.LocalEvento;
                resultado.DataEvento = request.DataEvento;
                resultado.IsNoite = request.IsNoite;
                resultado.HorarioEvento = request.HorarioEvento;

                // Nunca confia no Id que o cliente mandou dentro de Configuracao/Convidados
                // (mass assignment) — gera Ids novos sempre, igual já é feito no AtualizarChurrasco.
                resultado.Id = Guid.NewGuid();
                resultado.ConfiguracaoId = Guid.NewGuid();
                resultado.Configuracao.Id = resultado.ConfiguracaoId;
                resultado.ConvidadosId = Guid.NewGuid();
                resultado.Convidados.Id = resultado.ConvidadosId;

                // 3. Salva no banco de dados
                await _resultadoRepository.AdicionarResultadoAsync(resultado);

                return Ok(resultado);
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException pgEx && pgEx.SqlState == PostgresErrorCodes.ForeignKeyViolation)
            {
                // O JWT ainda é válido (assinatura ok, 30 dias de validade), mas a conta do
                // usuário já não existe mais no banco — ex: exclusão feita em outro dispositivo,
                // ou pelo Super Admin, enquanto esse token continuava salvo aqui. Sem isso, o
                // usuário via só um "Erro interno no servidor" sem entender o motivo real.
                _logger.LogWarning(ex, "Tentativa de criar churrasco com UsuarioId que não existe mais (conta excluída)");
                return Unauthorized(new { mensagem = "Sua conta não existe mais. Faça login novamente." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar churrasco");
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // [GET] Listar todos os churrascos do usuário
        [HttpGet]
        public async Task<ActionResult<IEnumerable<Resultado>>> ListarChurrascos()
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var resultados = await _resultadoRepository.ObterResultadosPorUsuarioIdAsync(userId);

                return Ok(resultados);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao carregar histórico do usuário");
                return StatusCode(500, new { mensagem = "Erro ao carregar histórico." });
            }
        }

        // [GET] Obter churrasco específico
        [HttpGet("{id}")]
        public async Task<ActionResult<Resultado>> ObterChurrasco(Guid id)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var resultado = await _resultadoRepository.ObterResultadoComDetalhesAsync(id, userId);

                if (resultado == null)
                {
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                }

                return Ok(resultado);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao buscar churrasco {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao buscar churrasco." });
            }
        }

        // [PUT] Atualizar churrasco (ex: alterou convidados)
        [HttpPut("{id}")]
        public async Task<ActionResult<Resultado>> AtualizarChurrasco(Guid id, [FromBody] RequisicaoChurrasco request)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var churrascoExistente = await _resultadoRepository.ObterResultadoComDetalhesAsync(id, userId);

                if (churrascoExistente == null)
                {
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                }

                // Remove o registro existente e suas dependências (cascade delete) para evitar conflitos de relacionamento do EF Core
                await _resultadoRepository.RemoverResultadoAsync(churrascoExistente);

                // Calcula o novo resultado com as informações atualizadas
                var novoResultado = await _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

                // Associa os dados extras recebidos
                novoResultado.UsuarioId = userId;
                novoResultado.Configuracao = request.Configuracao;
                novoResultado.Convidados = request.Convidados;
                novoResultado.LocalEvento = request.LocalEvento;
                novoResultado.DataEvento = request.DataEvento;
                novoResultado.IsNoite = request.IsNoite;
                novoResultado.HorarioEvento = request.HorarioEvento;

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
                await _resultadoRepository.AdicionarResultadoAsync(novoResultado);

                return Ok(novoResultado);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao atualizar churrasco {Id}", id);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // [DELETE] Deletar churrasco
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeletarChurrasco(Guid id)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var resultado = await _resultadoRepository.ObterResultadoComDetalhesAsync(id, userId);

                if (resultado == null)
                {
                    return NotFound(new { mensagem = "Churrasco não encontrado ou não pertence a você." });
                }

                await _resultadoRepository.RemoverResultadoAsync(resultado);

                return Ok(new { mensagem = "Churrasco deletado com sucesso" });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao deletar churrasco {Id}", id);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }

    public class RequisicaoChurrasco
    {
        public string NomeEvento { get; set; } = "Churrasco";
        public string? LocalEvento { get; set; }
        public string? DataEvento { get; set; }
        public bool IsNoite { get; set; } = false;
        public string? HorarioEvento { get; set; }
        public Convidados Convidados { get; set; } = new();
        public Configuracao Configuracao { get; set; } = new();
    }
}