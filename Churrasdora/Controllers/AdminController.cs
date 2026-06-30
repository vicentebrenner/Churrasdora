using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using Churrasdora.Business.Models;
using Churrasdora.Data;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize(Roles = "SuperAdmin")]
    public class AdminController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly UserManager<Usuario> _userManager;

        public AdminController(ApplicationDbContext context, UserManager<Usuario> userManager)
        {
            _context = context;
            _userManager = userManager;
        }

        // [GET] Dashboard com métricas gerais
        [HttpGet("dashboard")]
        public async Task<IActionResult> GetDashboard()
        {
            try
            {
                var totalUsuarios = await _context.Users.CountAsync();
                var churrascos = await _context.Resultados.Include(r => r.Convidados).Include(r => r.ListaDeCompras).ToListAsync();
                
                var totalChurrascos = churrascos.Count;

                var hoje = DateTime.UtcNow.ToString("yyyy-MM-dd");
                var churrascosFuturos = churrascos
                    .Where(r => r.DataEvento != null && string.Compare(r.DataEvento, hoje) >= 0)
                    .Count();
                var churrascosPassados = totalChurrascos - churrascosFuturos;

                var totalCarneKg = churrascos.Sum(r => r.TotalCarneKg);
                var totalPessoas = churrascos.Sum(r => r.Convidados != null ? (r.Convidados.Homens + r.Convidados.Mulheres + r.Convidados.Criancas + r.Convidados.Idosos) : 0);
                var valorTotalEstimado = churrascos.Sum(r => r.ListaDeCompras != null ? r.ListaDeCompras.Sum(c => c.ValorAproximado) : 0);

                return Ok(new
                {
                    totalUsuarios,
                    totalChurrascos,
                    churrascosFuturos,
                    churrascosPassados,
                    totalCarneKg = Math.Round(totalCarneKg, 1),
                    totalPessoas,
                    valorTotalEstimado
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro ao carregar dashboard: " + ex.Message });
            }
        }

        // [GET] Listar todos os usuários com contagem de churrascos
        [HttpGet("usuarios")]
        public async Task<IActionResult> ListarUsuarios()
        {
            try
            {
                var usuarios = await _context.Users
                    .Select(u => new
                    {
                        id = u.Id,
                        nome = ((Usuario)u).Nome,
                        email = u.Email,
                        dataCriacao = ((Usuario)u).DataCriacao,
                        totalChurrascos = _context.Resultados.Count(r => r.UsuarioId == u.Id)
                    })
                    .OrderBy(u => u.nome)
                    .ToListAsync();

                return Ok(usuarios);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro ao listar usuários: " + ex.Message });
            }
        }

        // [PUT] Alterar senha de um usuário
        [HttpPut("usuarios/{id}/senha")]
        public async Task<IActionResult> AlterarSenha(string id, [FromBody] AlterarSenhaModel model)
        {
            try
            {
                var user = await _userManager.FindByIdAsync(id);
                if (user == null)
                    return NotFound(new { mensagem = "Usuário não encontrado." });

                // Remove a senha atual e define a nova
                var removeResult = await _userManager.RemovePasswordAsync(user);
                if (!removeResult.Succeeded)
                    return BadRequest(new { mensagem = "Erro ao remover senha antiga.", errors = removeResult.Errors });

                var addResult = await _userManager.AddPasswordAsync(user, model.NovaSenha);
                if (!addResult.Succeeded)
                    return BadRequest(new { mensagem = "Erro ao definir nova senha.", errors = addResult.Errors });

                // Atualiza a senha original em texto puro
                user.SenhaOriginal = model.NovaSenha;
                await _userManager.UpdateAsync(user);

                return Ok(new { mensagem = "Senha alterada com sucesso." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro ao alterar senha: " + ex.Message });
            }
        }

        // [PUT] Editar nome e email de um usuário
        [HttpPut("usuarios/{id}")]
        public async Task<IActionResult> EditarUsuario(string id, [FromBody] EditarUsuarioModel model)
        {
            try
            {
                var user = await _userManager.FindByIdAsync(id);
                if (user == null)
                    return NotFound(new { mensagem = "Usuário não encontrado." });

                if (!string.IsNullOrWhiteSpace(model.Nome))
                    user.Nome = model.Nome;

                if (!string.IsNullOrWhiteSpace(model.Email))
                {
                    user.Email = model.Email;
                    user.UserName = model.Email;
                    user.NormalizedEmail = model.Email.ToUpper();
                    user.NormalizedUserName = model.Email.ToUpper();
                }

                var result = await _userManager.UpdateAsync(user);
                if (!result.Succeeded)
                    return BadRequest(new { mensagem = "Erro ao atualizar usuário.", errors = result.Errors });

                return Ok(new { mensagem = "Usuário atualizado com sucesso." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro ao editar usuário: " + ex.Message });
            }
        }

        // [DELETE] Excluir usuário e todos os churrascos dele
        [HttpDelete("usuarios/{id}")]
        public async Task<IActionResult> ExcluirUsuario(string id)
        {
            try
            {
                var user = await _userManager.FindByIdAsync(id);
                if (user == null)
                    return NotFound(new { mensagem = "Usuário não encontrado." });

                // Excluir explicitamente os churrascos do usuário para garantir a deleção
                var churrascosUsuario = await _context.Resultados
                    .Where(r => r.UsuarioId == id)
                    .ToListAsync();
                
                if (churrascosUsuario.Any())
                {
                    _context.Resultados.RemoveRange(churrascosUsuario);
                    await _context.SaveChangesAsync();
                }

                var result = await _userManager.DeleteAsync(user);
                if (!result.Succeeded)
                    return BadRequest(new { mensagem = "Erro ao excluir usuário.", errors = result.Errors });

                return Ok(new { mensagem = "Usuário e seus churrascos excluídos com sucesso." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro ao excluir usuário: " + ex.Message });
            }
        }

        // [GET] Listar todos os churrascos de todos os usuários
        [HttpGet("churrascos")]
        public async Task<IActionResult> ListarTodosChurrascos()
        {
            try
            {
                var churrascos = await _context.Resultados
                    .Include(r => r.Convidados)
                    .Include(r => r.Configuracao)
                    .Include(r => r.ListaDeCompras)
                    .Include(r => r.Usuario)
                    .OrderByDescending(r => r.DataCriacao)
                    .Select(r => new
                    {
                        id = r.Id,
                        nomeEvento = r.NomeEvento,
                        localEvento = r.LocalEvento,
                        dataEvento = r.DataEvento,
                        isNoite = r.IsNoite,
                        dataCriacao = r.DataCriacao,
                        totalCarneKg = r.TotalCarneKg,
                        valorTotal = r.ListaDeCompras.Sum(i => i.ValorAproximado),
                        totalPessoas = r.Convidados.Homens + r.Convidados.Mulheres + r.Convidados.Criancas + r.Convidados.Idosos,
                        convidados = new
                        {
                            homens = r.Convidados.Homens,
                            mulheres = r.Convidados.Mulheres,
                            criancas = r.Convidados.Criancas,
                            idosos = r.Convidados.Idosos
                        },
                        usuarioNome = r.Usuario != null ? r.Usuario.Nome : "Desconhecido",
                        usuarioEmail = r.Usuario != null ? r.Usuario.Email : "N/D",
                        usuarioId = r.UsuarioId,
                        listaDeCompras = r.ListaDeCompras.Select(i => new
                        {
                            nome = i.Nome,
                            quantidade = i.Quantidade,
                            unidadeMedida = i.UnidadeMedida,
                            valorAproximado = i.ValorAproximado
                        }).ToList()
                    })
                    .ToListAsync();

                return Ok(churrascos);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro ao listar churrascos: " + ex.Message });
            }
        }

        // [DELETE] Excluir um churrasco específico
        [HttpDelete("churrascos/{id}")]
        public async Task<IActionResult> ExcluirChurrasco(Guid id)
        {
            try
            {
                var resultado = await _context.Resultados.FirstOrDefaultAsync(r => r.Id == id);
                if (resultado == null)
                    return NotFound(new { mensagem = "Churrasco não encontrado." });

                _context.Resultados.Remove(resultado);
                await _context.SaveChangesAsync();

                return Ok(new { mensagem = "Churrasco excluído com sucesso." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { mensagem = "Erro ao excluir churrasco: " + ex.Message });
            }
        }
    }

    // DTOs para o Admin
    public class AlterarSenhaModel
    {
        public string NovaSenha { get; set; } = string.Empty;
    }

    public class EditarUsuarioModel
    {
        public string? Nome { get; set; }
        public string? Email { get; set; }
    }
}
