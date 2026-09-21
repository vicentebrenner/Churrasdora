using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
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
    [Authorize]
    public class ChurrascoController : ControllerBase
    {
        private readonly ICalculadoraService _calculadora;
        private readonly IResultadoRepository _resultadoRepository;
        private readonly IDicaRepository _dicaRepository;
        private readonly UserManager<Usuario> _userManager;
        private readonly ILogger<ChurrascoController> _logger;

        public ChurrascoController(ICalculadoraService calculadora, IResultadoRepository resultadoRepository, IDicaRepository dicaRepository, UserManager<Usuario> userManager, ILogger<ChurrascoController> logger)
        {
            _calculadora = calculadora;
            _resultadoRepository = resultadoRepository;
            _dicaRepository = dicaRepository;
            _userManager = userManager;
            _logger = logger;
        }

        // O cliente sorteia uma dica aleatória dessa lista.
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

        [HttpPost]
        public async Task<ActionResult<Resultado>> CriarChurrasco([FromBody] RequisicaoChurrasco request)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                // O JWT ainda pode ser válido (assinatura ok, 30 dias de validade) mas a conta já
                // não existir mais no banco -- ex: exclusão feita em outro dispositivo, ou pelo
                // Super Admin, enquanto esse token continuava salvo aqui. Checar isso ANTES de
                // calcular/tentar salvar evita a violação de foreign key em Resultados.UsuarioId
                // (achado em 2026-09-21: o INSERT fadado ao erro gerava um log de Error do EF Core
                // que virava ruído no Sentry mesmo com o 401 sendo tratado corretamente -- tentar
                // filtrar isso via Sentry BeforeSend não funcionou de forma confiável, resolver na
                // raiz evitando o INSERT é mais simples e também poupa um round-trip fadado a falhar).
                if (await _userManager.FindByIdAsync(userId!) == null)
                {
                    return Unauthorized(new { mensagem = "Sua conta não existe mais. Faça login novamente." });
                }

                var resultado = await _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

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

                await _resultadoRepository.AdicionarResultadoAsync(resultado);

                return Ok(resultado);
            }
            catch (DbUpdateException ex) when (ex.InnerException is PostgresException pgEx && pgEx.SqlState == PostgresErrorCodes.ForeignKeyViolation)
            {
                // Fallback defensivo pra uma janela de corrida bem pequena (conta excluída entre a
                // checagem acima e este INSERT) -- na prática a checagem de FindByIdAsync acima já
                // cobre quase todos os casos reais, isso aqui é só rede de segurança.
                _logger.LogWarning(ex, "Tentativa de criar churrasco com UsuarioId que não existe mais (conta excluída)");
                return Unauthorized(new { mensagem = "Sua conta não existe mais. Faça login novamente." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar churrasco");
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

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

                // Remove e recria (em vez de atualizar in-place) para evitar conflitos de
                // relacionamento do EF Core com as entidades filhas (Configuracao/Convidados/ListaDeCompras).
                await _resultadoRepository.RemoverResultadoAsync(churrascoExistente);

                var novoResultado = await _calculadora.Calcular(request.Configuracao, request.Convidados, request.NomeEvento);

                novoResultado.UsuarioId = userId;
                novoResultado.Configuracao = request.Configuracao;
                novoResultado.Convidados = request.Convidados;
                novoResultado.LocalEvento = request.LocalEvento;
                novoResultado.DataEvento = request.DataEvento;
                novoResultado.IsNoite = request.IsNoite;
                novoResultado.HorarioEvento = request.HorarioEvento;

                // Preserva o mesmo Id apesar do remove+recria acima
                novoResultado.Id = id;
                novoResultado.ConfiguracaoId = Guid.NewGuid();
                novoResultado.Configuracao.Id = novoResultado.ConfiguracaoId;
                novoResultado.ConvidadosId = Guid.NewGuid();
                novoResultado.Convidados.Id = novoResultado.ConvidadosId;

                // Postgres exige DateTime com Kind Utc para colunas timestamptz
                novoResultado.DataCriacao = DateTime.UtcNow;
                novoResultado.Configuracao.DataCriacao = DateTime.UtcNow;
                novoResultado.Convidados.DataCriacao = DateTime.UtcNow;
                foreach (var item in novoResultado.ListaDeCompras)
                {
                    item.DataCriacao = DateTime.UtcNow;
                }

                await _resultadoRepository.AdicionarResultadoAsync(novoResultado);

                return Ok(novoResultado);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao atualizar churrasco {Id}", id);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // Checklist de compras (card #25): marca/desmarca um item da lista já salva, sem precisar
        // recalcular o churrasco inteiro. Só afeta o campo Comprado, nada mais do item muda.
        [HttpPatch("item/{itemId}/comprado")]
        public async Task<IActionResult> AlternarItemComprado(Guid itemId, [FromBody] AlternarCompradoRequest request)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var atualizado = await _resultadoRepository.AtualizarItemCompradoAsync(itemId, userId, request.Comprado);

                if (!atualizado)
                {
                    return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
                }

                return Ok(new { mensagem = "Atualizado." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao marcar item {ItemId} como comprado", itemId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // Ajustar preço de um item da lista de compras SÓ NESSE churrasco (card #22) -- ex: pagou
        // mais barato numa promoção, ou o preço automático tá desatualizado pro mercado que a
        // pessoa usa. Diferente do ajuste manual do admin (PrecoProduto.AjustadoManualmente), que
        // muda o preço de referência pra TODO MUNDO -- esse aqui só sobrescreve o item, sem afetar
        // o preço padrão do sistema nem outros churrascos.
        [HttpPatch("item/{itemId}/preco")]
        public async Task<IActionResult> AjustarPrecoItem(Guid itemId, [FromBody] AjustarPrecoRequest request)
        {
            try
            {
                if (request.NovoValor < 0)
                {
                    return BadRequest(new { mensagem = "O preço não pode ser negativo." });
                }

                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var atualizado = await _resultadoRepository.AjustarPrecoItemAsync(itemId, userId, request.NovoValor);

                if (!atualizado)
                {
                    return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
                }

                return Ok(new { mensagem = "Preço ajustado." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao ajustar preço do item {ItemId}", itemId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // Checklist de compras (card #25): remove um item de vez da lista, pra quando a pessoa
        // desiste de comprar algo (viu muito caro no mercado, por exemplo). Diferente de marcar
        // como comprado -- esse item some da lista e do Total Estimado, não fica só riscado.
        [HttpDelete("item/{itemId}")]
        public async Task<IActionResult> RemoverItemCompra(Guid itemId)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);

                var removido = await _resultadoRepository.RemoverItemCompraAsync(itemId, userId);

                if (!removido)
                {
                    return NotFound(new { mensagem = "Item não encontrado ou não pertence a você." });
                }

                return Ok(new { mensagem = "Item removido." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover item {ItemId}", itemId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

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

    public class AlternarCompradoRequest
    {
        public bool Comprado { get; set; }
    }

    public class AjustarPrecoRequest
    {
        public double NovoValor { get; set; }
    }
}