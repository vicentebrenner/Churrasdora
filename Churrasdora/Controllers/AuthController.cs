using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.ComponentModel.DataAnnotations;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces;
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
        private readonly IPasswordResetService _passwordResetService;
        private readonly IEmailSender _emailSender;
        private readonly ILogger<AuthController> _logger;
        private readonly IContaExcluidaRepository _contaExcluidaRepository;
        private readonly IFeedbackRepository _feedbackRepository;
        private readonly AuditLogService _auditLogService;

        // Caixa de e-mail que recebe o aviso de cada novo cadastro (uso interno do
        // desenvolvedor, não confundir com o e-mail do próprio usuário que se cadastrou).
        private const string EmailNotificacaoCadastro = "avisos@example.com";

        // Bloqueio de força bruta contra o login do Super Admin: ele não é um Usuario real no
        // banco, então não passa pelo Lockout do Identity que já protege os usuários comuns.
        private const int SUPERADMIN_MAX_TENTATIVAS = 5;
        private static readonly TimeSpan SUPERADMIN_JANELA_BLOQUEIO = TimeSpan.FromMinutes(15);

        // Limita quantos e-mails de redefinição de senha podem ser pedidos pelo mesmo IP,
        // evitando spam de e-mail contra a caixa de entrada de outra pessoa.
        private const int ESQUECI_SENHA_MAX_TENTATIVAS = 3;
        private static readonly TimeSpan ESQUECI_SENHA_JANELA = TimeSpan.FromMinutes(15);

        public AuthController(UserManager<Usuario> userManager, SignInManager<Usuario> signInManager, IConfiguration configuration, IResultadoRepository resultadoRepository, IMemoryCache cache, IPasswordResetService passwordResetService, IEmailSender emailSender, ILogger<AuthController> logger, IContaExcluidaRepository contaExcluidaRepository, IFeedbackRepository feedbackRepository, AuditLogService auditLogService)
        {
            _userManager = userManager;
            _signInManager = signInManager;
            _configuration = configuration;
            _resultadoRepository = resultadoRepository;
            _cache = cache;
            _passwordResetService = passwordResetService;
            _emailSender = emailSender;
            _logger = logger;
            _contaExcluidaRepository = contaExcluidaRepository;
            _feedbackRepository = feedbackRepository;
            _auditLogService = auditLogService;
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

        private bool EsqueciSenhaBloqueado(string ip) => _cache.TryGetValue($"esqueci_senha_lockout_{ip}", out _);

        private void RegistrarTentativaEsqueciSenha(string ip)
        {
            var chaveTentativas = $"esqueci_senha_tentativas_{ip}";
            var tentativas = _cache.GetOrCreate(chaveTentativas, entry =>
            {
                entry.AbsoluteExpirationRelativeToNow = ESQUECI_SENHA_JANELA;
                return 0;
            });
            tentativas++;
            _cache.Set(chaveTentativas, tentativas, ESQUECI_SENHA_JANELA);

            if (tentativas >= ESQUECI_SENHA_MAX_TENTATIVAS)
            {
                _cache.Set($"esqueci_senha_lockout_{ip}", true, ESQUECI_SENHA_JANELA);
            }
        }

        [HttpPost("registrar")]
        [EnableRateLimiting("registro")]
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
                NotificarNovoCadastro(user);
                return Ok(new { mensagem = "Usuário registrado com sucesso" });
            }

            return BadRequest(result.Errors);
        }

        // Dispara em segundo plano (fire-and-forget) — nunca deve atrasar nem falhar o
        // cadastro do usuário por causa de um problema no envio do e-mail de aviso.
        private void NotificarNovoCadastro(Usuario user)
        {
            _ = Task.Run(async () =>
            {
                try
                {
                    var corpoHtml = $@"
                        <div style=""font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #1F1B1A;"">
                            <h2 style=""color: #FF4E00; margin-bottom: 4px;"">🔥 Churrasdora</h2>
                            <p>Novo usuário cadastrado em {DateTime.UtcNow:dd/MM/yyyy HH:mm} UTC:</p>
                            <p><strong>Nome:</strong> {WebUtility.HtmlEncode(user.Nome)}<br>
                            <strong>E-mail:</strong> {WebUtility.HtmlEncode(user.Email)}</p>
                        </div>";

                    _logger.LogInformation("Enviando e-mail de notificação de novo cadastro para {Destino} (usuário {UserId})", EmailNotificacaoCadastro, user.Id);
                    await _emailSender.EnviarAsync(EmailNotificacaoCadastro, "Churrasdora — Novo cadastro", corpoHtml);
                    _logger.LogInformation("E-mail de notificação de novo cadastro enviado com sucesso (usuário {UserId})", user.Id);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Erro ao enviar e-mail de notificação de novo cadastro para o usuário {UserId}", user.Id);
                }
            });
        }

        [HttpPost("login")]
        [EnableRateLimiting("login")]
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

                    // O jti é gerado aqui (em vez de dentro de GerarJwtSuperAdmin) pra poder ser
                    // reaproveitado como "id da sessão" no log de auditoria — o painel de Logs
                    // compara esse valor com o jti do token de quem está olhando pra marcar (você).
                    var jti = Guid.NewGuid().ToString();
                    var tokenAdmin = GerarJwtSuperAdmin(superAdminEmail!, jti);

                    await _auditLogService.RegistrarAsync(
                        HttpContext,
                        "Login",
                        "Login no painel administrativo",
                        atorNomeOverride: "Super Admin",
                        atorEmailOverride: superAdminEmail,
                        sessionIdOverride: jti);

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
        [EnableRateLimiting("login")]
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

                // Guarda nome/e-mail ANTES de excluir — depois do DeleteAsync o registro do
                // usuário desaparece do banco e não haveria mais como saber quem/quando saiu
                // (útil pro Super Admin acompanhar churn no painel).
                var nomeExcluido = user.Nome;
                var emailExcluido = user.Email ?? string.Empty;

                var result = await _userManager.DeleteAsync(user);
                if (!result.Succeeded)
                {
                    return BadRequest(new { mensagem = "Erro ao excluir a conta.", errors = result.Errors });
                }

                await _contaExcluidaRepository.Registrar(nomeExcluido, emailExcluido);

                // LGPD: nome/e-mail não podem sobreviver à exclusão da conta em nenhum outro
                // registro além do log de auditoria acima. O feedback enviado por esse usuário
                // é mantido (nota/mensagem ajudam a melhorar o produto), mas sem identificá-lo.
                await _feedbackRepository.AnonimizarPorUsuarioId(userId!);

                return Ok(new { mensagem = "Conta excluída com sucesso." });
            }
            catch (Exception)
            {
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // [POST] Pede o e-mail de redefinição de senha. SEMPRE responde com a mesma mensagem
        // genérica, exista ou não o e-mail — evita que alguém descubra quais e-mails têm conta
        // testando esse endpoint (enumeração de usuários).
        [HttpPost("esqueci-senha")]
        public async Task<IActionResult> EsqueciSenha([FromBody] EsqueciSenhaModel model)
        {
            var mensagemGenerica = new { mensagem = "Se esse e-mail estiver cadastrado, enviamos um link de redefinição de senha." };

            var ip = ObterIpCliente();
            if (EsqueciSenhaBloqueado(ip))
            {
                Console.Error.WriteLine($"[EsqueciSenha] Bloqueado por limite de tentativas (IP {ip}). E-mail informado: {model.Email}");
                return Ok(mensagemGenerica);
            }
            RegistrarTentativaEsqueciSenha(ip);

            var user = await _userManager.FindByEmailAsync(model.Email);
            if (user == null)
            {
                Console.Error.WriteLine($"[EsqueciSenha] E-mail não cadastrado: {model.Email}");
                return Ok(mensagemGenerica);
            }

            try
            {
                await _passwordResetService.EnviarLinkRedefinicaoAsync(user);
            }
            catch (Exception ex)
            {
                // Não expõe o erro real ao cliente (revelaria se o e-mail existe ou se o envio falhou);
                // fica só no log do servidor pro Super Admin investigar (ex: SMTP não configurado).
                // O SmtpClient sempre lança uma exceção externa genérica ("Failure sending mail") —
                // o motivo de verdade (autenticação, TLS, etc.) fica no InnerException.
                Console.Error.WriteLine($"[EsqueciSenha] Falha ao enviar e-mail para {user.Email}: {ex}");
            }

            return Ok(mensagemGenerica);
        }

        // [POST] Confirma a redefinição: valida o token gerado acima e define a nova senha.
        [HttpPost("redefinir-senha")]
        [EnableRateLimiting("login")]
        public async Task<IActionResult> RedefinirSenha([FromBody] RedefinirSenhaModel model)
        {
            var user = await _userManager.FindByEmailAsync(model.Email);
            if (user == null)
            {
                return BadRequest(new { mensagem = "Link inválido ou expirado. Solicite um novo." });
            }

            var result = await _userManager.ResetPasswordAsync(user, model.Token, model.NovaSenha);
            if (!result.Succeeded)
            {
                // Diferencia token inválido/expirado (mensagem genérica) de senha que não atende
                // à política (mostra o motivo real, ex: "precisa de pelo menos um dígito").
                var tokenInvalido = result.Errors.Any(e => e.Code == "InvalidToken");
                var mensagem = tokenInvalido
                    ? "Link inválido ou expirado. Solicite um novo."
                    : (result.Errors.FirstOrDefault()?.Description ?? "Não foi possível redefinir a senha.");
                return BadRequest(new { mensagem, errors = result.Errors });
            }

            return Ok(new { mensagem = "Senha redefinida com sucesso." });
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

        private string GerarJwtSuperAdmin(string email, string jti)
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
                new Claim(JwtRegisteredClaimNames.Jti, jti)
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
        [Required(ErrorMessage = "Informe o nome.")]
        public string Nome { get; set; } = string.Empty;

        [Required(ErrorMessage = "Informe o e-mail.")]
        [EmailAddress(ErrorMessage = "E-mail em formato inválido.")]
        public string Email { get; set; } = string.Empty;

        [Required(ErrorMessage = "Informe a senha.")]
        public string Password { get; set; } = string.Empty;
    }

    public class LoginModel
    {
        [Required(ErrorMessage = "Informe o e-mail.")]
        [EmailAddress(ErrorMessage = "E-mail em formato inválido.")]
        public string Email { get; set; } = string.Empty;

        [Required(ErrorMessage = "Informe a senha.")]
        public string Password { get; set; } = string.Empty;
    }

    public class ExcluirContaModel
    {
        [Required(ErrorMessage = "Informe a senha.")]
        public string Password { get; set; } = string.Empty;
    }

    public class EsqueciSenhaModel
    {
        [Required(ErrorMessage = "Informe o e-mail.")]
        [EmailAddress(ErrorMessage = "E-mail em formato inválido.")]
        public string Email { get; set; } = string.Empty;
    }

    public class RedefinirSenhaModel
    {
        [Required(ErrorMessage = "Informe o e-mail.")]
        [EmailAddress(ErrorMessage = "E-mail em formato inválido.")]
        public string Email { get; set; } = string.Empty;

        [Required(ErrorMessage = "Token ausente.")]
        public string Token { get; set; } = string.Empty;

        [Required(ErrorMessage = "Informe a nova senha.")]
        public string NovaSenha { get; set; } = string.Empty;
    }
}
