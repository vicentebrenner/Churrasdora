using Google.Apis.Auth;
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

                    // Gerado aqui (não dentro de GerarJwtSuperAdmin) pra ser reaproveitado como
                    // "id da sessão" no log de auditoria, usado pelo painel de Logs pra marcar "você".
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

            // lockoutOnFailure: true — bloqueia a conta temporariamente contra força bruta/credential stuffing.
            var result = await _signInManager.PasswordSignInAsync(model.Email, model.Password, false, true);

            if (result.Succeeded)
            {
                var user = await _userManager.FindByEmailAsync(model.Email);
                if (user != null)
                {
                    var token = GerarJwt(user);
                    var temSenhaLogin = await _userManager.HasPasswordAsync(user);
                    return Ok(new { token, nome = user.Nome, temSenha = temSenhaLogin });
                }
            }

            return Unauthorized(new { mensagem = "Usuário ou senha inválidos" });
        }

        // Login/cadastro via Google (card #11). O front usa o Google Identity Services (GIS) --
        // o próprio Google autentica a pessoa no navegador e devolve um ID token JÁ ASSINADO por
        // ele; aqui só validamos a assinatura + o "audience" (Client ID) e seguimos o mesmo fluxo
        // de sempre (achar/criar Usuario, emitir NOSSO JWT). Sem redirect/callback -- mais simples
        // de encaixar num app SPA que já fala com a API só via fetch()/JSON.
        [HttpPost("google")]
        [EnableRateLimiting("login")]
        public async Task<IActionResult> LoginGoogle([FromBody] GoogleLoginModel model)
        {
            var clientId = _configuration["Google:ClientId"];
            if (string.IsNullOrEmpty(clientId))
            {
                _logger.LogError("[LoginGoogle] Google:ClientId não configurado no servidor.");
                return StatusCode(500, new { mensagem = "Login com Google não está configurado no momento." });
            }

            GoogleJsonWebSignature.Payload payload;
            try
            {
                payload = await GoogleJsonWebSignature.ValidateAsync(model.Credential, new GoogleJsonWebSignature.ValidationSettings
                {
                    Audience = new[] { clientId }
                });
            }
            catch (InvalidJwtException)
            {
                return Unauthorized(new { mensagem = "Token do Google inválido ou expirado. Tente novamente." });
            }

            // E-mail não verificado pelo próprio Google (raro, mas existe pra contas recém-criadas)
            // -- não confia pra login/cadastro automático.
            if (!payload.EmailVerified)
            {
                return Unauthorized(new { mensagem = "Seu e-mail do Google ainda não foi verificado." });
            }

            var user = await _userManager.FindByEmailAsync(payload.Email);

            if (user == null)
            {
                // Sem senha de propósito -- o Identity aceita usuário sem PasswordHash. O login
                // dessa conta sempre passa por aqui (Google já provou o e-mail), nunca por
                // email/senha, a não ser que a pessoa defina uma senha depois (fora de escopo
                // por enquanto -- ver nota em ExcluirMinhaConta sobre conta sem senha).
                user = new Usuario
                {
                    UserName = payload.Email,
                    Email = payload.Email,
                    EmailConfirmed = true,
                    Nome = string.IsNullOrWhiteSpace(payload.Name) ? payload.Email : payload.Name
                };
                var result = await _userManager.CreateAsync(user);
                if (!result.Succeeded)
                {
                    return BadRequest(result.Errors);
                }
                NotificarNovoCadastro(user);
            }
            // E-mail já cadastrado (com senha, de um registro normal anterior): entra direto
            // nessa conta -- o Google já verificou que a pessoa é dona desse e-mail, então não
            // precisa pedir a senha antiga de novo. Mesmo comportamento de "vincular conta por
            // e-mail verificado" que a maioria dos apps com login social usa.

            var token = GerarJwt(user);
            var temSenha = await _userManager.HasPasswordAsync(user);
            // "email" precisa vir na resposta (diferente do login por senha, onde o front já
            // sabe o e-mail porque a pessoa digitou ele no campo) -- sem isso, achado ao vivo:
            // handleGoogleCredentialResponse guardava string vazia em churras_email, e o menu
            // lateral ficava mostrando o e-mail de uma sessão anterior (cache antigo no
            // localStorage) em vez do e-mail da conta Google que acabou de logar.
            return Ok(new { token, nome = user.Nome, temSenha, email = user.Email });
        }

        // Exige a senha atual como confirmação (ação irreversível). Requisito do Google Play para
        // apps com cadastro: precisa existir uma forma do usuário pedir a exclusão da própria conta.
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

                // Conta sem senha (cadastrada via Google, card #11) não tem o que conferir aqui --
                // o [Authorize] acima já exige um JWT válido, o que já prova quem é a pessoa.
                // Conta com senha continua exigindo ela de novo, mesmo com token válido: protege
                // contra um token roubado sendo usado pra excluir a conta sem saber a senha.
                if (await _userManager.HasPasswordAsync(user))
                {
                    if (string.IsNullOrEmpty(model.Password))
                    {
                        return BadRequest(new { mensagem = "Informe sua senha para confirmar." });
                    }

                    // CheckPasswordSignInAsync (não CheckPasswordAsync) aplica o mesmo Lockout do Identity
                    // usado no login — sem isso, um token roubado permitiria adivinhar a senha sem bloqueio.
                    var checkSenha = await _signInManager.CheckPasswordSignInAsync(user, model.Password, lockoutOnFailure: true);
                    if (!checkSenha.Succeeded)
                    {
                        if (checkSenha.IsLockedOut)
                        {
                            return BadRequest(new { mensagem = "Muitas tentativas. Tente novamente mais tarde." });
                        }
                        return BadRequest(new { mensagem = "Senha incorreta." });
                    }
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

        // SEMPRE responde com a mesma mensagem genérica, exista ou não o e-mail — evita
        // enumeração de usuários (descobrir quais e-mails têm conta testando o endpoint).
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
                // Não expõe o erro real ao cliente (revelaria se o e-mail existe); fica só no log
                // do servidor. Nota: o SmtpClient sempre lança uma exceção externa genérica
                // ("Failure sending mail") — o motivo de verdade fica no InnerException.
                Console.Error.WriteLine($"[EsqueciSenha] Falha ao enviar e-mail para {user.Email}: {ex}");
            }

            return Ok(mensagemGenerica);
        }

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

            // 30 dias: o app roda como app nativo (Capacitor) num dispositivo pessoal, não num
            // navegador compartilhado — o usuário espera continuar logado ao reabrir, como a
            // maioria dos apps mobile de consumo.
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
        // Sem [Required] de propósito -- contas cadastradas via Google (card #11) não têm senha,
        // então o front manda vazio pra elas. A validação de "precisa de senha" acontece dentro
        // do endpoint, condicionada a UserManager.HasPasswordAsync.
        public string Password { get; set; } = string.Empty;
    }

    public class GoogleLoginModel
    {
        [Required(ErrorMessage = "Token do Google ausente.")]
        public string Credential { get; set; } = string.Empty;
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
