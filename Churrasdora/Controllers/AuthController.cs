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
        private readonly IMemoryCache _cache;
        private readonly IPasswordResetService _passwordResetService;
        private readonly IEmailSender _emailSender;
        private readonly ILogger<AuthController> _logger;
        private readonly AuditLogService _auditLogService;
        private readonly VerificadorTurnstile _turnstile;

        private const int SUPERADMIN_MAX_TENTATIVAS = 5;
        private const int SUPERADMIN_MAX_CODIGOS_ERRADOS = 10;
        private static readonly TimeSpan SUPERADMIN_JANELA_BLOQUEIO = TimeSpan.FromMinutes(15);

        private readonly ControleEnviosEmail _controleEnvios;
        private readonly ExclusaoContaService _exclusaoConta;


        public AuthController(UserManager<Usuario> userManager, SignInManager<Usuario> signInManager, IConfiguration configuration, IMemoryCache cache, IPasswordResetService passwordResetService, IEmailSender emailSender, ILogger<AuthController> logger, AuditLogService auditLogService, VerificadorTurnstile turnstile, ControleEnviosEmail controleEnvios, ExclusaoContaService exclusaoConta)
        {
            _userManager = userManager;
            _signInManager = signInManager;
            _configuration = configuration;
            _cache = cache;
            _passwordResetService = passwordResetService;
            _emailSender = emailSender;
            _logger = logger;
            _auditLogService = auditLogService;
            _turnstile = turnstile;
            _controleEnvios = controleEnvios;
            _exclusaoConta = exclusaoConta;
        }

        private string ObterIpCliente()
        {
            return HttpContext.Connection.RemoteIpAddress?.ToString() ?? "desconhecido";
        }

        private string ObterRedeCliente() => IpDoCliente.Rede(HttpContext.Connection.RemoteIpAddress);

        private bool SuperAdminBloqueado(string ip) => _cache.TryGetValue($"superadmin_lockout_{ip}", out _);

        private async Task RegistrarFalhaSuperAdmin(string ip)
        {
            _logger.LogWarning("Falha de login do Super Admin. IP {Ip}; momento {Momento}", ip, DateTimeOffset.UtcNow);
            try { await _auditLogService.RegistrarAsync(HttpContext, "Login", "Falha de login no painel administrativo", atorNomeOverride: "Super Admin"); }
            catch (Exception ex) { _logger.LogError(ex, "Falha ao registrar auditoria de login do Super Admin"); }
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

        private const string CookieAparelho = "churras_aparelho";
        private const string ChaveCodigosErrados = "superadmin_totp_erros";
        private static readonly TimeSpan TOTP_JANELA = TimeSpan.FromMinutes(15);

        private bool CodigosDoSuperAdminEsgotados() => _cache.TryGetValue(ChaveCodigosErrados, out int erros) && erros >= SUPERADMIN_MAX_CODIGOS_ERRADOS;

        private void RegistrarCodigoErradoSuperAdmin()
        {
            var erros = _cache.TryGetValue(ChaveCodigosErrados, out int atual) ? atual : 0;
            _cache.Set(ChaveCodigosErrados, erros + 1, TOTP_JANELA);
        }

        // Retorna null quando o código confere, o aparelho está lembrado ou o 2FA não está ligado; senão, a resposta de erro do login.
        private async Task<IActionResult?> ExigirSegundoFator(string ip, string? codigo)
        {
            var segredo = _configuration["SuperAdmin:TotpSecret"];
            if (string.IsNullOrWhiteSpace(segredo)) return null;

            var chaveJwt = _configuration["Jwt:Key"]!;
            var senha = _configuration["SuperAdmin:Password"]!;
            if (ProtecaoContaRegras.AparelhoLembrado(Request.Cookies[CookieAparelho], chaveJwt, senha, segredo, DateTimeOffset.UtcNow.ToUnixTimeSeconds())) return null;

            if (CodigosDoSuperAdminEsgotados())
            {
                return Unauthorized(new { mensagem = "Muitas tentativas. Tente novamente mais tarde." });
            }

            if (string.IsNullOrWhiteSpace(codigo))
            {
                return Unauthorized(new { mensagem = $"Informe o código do aplicativo autenticador. Este aparelho fica lembrado por {ProtecaoContaRegras.DiasAparelhoLembrado} dias.", requer2fa = true });
            }

            if (!Totp.Validar(segredo, codigo, DateTime.UtcNow, out var passo) || _cache.TryGetValue($"superadmin_totp_passo_{passo}", out _))
            {
                await RegistrarFalhaSuperAdmin(ip);
                RegistrarCodigoErradoSuperAdmin();
                return Unauthorized(new { mensagem = "Código inválido.", requer2fa = true });
            }

            _cache.Set($"superadmin_totp_passo_{passo}", true, TimeSpan.FromMinutes(2));
            _cache.Remove(ChaveCodigosErrados);

            var expiraEm = DateTimeOffset.UtcNow.AddDays(ProtecaoContaRegras.DiasAparelhoLembrado);
            Response.Cookies.Append(CookieAparelho, ProtecaoContaRegras.LembrarAparelho(chaveJwt, senha, segredo, expiraEm.ToUnixTimeSeconds()),
                new CookieOptions { HttpOnly = true, Secure = true, SameSite = SameSiteMode.Strict, Path = "/api/auth/login", Expires = expiraEm });
            return null;
        }

        private void LimparFalhasSuperAdmin(string ip)
        {
            _cache.Remove($"superadmin_fails_{ip}");
            _cache.Remove($"superadmin_lockout_{ip}");
        }

        [HttpGet("seguranca")]
        public IActionResult Seguranca() => Ok(new { turnstileSiteKey = _turnstile.ChaveDoSite });

        [HttpPost("registrar")]
        [EnableRateLimiting("registro")]
        [RequestSizeLimit(8192)]
        public async Task<IActionResult> Registrar([FromBody] RegistroModel model)
        {
            if (!await _turnstile.ValidarAsync(model.TokenTurnstile, ObterIpCliente()))
            {
                return BadRequest(new { mensagem = "Não conseguimos confirmar que você não é um robô. Recarregue a página e tente de novo." });
            }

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

        private void NotificarNovoCadastro(Usuario user)
        {
            // example.com é o domínio reservado para testes (RFC 2606): contas de teste não gastam o limite grátis de e-mails do Resend.
            if (user.Email != null && user.Email.EndsWith("@example.com", StringComparison.OrdinalIgnoreCase)) return;

            var destino = _configuration["App:EmailAvisos"];
            if (string.IsNullOrWhiteSpace(destino)) destino = _configuration["SuperAdmin:Email"]!;

            _ = Task.Run(async () =>
            {
                try
                {
                    var corpoHtml = $@"
                        <div style=""font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #1F1B1A;"">
                            {EmailSender.Cabecalho}
                            <p>Novo usuário cadastrado em {DateTime.UtcNow:dd/MM/yyyy HH:mm} UTC:</p>
                            <p><strong>Nome:</strong> {WebUtility.HtmlEncode(user.Nome)}<br>
                            <strong>E-mail:</strong> {WebUtility.HtmlEncode(user.Email)}</p>
                        </div>";

                    _logger.LogInformation("Enviando e-mail de notificação de novo cadastro para {Destino} (usuário {UserId})", destino, user.Id);
                    await _emailSender.EnviarAsync(destino, "Churrasdora — Novo cadastro", corpoHtml);
                    _logger.LogInformation("E-mail de notificação de novo cadastro enviado com sucesso (usuário {UserId})", user.Id);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Erro ao enviar e-mail de notificação de novo cadastro para o usuário {UserId}", user.Id);
                }
            });
        }

        [HttpPost("login")]
        [RequestSizeLimit(8192)]
        [EnableRateLimiting("login")]
        public async Task<IActionResult> Login([FromBody] LoginModel model)
        {
            var superAdminEmail = _configuration["SuperAdmin:Email"];
            var superAdminPassword = _configuration["SuperAdmin:Password"];
            var ehTentativaDeSuperAdmin = !string.IsNullOrEmpty(superAdminEmail) && ComparacaoSegura(model.Email, superAdminEmail);

            if (ehTentativaDeSuperAdmin)
            {
                var ip = ObterRedeCliente();
                if (SuperAdminBloqueado(ip))
                {
                    return Unauthorized(new { mensagem = "Muitas tentativas. Tente novamente mais tarde." });
                }

                if (!string.IsNullOrEmpty(superAdminPassword) && ComparacaoSegura(model.Password, superAdminPassword))
                {
                    var segundoFatorNegado = await ExigirSegundoFator(ip, model.Codigo2fa);
                    if (segundoFatorNegado != null) return segundoFatorNegado;

                    LimparFalhasSuperAdmin(ip);

                    // Mesmo jti usado no token abaixo e no log de auditoria — não gerar dentro de GerarJwtSuperAdmin.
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

                await RegistrarFalhaSuperAdmin(ip);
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

            await IgualarTempoDoLogin(model, result);

            return Unauthorized(new { mensagem = "Usuário ou senha inválidos" });
        }

        private static string? _hashDeComparacao;

        // Sem senha para conferir (conta inexistente, bloqueada ou só do Google) a resposta sairia bem mais rápido e
        // revelaria quais e-mails têm conta: gasta o mesmo tempo de uma conferência de verdade.
        private async Task IgualarTempoDoLogin(LoginModel model, Microsoft.AspNetCore.Identity.SignInResult resultado)
        {
            var conta = await _userManager.FindByNameAsync(model.Email);
            if (conta?.PasswordHash != null && !resultado.IsLockedOut) return;
            _hashDeComparacao ??= _userManager.PasswordHasher.HashPassword(new Usuario(), Guid.NewGuid().ToString());
            _userManager.PasswordHasher.VerifyHashedPassword(new Usuario(), _hashDeComparacao, model.Password);
        }

        [HttpPost("google")]
        [RequestSizeLimit(8192)]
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

            // Não permite login/cadastro automático se o e-mail não foi verificado pelo Google.
            if (!payload.EmailVerified)
            {
                return Unauthorized(new { mensagem = "Seu e-mail do Google ainda não foi verificado." });
            }

            var user = await _userManager.FindByEmailAsync(payload.Email);
            var contaNova = user == null;

            if (user == null)
            {
                // Sem senha de propósito — login dessa conta sempre passa pelo Google.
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
            else
            {
                var confirmacao = await ConfirmarContaGoogleAsync(user);
                if (!confirmacao.Succeeded)
                {
                    _logger.LogError("Não foi possível confirmar a conta após a validação do Google.");
                    return StatusCode(500, new { mensagem = "Não foi possível concluir o login com Google. Tente novamente." });
                }
            }

            var token = GerarJwt(user);
            var temSenha = await _userManager.HasPasswordAsync(user);
            var foto = payload.Picture != null && payload.Picture.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ? payload.Picture : null;
            return Ok(new { token, nome = user.Nome, temSenha, email = user.Email, foto, contaNova });
        }

        internal async Task<IdentityResult> ConfirmarContaGoogleAsync(Usuario usuario)
        {
            if (usuario.EmailConfirmed || !await _userManager.HasPasswordAsync(usuario))
                return IdentityResult.Success;

            var remocao = await _userManager.RemovePasswordAsync(usuario);
            if (!remocao.Succeeded) return remocao;

            try
            {
                usuario.EmailConfirmed = true;
                return await _userManager.UpdateSecurityStampAsync(usuario);
            }
            finally
            {
                _cache.Remove($"sstamp_{usuario.Id}");
            }
        }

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

                // Conta com senha exige ela de novo mesmo com token válido — protege contra token roubado.
                if (await _userManager.HasPasswordAsync(user))
                {
                    if (string.IsNullOrEmpty(model.Password))
                    {
                        return BadRequest(new { mensagem = "Informe sua senha para confirmar." });
                    }

                    // CheckPasswordSignInAsync (não CheckPasswordAsync) mantém o Lockout do Identity contra tentativas repetidas.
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

                if (!await _userManager.HasPasswordAsync(user))
                {
                    var loginNegado = ExigirLoginRecente();
                    if (loginNegado != null) return loginNegado;
                }

                var result = await _exclusaoConta.ExcluirContaCompleta(user);
                if (!result.Succeeded) return BadRequest(new { mensagem = "Erro ao excluir a conta.", errors = result.Errors });

                return Ok(new { mensagem = "Conta excluída com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir a própria conta");
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpGet("chave-pix")]
        [Authorize]
        public async Task<IActionResult> ObterChavePix()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var user = userId == null ? null : await _userManager.FindByIdAsync(userId);
            if (user == null)
            {
                return NotFound(new { mensagem = "Usuário não encontrado." });
            }

            ChavePixValidacao.Normalizar(user.ChavePixPadrao, out var chave, out var tipo);
            return Ok(new { chave, tipo });
        }

        [HttpPut("chave-pix")]
        [Authorize]
        [EnableRateLimiting("login")]
        public async Task<IActionResult> AlterarChavePix([FromBody] DadosChavePix model)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var user = userId == null ? null : await _userManager.FindByIdAsync(userId);
            if (user == null)
            {
                return NotFound(new { mensagem = "Usuário não encontrado." });
            }

            var erro = ChavePixValidacao.Normalizar(model.Chave, out var chave, out var tipo);
            if (erro != null)
            {
                return BadRequest(new { mensagem = erro });
            }

            user.ChavePixPadrao = chave;
            var result = await _userManager.UpdateAsync(user);
            if (!result.Succeeded)
            {
                return BadRequest(new { mensagem = "Não foi possível salvar a chave Pix." });
            }

            return Ok(new { chave, tipo });
        }

        [HttpPut("nome")]
        [Authorize]
        [EnableRateLimiting("login")]
        public async Task<IActionResult> AlterarNome([FromBody] AlterarMeuNomeModel model)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var user = userId == null ? null : await _userManager.FindByIdAsync(userId);
            if (user == null)
            {
                return NotFound(new { mensagem = "Usuário não encontrado." });
            }

            var nome = (model.Nome ?? string.Empty).Trim();
            if (nome.Length < 2 || nome.Length > 60 || nome.Any(char.IsControl))
            {
                return BadRequest(new { mensagem = "Informe um nome com 2 a 60 caracteres." });
            }

            if (nome != user.Nome)
            {
                var nomeAntigo = user.Nome;
                user.Nome = nome;
                var result = await _userManager.UpdateAsync(user);
                if (!result.Succeeded)
                {
                    return BadRequest(new { mensagem = "Não foi possível alterar o nome." });
                }

                await RegistrarAuditoriaContaAsync($"Alterou o próprio nome de \"{nomeAntigo}\" para \"{nome}\"");
            }

            // O nome vai dentro do JWT (claim "nome"), então devolve um token novo pra ele não ficar desatualizado.
            return Ok(new { nome = user.Nome, token = GerarJwt(user, ObterEmitidoEm() ?? 0) });
        }

        [HttpPost("alterar-senha")]
        [Authorize]
        [EnableRateLimiting("login")]
        public async Task<IActionResult> AlterarSenha([FromBody] AlterarMinhaSenhaModel model)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var user = userId == null ? null : await _userManager.FindByIdAsync(userId);
            if (user == null)
            {
                return NotFound(new { mensagem = "Usuário não encontrado." });
            }

            if (!await _userManager.HasPasswordAsync(user))
            {
                return BadRequest(new { mensagem = "Sua conta não tem senha. Use o link por e-mail para definir uma." });
            }

            if (string.IsNullOrEmpty(model.SenhaAtual) || string.IsNullOrEmpty(model.NovaSenha))
            {
                return BadRequest(new { mensagem = "Informe a senha atual e a nova senha." });
            }

            // CheckPasswordSignInAsync (não ChangePasswordAsync direto) mantém o Lockout do Identity contra tentativas repetidas.
            var checkSenha = await _signInManager.CheckPasswordSignInAsync(user, model.SenhaAtual, lockoutOnFailure: true);
            if (!checkSenha.Succeeded)
            {
                if (checkSenha.IsLockedOut)
                {
                    return BadRequest(new { mensagem = "Muitas tentativas. Tente novamente mais tarde." });
                }
                return BadRequest(new { mensagem = "Senha atual incorreta." });
            }

            if (model.SenhaAtual == model.NovaSenha)
            {
                return BadRequest(new { mensagem = "A nova senha precisa ser diferente da atual." });
            }

            var result = await _userManager.ChangePasswordAsync(user, model.SenhaAtual, model.NovaSenha);
            if (!result.Succeeded)
            {
                var mensagem = string.Join(" ", result.Errors.Select(e => e.Description));
                return BadRequest(new { mensagem = string.IsNullOrWhiteSpace(mensagem) ? "Não foi possível alterar a senha." : mensagem });
            }

            await RegistrarAuditoriaContaAsync("Alterou a própria senha");

            // O stamp mudou: derruba os outros tokens já (sem esperar o cache expirar) e devolve um novo pra este aparelho.
            _cache.Remove($"sstamp_{user.Id}");
            return Ok(new { mensagem = "Senha alterada com sucesso.", token = GerarJwt(user) });
        }

        private IActionResult? ExigirLoginRecente() =>
            ProtecaoContaRegras.LoginRecente(ObterEmitidoEm(), DateTimeOffset.UtcNow.ToUnixTimeSeconds()) ? null
                : BadRequest(new { mensagem = "Por segurança, saia e entre de novo com o Google e tente em seguida (vale por 10 minutos).", loginRecenteNecessario = true });

        private long? ObterEmitidoEm() => long.TryParse(User.FindFirstValue("emitido"), out var valor) ? valor : null;

        // Conta que só entra com Google não tem senha pra provar quem é: exige login recente (token emitido há
        // pouco) pra que um token roubado e antigo não consiga criar uma senha e se perpetuar na conta.
        [HttpPost("definir-senha")]
        [Authorize]
        [EnableRateLimiting("login")]
        public async Task<IActionResult> DefinirSenha([FromBody] DefinirSenhaModel model)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var user = userId == null ? null : await _userManager.FindByIdAsync(userId);
            if (user == null)
            {
                return NotFound(new { mensagem = "Usuário não encontrado." });
            }

            if (await _userManager.HasPasswordAsync(user))
            {
                return BadRequest(new { mensagem = "Sua conta já tem senha. Use a opção Alterar senha." });
            }

            var loginNegado = ExigirLoginRecente();
            if (loginNegado != null) return loginNegado;
            var emitidoEm = ObterEmitidoEm();

            if (string.IsNullOrEmpty(model.NovaSenha))
            {
                return BadRequest(new { mensagem = "Digite a nova senha." });
            }

            var result = await _userManager.AddPasswordAsync(user, model.NovaSenha);
            if (!result.Succeeded)
            {
                var mensagem = string.Join(" ", result.Errors.Select(e => e.Description));
                return BadRequest(new { mensagem = string.IsNullOrWhiteSpace(mensagem) ? "Não foi possível definir a senha." : mensagem });
            }

            await RegistrarAuditoriaContaAsync("Definiu uma senha para a própria conta (login com Google)");

            _cache.Remove($"sstamp_{user.Id}");
            return Ok(new { mensagem = "Senha definida com sucesso.", token = GerarJwt(user, emitidoEm) });
        }

        private async Task RegistrarAuditoriaContaAsync(string acao)
        {
            try
            {
                await _auditLogService.RegistrarAsync(HttpContext, "Usuarios", acao);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Falha ao registrar o log de auditoria de uma alteração da própria conta");
            }
        }

        // Sempre a mesma mensagem, exista ou não o e-mail — evita enumeração de usuários.
        [HttpPost("esqueci-senha")]
        [RequestSizeLimit(8192)]
        public async Task<IActionResult> EsqueciSenha([FromBody] EsqueciSenhaModel model)
        {
            var mensagemGenerica = new { mensagem = "Se esse e-mail estiver cadastrado, enviamos um link de redefinição de senha." };

            var ip = ObterRedeCliente();
            if (!_controleEnvios.TentarReservar($"esqueci_senha_ip_{ip}", TimeSpan.FromMinutes(10), 30)) return Ok(mensagemGenerica);
            var user = await _userManager.FindByEmailAsync(model.Email);
            if (user == null || !_controleEnvios.TentarReservar($"esqueci_senha_conta_{user.Id}", TimeSpan.FromMinutes(10)))
                return Ok(mensagemGenerica);

            try
            {
                await _passwordResetService.EnviarLinkRedefinicaoEmSegundoPlanoAsync(user);
            }
            catch (Exception ex)
            {
                // Não expõe o erro ao cliente (revelaria se o e-mail existe).
                Console.Error.WriteLine($"[EsqueciSenha] Falha ao enviar e-mail para {user.Email}: {ex}");
            }

            return Ok(mensagemGenerica);
        }

        [HttpPost("redefinir-senha")]
        [RequestSizeLimit(8192)]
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
                var tokenInvalido = result.Errors.Any(e => e.Code == "InvalidToken");
                var mensagem = tokenInvalido
                    ? "Link inválido ou expirado. Solicite um novo."
                    : (result.Errors.FirstOrDefault()?.Description ?? "Não foi possível redefinir a senha.");
                return BadRequest(new { mensagem });
            }

            _cache.Remove($"sstamp_{user.Id}");
            return Ok(new { mensagem = "Senha redefinida com sucesso." });
        }

        // Comparação em tempo constante — evita ataque de timing contra as credenciais do Super Admin.
        private static bool ComparacaoSegura(string a, string b)
        {
            var bytesA = Encoding.UTF8.GetBytes(a);
            var bytesB = Encoding.UTF8.GetBytes(b);
            if (bytesA.Length != bytesB.Length) return false;
            return CryptographicOperations.FixedTimeEquals(bytesA, bytesB);
        }

        // emitidoEm: quando o login aconteceu de verdade. Null = agora (login novo); ao renovar o token
        // sem login (ex: trocar o nome) passe o valor original, senao um token roubado ganharia "login recente".
        private string GerarJwt(Usuario user, long? emitidoEm = null)
        {
            var jwtKey = _configuration["Jwt:Key"];
            var key = new SymmetricSecurityKey(Encoding.ASCII.GetBytes(jwtKey!));
            var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                new Claim(JwtRegisteredClaimNames.Sub, user.Id),
                new Claim(JwtRegisteredClaimNames.Email, user.Email!),
                new Claim("nome", user.Nome),
                new Claim("sstamp", user.SecurityStamp ?? string.Empty),
                new Claim("emitido", (emitidoEm ?? DateTimeOffset.UtcNow.ToUnixTimeSeconds()).ToString()),
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
            };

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
                new Claim("sstamp", ProtecaoContaRegras.MarcaDaSenha(jwtKey!, _configuration["SuperAdmin:Password"]!)),
                new Claim(JwtRegisteredClaimNames.Jti, jti)
            };

            var token = new JwtSecurityToken(
                issuer: _configuration["Jwt:Issuer"],
                audience: _configuration["Jwt:Audience"],
                claims: claims,
                expires: DateTime.UtcNow.AddHours(24),
                signingCredentials: credentials);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }

    public class RegistroModel
    {
        [Required(ErrorMessage = "Informe o nome.")]
        [StringLength(60, MinimumLength = 2, ErrorMessage = "O nome deve ter entre 2 e 60 caracteres.")]
        public string Nome { get; set; } = string.Empty;

        [Required(ErrorMessage = "Informe o e-mail.")]
        [EmailAddress(ErrorMessage = "E-mail em formato inválido.")]
        [StringLength(256, ErrorMessage = "E-mail muito longo.")]
        public string Email { get; set; } = string.Empty;

        [Required(ErrorMessage = "Informe a senha.")]
        public string Password { get; set; } = string.Empty;

        public string? TokenTurnstile { get; set; }
    }

    public class LoginModel
    {
        [Required(ErrorMessage = "Informe o e-mail.")]
        [EmailAddress(ErrorMessage = "E-mail em formato inválido.")]
        [StringLength(256, ErrorMessage = "E-mail muito longo.")]
        public string Email { get; set; } = string.Empty;

        [Required(ErrorMessage = "Informe a senha.")]
        public string Password { get; set; } = string.Empty;

        public string? Codigo2fa { get; set; }
    }

    public class ExcluirContaModel
    {
        // Sem [Required] de propósito — contas cadastradas via Google não têm senha; a checagem fica no endpoint.
        public string Password { get; set; } = string.Empty;
    }

    // Sem [Required] de propósito — a validação fica nos endpoints pra sempre devolver { mensagem }.
    public class AlterarMeuNomeModel
    {
        public string? Nome { get; set; }
    }

    public class AlterarMinhaSenhaModel
    {
        public string SenhaAtual { get; set; } = string.Empty;
        public string NovaSenha { get; set; } = string.Empty;
    }

    public class DefinirSenhaModel
    {
        public string NovaSenha { get; set; } = string.Empty;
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
        [StringLength(256, ErrorMessage = "E-mail muito longo.")]
        public string Email { get; set; } = string.Empty;
    }

    public class RedefinirSenhaModel
    {
        [Required(ErrorMessage = "Informe o e-mail.")]
        [EmailAddress(ErrorMessage = "E-mail em formato inválido.")]
        [StringLength(256, ErrorMessage = "E-mail muito longo.")]
        public string Email { get; set; } = string.Empty;

        [Required(ErrorMessage = "Token ausente.")]
        public string Token { get; set; } = string.Empty;

        [Required(ErrorMessage = "Informe a nova senha.")]
        public string NovaSenha { get; set; } = string.Empty;
    }
}
