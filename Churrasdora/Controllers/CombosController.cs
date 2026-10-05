using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize]
    public class CombosController : ControllerBase
    {
        private readonly IComboRepository _comboRepository;
        private readonly ILogger<CombosController> _logger;

        public CombosController(IComboRepository comboRepository, ILogger<CombosController> logger)
        {
            _comboRepository = comboRepository;
            _logger = logger;
        }

        private string? UsuarioId => User.FindFirstValue(ClaimTypes.NameIdentifier);

        [HttpGet]
        public async Task<IActionResult> Listar()
        {
            try
            {
                var usuarioId = UsuarioId;
                var gerais = await _comboRepository.ListarGerais();
                var pessoais = usuarioId == null
                    ? new List<ComboPredefinido>()
                    : await _comboRepository.ListarDoUsuario(usuarioId);

                var ocultosGerais = usuarioId == null
                    ? new HashSet<Guid>()
                    : await _comboRepository.IdsGeraisOcultosPor(usuarioId);

                return Ok(new
                {
                    gerais = gerais.Select(c => ComboValidacao.Projetar(c, ocultosGerais.Contains(c.Id))),
                    pessoais = pessoais.Select(c => ComboValidacao.Projetar(c)),
                    limitePessoais = ComboValidacao.LimitePessoais
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar combos");
                return StatusCode(500, new { mensagem = "Erro ao carregar os combos." });
            }
        }

        [HttpPost]
        public async Task<IActionResult> Criar([FromBody] ComboModel modelo)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();

                if (User.IsInRole("SuperAdmin"))
                    return BadRequest(new { mensagem = "O Super Admin gerencia os combos pelo painel admin." });

                if (await _comboRepository.ContarDoUsuario(usuarioId) >= ComboValidacao.LimitePessoais)
                    return BadRequest(new { mensagem = $"Você pode ter no máximo {ComboValidacao.LimitePessoais} combos. Exclua um para criar outro." });

                var combo = new ComboPredefinido { UsuarioId = usuarioId };
                var erro = ComboValidacao.Aplicar(modelo, combo);
                if (erro != null) return BadRequest(new { mensagem = erro });

                await _comboRepository.Adicionar(combo);
                return Ok(ComboValidacao.Projetar(combo));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar combo");
                return StatusCode(500, new { mensagem = "Erro ao salvar o combo." });
            }
        }

        [HttpPut("{id}")]
        public async Task<IActionResult> Editar(Guid id, [FromBody] ComboModel modelo)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();

                var combo = await _comboRepository.ObterDoUsuario(id, usuarioId);
                if (combo == null) return NotFound(new { mensagem = "Combo não encontrado." });

                var erro = ComboValidacao.Aplicar(modelo, combo);
                if (erro != null) return BadRequest(new { mensagem = erro });

                await _comboRepository.Salvar();
                return Ok(ComboValidacao.Projetar(combo));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao editar combo {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao salvar o combo." });
            }
        }

        [HttpPut("{id}/favorito")]
        public async Task<IActionResult> Favoritar(Guid id, [FromBody] FavoritoModel modelo)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();

                var combo = await _comboRepository.ObterDoUsuario(id, usuarioId);
                if (combo == null) return NotFound(new { mensagem = "Combo não encontrado." });

                combo.Favorito = modelo.Favorito;
                await _comboRepository.Salvar();
                return Ok(ComboValidacao.Projetar(combo));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao favoritar combo {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao favoritar o combo." });
            }
        }

        [HttpPut("{id}/oculto")]
        public async Task<IActionResult> Ocultar(Guid id, [FromBody] OcultoModel modelo)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();

                if (User.IsInRole("SuperAdmin"))
                    return BadRequest(new { mensagem = "O Super Admin gerencia os combos pelo painel admin." });

                var pessoal = await _comboRepository.ObterDoUsuario(id, usuarioId);
                if (pessoal != null)
                {
                    pessoal.Oculto = modelo.Oculto;
                    await _comboRepository.Salvar();
                    return Ok(ComboValidacao.Projetar(pessoal));
                }

                var geral = await _comboRepository.ObterGeral(id);
                if (geral == null) return NotFound(new { mensagem = "Combo não encontrado." });

                await _comboRepository.DefinirOcultoGeral(usuarioId, id, modelo.Oculto);
                return Ok(ComboValidacao.Projetar(geral, modelo.Oculto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao ocultar combo {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao ocultar o combo." });
            }
        }

        [HttpPost("{id}/uso")]
        public async Task<IActionResult> RegistrarUso(Guid id)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();

                var combo = await _comboRepository.ObterDoUsuario(id, usuarioId);
                if (combo == null) return NotFound(new { mensagem = "Combo não encontrado." });

                combo.UltimoUsoEm = DateTime.UtcNow;
                await _comboRepository.Salvar();
                return NoContent();
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao registrar uso do combo {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao registrar o uso do combo." });
            }
        }

        [HttpDelete("{id}")]
        public async Task<IActionResult> Excluir(Guid id)
        {
            try
            {
                var usuarioId = UsuarioId;
                if (usuarioId == null) return Unauthorized();

                var combo = await _comboRepository.ObterDoUsuario(id, usuarioId);
                if (combo == null) return NotFound(new { mensagem = "Combo não encontrado." });

                await _comboRepository.Remover(combo);
                return Ok(new { mensagem = "Combo excluído." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir combo {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao excluir o combo." });
            }
        }
    }
}
