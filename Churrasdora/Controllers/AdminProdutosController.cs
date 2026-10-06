using System;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/admin/produtos")]
    [Authorize(Roles = "SuperAdmin")]
    public class AdminProdutosController : ControllerBase
    {
        private readonly IProdutoGenericoRepository _produtoRepository;
        private readonly AuditLogService _auditLogService;
        private readonly ILogger<AdminProdutosController> _logger;

        public AdminProdutosController(IProdutoGenericoRepository produtoRepository, AuditLogService auditLogService, ILogger<AdminProdutosController> logger)
        {
            _produtoRepository = produtoRepository;
            _auditLogService = auditLogService;
            _logger = logger;
        }

        [HttpGet]
        public async Task<IActionResult> Listar()
        {
            try
            {
                var produtos = await _produtoRepository.ListarTodos();
                return Ok(produtos.Select(p => ProdutoValidacao.ProjetarAdmin(p)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar produtos genéricos");
                return StatusCode(500, new { mensagem = "Erro ao carregar os produtos." });
            }
        }

        [HttpPost]
        public async Task<IActionResult> Criar([FromBody] ProdutoModel modelo)
        {
            try
            {
                var produto = new ProdutoGenerico();
                var erro = ProdutoValidacao.Aplicar(modelo, produto, await _produtoRepository.ListarTodos());
                if (erro != null) return BadRequest(new { mensagem = erro });

                produto.Ordem = await _produtoRepository.ProximaOrdem();
                await _produtoRepository.Adicionar(produto);

                await _auditLogService.RegistrarAsync(HttpContext, "Produtos", $"Cadastrou o produto \"{produto.Nome}\" (R$ {produto.Preco:F2})");
                return Ok(ProdutoValidacao.ProjetarAdmin(produto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar produto genérico");
                return StatusCode(500, new { mensagem = "Erro ao cadastrar o produto." });
            }
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> Editar(Guid id, [FromBody] ProdutoModel modelo)
        {
            try
            {
                var produto = await _produtoRepository.Obter(id);
                if (produto == null) return NotFound(new { mensagem = "Produto não encontrado." });

                var nomeAntigo = produto.Nome;
                var precoAntigo = produto.Preco;
                var erro = ProdutoValidacao.Aplicar(modelo, produto, await _produtoRepository.ListarTodos());
                if (erro != null) return BadRequest(new { mensagem = erro });

                await _produtoRepository.Salvar();

                var descricao = nomeAntigo == produto.Nome ? $"Editou o produto \"{produto.Nome}\"" : $"Editou o produto \"{nomeAntigo}\" (agora \"{produto.Nome}\")";
                if (precoAntigo != produto.Preco) descricao += $", preço de R$ {precoAntigo:F2} para R$ {produto.Preco:F2}";
                await _auditLogService.RegistrarAsync(HttpContext, "Produtos", descricao);
                return Ok(ProdutoValidacao.ProjetarAdmin(produto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao editar produto genérico {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao editar o produto." });
            }
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Excluir(Guid id)
        {
            try
            {
                var produto = await _produtoRepository.Obter(id);
                if (produto == null) return NotFound(new { mensagem = "Produto não encontrado." });

                await _produtoRepository.Remover(produto);

                await _auditLogService.RegistrarAsync(HttpContext, "Produtos", $"Excluiu o produto \"{produto.Nome}\"");
                return Ok(new { mensagem = "Produto excluído." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir produto genérico {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao excluir o produto." });
            }
        }

        [HttpPut("{id}/ativo")]
        public async Task<IActionResult> DefinirAtivo(Guid id, [FromBody] AtivoModel modelo)
        {
            try
            {
                var produto = await _produtoRepository.Obter(id);
                if (produto == null) return NotFound(new { mensagem = "Produto não encontrado." });

                produto.Ativo = modelo.Ativo;
                await _produtoRepository.Salvar();

                await _auditLogService.RegistrarAsync(HttpContext, "Produtos",
                    modelo.Ativo ? $"Ativou o produto \"{produto.Nome}\"" : $"Desativou o produto \"{produto.Nome}\"");
                return Ok(ProdutoValidacao.ProjetarAdmin(produto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao ativar/desativar produto genérico {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao atualizar o produto." });
            }
        }
    }
}
