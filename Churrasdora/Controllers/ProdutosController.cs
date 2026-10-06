using System;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/produtos")]
    [Authorize]
    public class ProdutosController : ControllerBase
    {
        private readonly IProdutoGenericoRepository _produtoRepository;
        private readonly ILogger<ProdutosController> _logger;

        public ProdutosController(IProdutoGenericoRepository produtoRepository, ILogger<ProdutosController> logger)
        {
            _produtoRepository = produtoRepository;
            _logger = logger;
        }

        [HttpGet]
        public async Task<IActionResult> Listar()
        {
            try
            {
                var produtos = await _produtoRepository.ListarAtivos();
                return Ok(produtos.Select(p => ProdutoValidacao.ProjetarUsuario(p)));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar produtos para o usuário");
                return StatusCode(500, new { mensagem = "Erro ao carregar os produtos." });
            }
        }
    }
}
