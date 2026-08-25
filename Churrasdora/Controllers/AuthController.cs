using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly UserManager<Usuario> _userManager;
        private readonly SignInManager<Usuario> _signInManager;
        private readonly IConfiguration _configuration;
        private readonly IResultadoRepository _resultadoRepository;
        private readonly IMemoryCache _cache;

        // Bloqueio de força bruta contra o login do Super Admin: ele não é um Usuario real no
        // banco, então não passa pelo Lockout do Identity que já protege os usuários comuns.
        private const int SUPERADMIN_MAX_TENTATIVAS = 5;
        private static readonly TimeSpan SUPERADMIN_JANELA_BLOQUEIO = TimeSpan.FromMinutes(15);

        public AuthController(UserManager<Usuario> userManager, SignInManager<Usuario> signInManager, IConfiguration configuration, IResultadoRepository resultadoRepository, IMemoryCache cache)
        {
            _userManager = userManager;
            _signInManager = signInManager;
            _configuration = configuration;
            _resultadoRepository = resultadoRepository;
            _cache = cache;
        }

        private string ObterIpCliente()
        {
            return HttpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido";
        }

        private bool SuperAdminBloqueado(string ip) => _cache.TryGetValue($"superadmin_lockout_{ip}", out _);

        private void RegistrarFalhaSuperAdmin(string ip)
        {
            var chaveTentativas = $"superadmin_fails_{ip}";
            var tentativas = _cache.GetOrCreate(chaveTentativas, entry =>
            {
                entry.AbsoluteExpirationRelativeToNow = SUPERADMIN_JANELA_BLOQUEIO;
                return 0;
            });
            tentativas++;
            _cache.Set(chaveTentativas, tentativas, SUPERADMIN_JANELA_BLOQUEIO);

            if (tentativas >= SUPERADMIN_MAX_TENTATIVAS)
            {
                _cache.Set($"superadmin_lockout_{ip}", true, SUPERADMIN_JANELA_BLOQUEIO);
            }
        }

        private void LimparFalhasSuperAdmin(string ip)
        {
            _cache.Remove($"superadmin_fails_{ip}");
            _cache.Remove($"superadmin_lockout_{ip}");
        }

        [HttpPost("registrar")]
        public async Task<IActionResult> Registrar([FromBody] RegistroModel model)
        {
            var user = new Usuario
            {
                UserName = model.Email,
                Email = model.Email,
                Nome = model.Nome
            };
            var result = await _userManager.CreateAsync(user, model.Password);

            if (result.Succeeded)
            {
                return Ok(new { mensagem = "Usuário registrado com sucesso" });
            }

            return BadRequest(result.Errors);
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginModel model)
        {
            // Verificação do Super Admin (credenciais lidas de variáveis de ambiente / configuração)
            var superAdminEmail = _configuration["SuperAdmin:Email"];
            var superAdminPassword = _configuration["SuperAdmin:Password"];
            var ehTentativaDeSuperAdmin = !string.IsNullOrEmpty(superAdminEmail) && ComparacaoSegura(model.Email, superAdminEmail);

            if (ehTentativaDeSuperAdmin)
            {
                var ip = ObterIpCliente();
                if (SuperAdminBloqueado(ip))
                {
                    return Unauthorized(new { mensagem = "Muitas tentativas. Tente novamente mais tarde." });
                }

                if (!string.IsNullOrEmpty(superAdminPassword) && ComparacaoSegura(model.Password, superAdminPassword))
                {
                    LimparFalhasSuperAdmin(ip);
                    var tokenAdmin = GerarJwtSuperAdmin(superAdminEmail!);
                    return Ok(new { token = tokenAdmin, nome = "Super Admin", isSuperAdmin = true });
                }

                RegistrarFalhaSuperAdmin(ip);
                return Unauthorized(new { mensagem = "Usuário ou senha inválidos" });
            }

            // lockoutOnFailure: true bloqueia a conta temporariamente após várias tentativas erradas,
            // impedindo ataques de força bruta/credential stuffing contra o login.
            var result = await _signInManager.PasswordSignInAsync(model.Email, model.Password, false, true);

            if (result.Succeeded)
            {
                var user = await _userManager.FindByEmailAsync(model.Email);
                if (user != null)
                {
                    var token = GerarJwt(user);
                    return Ok(new { token, nome = user.Nome });
                }
            }

            return Unauthorized(new { mensagem = "Usuário ou senha inválidos" });
        }

        // [DELETE] O próprio usuário logado exclui sua conta e todo o seu histórico de churrascos.
        // Exige a senha atual como confirmação, já que é uma ação irreversível (requisito do Google Play
        // para apps com cadastro: precisa existir uma forma do usuário pedir a exclusão da própria conta).
        [HttpDelete("excluir-conta")]
        [Authorize]
        public async Task<IActionResult> ExcluirMinhaConta([FromBody] ExcluirContaModel model)
        {
            try
            {
                var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
                var user = userId == null ? null : await _userManager.FindByIdAsync(userId);

                if (user == null)
                {
                    return NotFound(new { mensagem = "Usuário não encontrado." });
                }

                // CheckPasswordSignInAsync (em vez de UserManager.CheckPasswordAsync) aplica o mesmo
                // Lockout do Identity usado no login — sem isso, alguém com um token roubado poderia
                // tentar adivinhar a senha da vítima indefinidamente, sem nenhum bloqueio.
                var checkSenha = await _signInManager.CheckPasswordSignInAsync(user, model.Password, lockoutOnFailure: true);
                if (!checkSenha.Succeeded)
                {
                    if (checkSenha.IsLockedOut)
                    {
                        return BadRequest(new { mensagem = "Muitas tentativas. Tente novamente mais tarde." });
                    }
                    return BadRequest(new { mensagem = "Senha incorreta." });
                }

                await _resultadoRepository.RemoverResultadosPorUsuarioIdAsync(userId!);

                var result = await _userManager.DeleteAsync(user);
                if (!result.Succeeded)
                {
                    return BadRequest(new { mensagem = "Erro ao excluir a conta.", errors = result.Errors });
                }

                return Ok(new { mensagem = "Conta excluída com sucesso." });
            }
            catch (Exception)
            {
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // Comparação em tempo constante: evita ataques de timing contra as credenciais do Super Admin
        // (uma comparação "==" normal pode revelar, pelo tempo de resposta, quantos caracteres iniciais acertaram).
        private static bool ComparacaoSegura(string a, string b)
        {
            var bytesA = Encoding.UTF8.GetBytes(a);
            var bytesB = Encoding.UTF8.GetBytes(b);
            if (bytesA.Length != bytesB.Length) return false;
            return CryptographicOperations.FixedTimeEquals(bytesA, bytesB);
        }

        private string GerarJwt(Usuario user)
        {
            var jwtKey = _configuration["Jwt:Key"];
            var key = new SymmetricSecurityKey(Encoding.ASCII.GetBytes(jwtKey!));
            var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, user.Id),
                new Claim(JwtRegisteredClaimNames.Email, user.Email!),
                new Claim("nome", user.Nome),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
            };

            // 30 dias: o app é usado como um app nativo (Capacitor) num dispositivo pessoal, não
            // num navegador compartilhado — o usuário espera continuar logado ao reabrir o app,
            // como a maioria dos apps mobile de consumo. "Sair" e "Excluir minha conta" continuam
            // disponíveis a qualquer momento para quem quiser encerrar a sessão antes disso.
            var token = new JwtSecurityToken(
                issuer: _configuration["Jwt:Issuer"],
                audience: _configuration["Jwt:Audience"],
                claims: claims,
                expires: DateTime.UtcNow.AddDays(30),
                signingCredentials: credentials);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        private string GerarJwtSuperAdmin(string email)
        {
            var jwtKey = _configuration["Jwt:Key"];
            var key = new SymmetricSecurityKey(Encoding.ASCII.GetBytes(jwtKey!));
            var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, "superadmin"),
                new Claim(JwtRegisteredClaimNames.Email, email),
                new Claim("nome", "Super Admin"),
                new Claim(ClaimTypes.Role, "SuperAdmin"),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
            };

            var token = new JwtSecurityToken(
                issuer: _configuration["Jwt:Issuer"],
                audience: _configuration["Jwt:Audience"],
                claims: claims,
                expires: DateTime.UtcNow.AddHours(8),
                signingCredentials: credentials);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }

    public class RegistroModel
    {
        public string Nome { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
    }

    public class LoginModel
    {
        public string Email { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
    }

    public class ExcluirContaModel
    {
        public string Password { get; set; } = string.Empty;
    }
}
