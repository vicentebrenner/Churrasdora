using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Data;
using Churrasdora.Interfaces;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize(Roles = "SuperAdmin")]
    public class AdminController : ControllerBase
    {
        private readonly UserManager<Usuario> _userManager;
        private readonly IResultadoRepository _resultadoRepository;
        private readonly IPrecoProdutoRepository _precoProdutoRepository;
        private readonly IDicaRepository _dicaRepository;
        private readonly IContaExcluidaRepository _contaExcluidaRepository;
        private readonly IFeedbackRepository _feedbackRepository;
        private readonly ILogAuditoriaRepository _logAuditoriaRepository;
        private readonly AuditLogService _auditLogService;
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<AdminController> _logger;
        private readonly IPasswordResetService _passwordResetService;
        private readonly IEmailSender _emailSender;
        private readonly SentryMonitorService _sentryMonitorService;
        private readonly GitHubBackupMonitorService _gitHubBackupMonitorService;
        private static readonly DateTime _startTime = DateTime.UtcNow;

        public AdminController(
            UserManager<Usuario> userManager,
            IResultadoRepository resultadoRepository,
            IPrecoProdutoRepository precoProdutoRepository,
            IDicaRepository dicaRepository,
            IContaExcluidaRepository contaExcluidaRepository,
            IFeedbackRepository feedbackRepository,
            ILogAuditoriaRepository logAuditoriaRepository,
            AuditLogService auditLogService,
            IServiceScopeFactory scopeFactory,
            ILogger<AdminController> logger,
            IPasswordResetService passwordResetService,
            IEmailSender emailSender,
            SentryMonitorService sentryMonitorService,
            GitHubBackupMonitorService gitHubBackupMonitorService)
        {
            _userManager = userManager;
            _resultadoRepository = resultadoRepository;
            _precoProdutoRepository = precoProdutoRepository;
            _dicaRepository = dicaRepository;
            _contaExcluidaRepository = contaExcluidaRepository;
            _feedbackRepository = feedbackRepository;
            _logAuditoriaRepository = logAuditoriaRepository;
            _auditLogService = auditLogService;
            _scopeFactory = scopeFactory;
            _logger = logger;
            _passwordResetService = passwordResetService;
            _emailSender = emailSender;
            _sentryMonitorService = sentryMonitorService;
            _gitHubBackupMonitorService = gitHubBackupMonitorService;
        }

        // [GET] Lista os logs de auditoria (ações do Super Admin no painel), mais recentes
        // primeiro. souVoce indica se o log foi gerado pela MESMA sessão (jti do token) de
        // quem está pedindo a lista agora — não pelo mesmo "usuário", já que só existe um.
        [HttpGet("logs")]
        public async Task<IActionResult> ListarLogs()
        {
            try
            {
                var logs = await _logAuditoriaRepository.ObterTodos();
                var sessionIdAtual = User.FindFirstValue(JwtRegisteredClaimNames.Jti);

                return Ok(logs.Select(l => new
                {
                    id = l.Id,
                    dataHora = DateTime.SpecifyKind(l.DataHora, DateTimeKind.Utc),
                    atorNome = l.AtorNome,
                    atorEmail = l.AtorEmail,
                    ip = l.Ip,
                    dispositivo = l.Dispositivo,
                    categoria = l.Categoria,
                    acao = l.Acao,
                    souVoce = !string.IsNullOrEmpty(sessionIdAtual) && l.SessionId == sessionIdAtual
                }));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar logs de auditoria");
                return StatusCode(500, new { mensagem = "Erro ao carregar os logs." });
            }
        }

        [HttpGet("dashboard")]
        public async Task<IActionResult> GetDashboard()
        {
            try
            {
                var totalUsuarios = await _userManager.Users.CountAsync();
                var churrascos = (await _resultadoRepository.ObterTodosOsResultadosComDetalhesAsync()).ToList();
                
                var totalChurrascos = churrascos.Count;

                var hoje = DateTime.UtcNow.ToString("yyyy-MM-dd");
                var churrascosFuturos = churrascos
                    .Where(r => r.DataEvento != null && string.Compare(r.DataEvento, hoje) >= 0)
                    .Count();
                var churrascosPassados = totalChurrascos - churrascosFuturos;

                var totalCarneKg = churrascos.Sum(r => r.TotalCarneKg);
                var totalPessoas = churrascos.Sum(r => r.Convidados != null ? (r.Convidados.Homens + r.Convidados.Mulheres + r.Convidados.Criancas + r.Convidados.AdultosSemAlcool) : 0);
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
                _logger.LogError(ex, "Erro ao carregar dashboard");
                return StatusCode(500, new { mensagem = "Erro ao carregar dashboard." });
            }
        }

        [HttpGet("usuarios")]
        public async Task<IActionResult> ListarUsuarios()
        {
            try
            {
                var usuariosEntities = await _userManager.Users.ToListAsync();

                // "Online" = teve alguma requisição autenticada nos últimos 5 minutos (ver
                // middleware de UltimaAtividade no Program.cs). Janela maior que o throttle de
                // 3 minutos do middleware, pra não "piscar" como offline entre atualizações.
                var limiteOnline = DateTime.UtcNow.AddMinutes(-5);

                // Uma query só (GROUP BY) pra todos os usuários, em vez de uma query COUNT por
                // usuário dentro do loop -- essa tela recarrega a cada 2 minutos enquanto o admin
                // fica com a aba aberta (c2lmbbva.js, setInterval de carregarUsuarios), então o
                // N+1 antigo virava centenas de queries por hora.
                var contagens = await _resultadoRepository.ContarChurrascosPorUsuarioIdsAsync(
                    usuariosEntities.Select(u => u.Id));

                var usuarios = new List<object>();
                foreach (var u in usuariosEntities.OrderBy(x => x.Nome))
                {
                    usuarios.Add(new
                    {
                        id = u.Id,
                        nome = u.Nome,
                        email = u.Email,
                        // O Npgsql pode devolver "timestamp without time zone" com Kind
                        // inconsistente entre entidades — força Utc explicitamente para o
                        // JSON sempre sair com o sufixo correto (o admin.js compara datas).
                        dataCriacao = DateTime.SpecifyKind(u.DataCriacao, DateTimeKind.Utc),
                        online = u.UltimaAtividade.HasValue && DateTime.SpecifyKind(u.UltimaAtividade.Value, DateTimeKind.Utc) > limiteOnline,
                        totalChurrascos = contagens.TryGetValue(u.Id, out var count) ? count : 0
                    });
                }

                return Ok(usuarios);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar usuários");
                return StatusCode(500, new { mensagem = "Erro ao listar usuários." });
            }
        }

        // Sinal de churn — alimenta o sino de notificações do painel junto com os novos cadastros.
        [HttpGet("contas-excluidas")]
        public async Task<IActionResult> ListarContasExcluidas()
        {
            try
            {
                var contas = await _contaExcluidaRepository.ObterTodas();
                return Ok(contas.Select(c => new { id = c.Id, nome = c.Nome, email = c.Email, dataExclusao = DateTime.SpecifyKind(c.DataExclusao, DateTimeKind.Utc) }));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar contas excluídas");
                return StatusCode(500, new { mensagem = "Erro ao carregar as contas excluídas." });
            }
        }

        // Só remove o registro de notificação (ex: "limpar" o sino) — não afeta nenhum usuário real.
        [HttpDelete("contas-excluidas/{id}")]
        public async Task<IActionResult> RemoverContaExcluida(Guid id)
        {
            try
            {
                var registro = (await _contaExcluidaRepository.ObterTodas()).FirstOrDefault(c => c.Id == id);

                var removido = await _contaExcluidaRepository.Remover(id);
                if (!removido)
                    return NotFound(new { mensagem = "Registro não encontrado." });

                if (registro != null)
                {
                    await _auditLogService.RegistrarAsync(HttpContext, "Usuarios",
                        $"Removeu o registro de conta excluída de \"{registro.Nome}\" ({registro.Email})");
                }

                return Ok(new { mensagem = "Registro removido." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover registro de conta excluída {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao remover registro." });
            }
        }

        [HttpGet("feedbacks")]
        public async Task<IActionResult> ListarFeedbacks()
        {
            try
            {
                var feedbacks = await _feedbackRepository.ObterTodos();
                return Ok(feedbacks.Select(f => new
                {
                    id = f.Id,
                    nome = f.NomeUsuario,
                    email = f.EmailUsuario,
                    estrelas = f.Estrelas,
                    mensagem = f.Mensagem,
                    dataCriacao = DateTime.SpecifyKind(f.DataCriacao, DateTimeKind.Utc),
                    dataAtualizacao = f.DataAtualizacao.HasValue ? (DateTime?)DateTime.SpecifyKind(f.DataAtualizacao.Value, DateTimeKind.Utc) : null,
                    foiEditado = f.FoiEditado
                }));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar feedbacks");
                return StatusCode(500, new { mensagem = "Erro ao carregar os feedbacks." });
            }
        }

        [HttpGet("feedbacks/{id}/historico")]
        public async Task<IActionResult> ObterHistoricoFeedback(Guid id)
        {
            try
            {
                var feedback = await _feedbackRepository.ObterPorId(id);
                if (feedback == null)
                {
                    return NotFound(new { mensagem = "Feedback não encontrado." });
                }

                var historico = await _feedbackRepository.ObterHistorico(id);
                var lista = new System.Collections.Generic.List<object>();

                foreach (var item in historico)
                {
                    string rotulo = item.NumeroEdicao == 0 ? "Versão Original" : $"{item.NumeroEdicao}ª Edição";
                    lista.Add(new
                    {
                        numeroEdicao = item.NumeroEdicao,
                        rotulo = rotulo,
                        estrelas = item.Estrelas,
                        mensagem = item.Mensagem,
                        data = DateTime.SpecifyKind(item.DataRegistro, DateTimeKind.Utc),
                        eAtual = false
                    });
                }

                string rotuloAtual = historico.Any() ? $"{historico.Count()}ª Edição (Atual)" : "Versão Atual";
                lista.Add(new
                {
                    numeroEdicao = historico.Count(),
                    rotulo = rotuloAtual,
                    estrelas = feedback.Estrelas,
                    mensagem = feedback.Mensagem,
                    data = DateTime.SpecifyKind(feedback.DataAtualizacao ?? feedback.DataCriacao, DateTimeKind.Utc),
                    eAtual = true
                });

                return Ok(lista);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao obter histórico do feedback {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao carregar o histórico." });
            }
        }

        [HttpDelete("feedbacks/{id}")]
        public async Task<IActionResult> RemoverFeedback(Guid id)
        {
            try
            {
                var feedback = await _feedbackRepository.ObterPorId(id);

                var removido = await _feedbackRepository.Remover(id);
                if (!removido)
                    return NotFound(new { mensagem = "Feedback não encontrado." });

                if (feedback != null)
                {
                    await _auditLogService.RegistrarAsync(HttpContext, "Feedback",
                        $"Excluiu o feedback de \"{feedback.NomeUsuario}\" ({feedback.Estrelas}★)");
                }

                return Ok(new { mensagem = "Feedback removido." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover feedback {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao remover feedback." });
            }
        }

        [HttpPut("usuarios/{id}/senha")]
        public async Task<IActionResult> AlterarSenha(string id, [FromBody] AlterarSenhaModel model)
        {
            try
            {
                var user = await _userManager.FindByIdAsync(id);
                if (user == null)
                    return NotFound(new { mensagem = "Usuário não encontrado." });

                var removeResult = await _userManager.RemovePasswordAsync(user);
                if (!removeResult.Succeeded)
                    return BadRequest(new { mensagem = "Erro ao remover senha antiga.", errors = removeResult.Errors });

                var addResult = await _userManager.AddPasswordAsync(user, model.NovaSenha);
                if (!addResult.Succeeded)
                    return BadRequest(new { mensagem = "Erro ao definir nova senha.", errors = addResult.Errors });

                // Nunca logamos a senha em si (nem a antiga nem a nova), só o fato da troca.
                await _auditLogService.RegistrarAsync(HttpContext, "Usuarios",
                    $"Alterou a senha do usuário \"{user.Email}\"");

                return Ok(new { mensagem = "Senha alterada com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao alterar senha do usuário {UsuarioId}", id);
                return StatusCode(500, new { mensagem = "Erro ao alterar senha." });
            }
        }

        [HttpPost("usuarios/{id}/enviar-redefinicao-senha")]
        public async Task<IActionResult> EnviarRedefinicaoSenha(string id)
        {
            try
            {
                var user = await _userManager.FindByIdAsync(id);
                if (user == null)
                    return NotFound(new { mensagem = "Usuário não encontrado." });

                await _passwordResetService.EnviarLinkRedefinicaoAsync(user);

                await _auditLogService.RegistrarAsync(HttpContext, "Usuarios",
                    $"Enviou link de redefinição de senha para \"{user.Email}\"");

                return Ok(new { mensagem = $"Link de redefinição enviado para {user.Email}." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao enviar e-mail de redefinição para o usuário {UsuarioId}", id);
                return StatusCode(500, new { mensagem = "Erro ao enviar e-mail de redefinição." });
            }
        }

        [HttpPut("usuarios/{id}")]
        public async Task<IActionResult> EditarUsuario(string id, [FromBody] EditarUsuarioModel model)
        {
            try
            {
                var user = await _userManager.FindByIdAsync(id);
                if (user == null)
                    return NotFound(new { mensagem = "Usuário não encontrado." });

                var nomeAntigo = user.Nome;
                var emailAntigo = user.Email;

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

                var mudancas = new List<string>();
                if (!string.IsNullOrWhiteSpace(model.Nome) && model.Nome != nomeAntigo)
                    mudancas.Add($"nome de \"{nomeAntigo}\" para \"{user.Nome}\"");
                if (!string.IsNullOrWhiteSpace(model.Email) && model.Email != emailAntigo)
                    mudancas.Add($"e-mail de \"{emailAntigo}\" para \"{user.Email}\"");

                if (mudancas.Count > 0)
                {
                    await _auditLogService.RegistrarAsync(HttpContext, "Usuarios",
                        $"Editou o usuário \"{emailAntigo}\": mudou o {string.Join(" e o ", mudancas)}");
                }

                return Ok(new { mensagem = "Usuário atualizado com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao editar usuário {UsuarioId}", id);
                return StatusCode(500, new { mensagem = "Erro ao editar usuário." });
            }
        }

        // Também remove todos os churrascos do usuário (não é automático via cascade delete).
        [HttpDelete("usuarios/{id}")]
        public async Task<IActionResult> ExcluirUsuario(string id)
        {
            try
            {
                var user = await _userManager.FindByIdAsync(id);
                if (user == null)
                    return NotFound(new { mensagem = "Usuário não encontrado." });

                var nomeExcluido = user.Nome;
                var emailExcluido = user.Email;
                var totalChurrascos = await _resultadoRepository.ContarChurrascosPorUsuarioIdAsync(id);

                await _resultadoRepository.RemoverResultadosPorUsuarioIdAsync(id);

                var result = await _userManager.DeleteAsync(user);
                if (!result.Succeeded)
                    return BadRequest(new { mensagem = "Erro ao excluir usuário.", errors = result.Errors });

                await _auditLogService.RegistrarAsync(HttpContext, "Usuarios",
                    $"Excluiu o usuário \"{nomeExcluido}\" ({emailExcluido}) e {totalChurrascos} churrasco(s) dele(a)");

                return Ok(new { mensagem = "Usuário e seus churrascos excluídos com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir usuário {UsuarioId}", id);
                return StatusCode(500, new { mensagem = "Erro ao excluir usuário." });
            }
        }

        [HttpGet("churrascos")]
        public async Task<IActionResult> ListarTodosChurrascos()
        {
            try
            {
                var resultados = await _resultadoRepository.ObterTodosOsResultadosComDetalhesAsync();
                
                var churrascos = resultados
                    .Select(r => new
                    {
                        id = r.Id,
                        nomeEvento = r.NomeEvento,
                        localEvento = r.LocalEvento,
                        dataEvento = r.DataEvento,
                        isNoite = r.IsNoite,
                        horarioEvento = r.HorarioEvento,
                        dataCriacao = r.DataCriacao,
                        totalCarneKg = r.TotalCarneKg,
                        valorTotal = r.ListaDeCompras.Sum(i => i.ValorAproximado),
                        totalPessoas = r.Convidados.Homens + r.Convidados.Mulheres + r.Convidados.Criancas + r.Convidados.AdultosSemAlcool,
                        convidados = new
                        {
                            homens = r.Convidados.Homens,
                            mulheres = r.Convidados.Mulheres,
                            criancas = r.Convidados.Criancas,
                            adultosSemAlcool = r.Convidados.AdultosSemAlcool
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
                    .ToList();

                return Ok(churrascos);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar churrascos");
                return StatusCode(500, new { mensagem = "Erro ao listar churrascos." });
            }
        }

        [HttpDelete("churrascos/{id}")]
        public async Task<IActionResult> ExcluirChurrasco(Guid id)
        {
            try
            {
                var resultado = await _resultadoRepository.ObterResultadoPorIdAsync(id);
                if (resultado == null)
                    return NotFound(new { mensagem = "Churrasco não encontrado." });

                var dono = string.IsNullOrEmpty(resultado.UsuarioId) ? null : await _userManager.FindByIdAsync(resultado.UsuarioId);

                await _resultadoRepository.RemoverResultadoAsync(resultado);

                await _auditLogService.RegistrarAsync(HttpContext, "Churrascos",
                    $"Excluiu o churrasco \"{resultado.NomeEvento}\" de {(dono != null ? dono.Nome : "usuário desconhecido")}");

                return Ok(new { mensagem = "Churrasco excluído com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir churrasco {ChurrascoId}", id);
                return StatusCode(500, new { mensagem = "Erro ao excluir churrasco." });
            }
        }

        [HttpGet("monitor")]
        public async Task<IActionResult> GetMonitor()
        {
            try
            {
                bool bancoOk = false;
                string bancoMensagem = "Erro desconhecido";
                try
                {
                    bancoOk = await _resultadoRepository.CheckDatabaseConnectionAsync();
                    bancoMensagem = bancoOk ? "Conexão ativa" : "Sem conexão";
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Erro ao checar conexão com o banco");
                    bancoMensagem = ex.Message;
                }

                var todosOsPrecos = (await _precoProdutoRepository.ObterTodos()).ToList();
                var totalPrecos = todosOsPrecos.Count;
                // SpecifyKind(Utc) -- coluna é "timestamp without time zone" no Postgres, o Npgsql
                // devolve DateTimeKind.Unspecified mesmo o valor sendo sempre gravado com
                // DateTime.UtcNow. Sem isso, o JSON sai sem o "Z" no fim e o front (formatarDataHora,
                // que faz `new Date(iso)`) interpreta como horário LOCAL do navegador em vez de UTC,
                // mostrando um horário 3h adiantado (Brasília) e às vezes o dia errado. Mesmo padrão
                // já usado pro Feedback (ver dataAtualizacao mais abaixo nesse controller).
                DateTime? ultimaAtualizacao = totalPrecos > 0
                    ? DateTime.SpecifyKind(todosOsPrecos.Max(p => p.DataAtualizacao), DateTimeKind.Utc)
                    : null;

                string statusScraper;
                string scraperDescricao;
                if (ultimaAtualizacao == null)
                {
                    statusScraper = "pendente";
                    scraperDescricao = "Nenhum preço salvo ainda. O scraper rodará automaticamente em breve.";
                }
                else
                {
                    var horasDesdeUltimo = (DateTime.UtcNow - ultimaAtualizacao.Value).TotalHours;
                    if (horasDesdeUltimo < 25)
                    {
                        statusScraper = "ok";
                        scraperDescricao = $"Preços atualizados há {(int)horasDesdeUltimo}h {(int)((horasDesdeUltimo % 1) * 60)}min";
                    }
                    else if (horasDesdeUltimo < 49)
                    {
                        statusScraper = "aviso";
                        scraperDescricao = $"Preços com mais de 24h. Última atualização há {(int)horasDesdeUltimo}h.";
                    }
                    else
                    {
                        statusScraper = "erro";
                        scraperDescricao = $"Scraper não rodou há {(int)horasDesdeUltimo}h! Verifique os logs.";
                    }
                }

                var agora = DateTime.UtcNow;
                var proximaExecucao = agora.Date.AddHours(3);
                if (agora >= proximaExecucao) proximaExecucao = proximaExecucao.AddDays(1);

                var uptime = DateTime.UtcNow - _startTime;
                string uptimeFormatado = uptime.TotalDays >= 1
                    ? $"{(int)uptime.TotalDays}d {uptime.Hours}h {uptime.Minutes}min"
                    : $"{uptime.Hours}h {uptime.Minutes}min {uptime.Seconds}s";

                var ambiente = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "Production";
                var versaoDotnet = Environment.Version.ToString();

                var listaPrecos = todosOsPrecos.Select(p => new
                {
                    nomeProduto = p.NomeProduto,
                    categoria = p.Categoria,
                    valorPorKg = p.ValorPorKg,
                    // Mesmo SpecifyKind(Utc) de ultimaAtualizacao acima -- cada linha da tabela de
                    // Preços dos Itens no admin tinha o mesmo horário adiantado/dia errado.
                    dataAtualizacao = DateTime.SpecifyKind(p.DataAtualizacao, DateTimeKind.Utc),
                    ajustadoManualmente = p.AjustadoManualmente
                }).ToList();

                // Opcional — ver SentryMonitorService
                var sentry = await _sentryMonitorService.ObterIssuesRecentesAsync();

                // Opcional — ver GitHubBackupMonitorService
                var backup = await _gitHubBackupMonitorService.ObterStatusUltimoBackupAsync();
                string statusBackup;
                string backupDescricao;
                if (!backup.Configurado)
                {
                    statusBackup = "pendente";
                    backupDescricao = "Configure GitHub:Token no Render pra ativar.";
                }
                else if (backup.Erro != null)
                {
                    statusBackup = "erro";
                    backupDescricao = backup.Erro;
                }
                else if (backup.UltimaExecucao == null)
                {
                    statusBackup = "pendente";
                    backupDescricao = "Nenhuma execução encontrada ainda.";
                }
                else if (backup.Conclusao is "failure" or "cancelled" or "timed_out")
                {
                    statusBackup = "erro";
                    backupDescricao = "A última execução do backup falhou.";
                }
                else if (backup.StatusExecucao != "completed")
                {
                    statusBackup = "aviso";
                    backupDescricao = "Backup rodando agora...";
                }
                else
                {
                    // Workflow roda semanalmente — mais de 8 dias sugere que o cron parou de disparar.
                    var diasDesdeBackup = (DateTime.UtcNow - backup.UltimaExecucao.Value).TotalDays;
                    if (diasDesdeBackup > 8)
                    {
                        statusBackup = "aviso";
                        backupDescricao = $"Atrasado! Última execução há {(int)diasDesdeBackup} dias (esperado semanal).";
                    }
                    else
                    {
                        statusBackup = "ok";
                        backupDescricao = $"Em dia — última execução há {(int)diasDesdeBackup} dia(s).";
                    }
                }

                return Ok(new
                {
                    api = new { status = "ok", uptime = uptimeFormatado, iniciadaEm = _startTime, ambiente, versaoDotnet },
                    banco = new { status = bancoOk ? "ok" : "erro", mensagem = bancoMensagem },
                    scraper = new
                    {
                        status = statusScraper,
                        descricao = scraperDescricao,
                        totalProdutos = totalPrecos,
                        ultimaAtualizacao,
                        proximaExecucaoAgendada = proximaExecucao
                    },
                    precos = listaPrecos,
                    sentry = new
                    {
                        configurado = sentry.Configurado,
                        erro = sentry.Erro,
                        issues = sentry.Issues.Select(i => new
                        {
                            id = i.Id,
                            titulo = i.Titulo,
                            culprit = i.Culprit,
                            nivel = i.Nivel,
                            ocorrencias = i.Ocorrencias,
                            ultimaOcorrencia = i.UltimaOcorrencia,
                            link = i.Link
                        })
                    },
                    backup = new
                    {
                        configurado = backup.Configurado,
                        status = statusBackup,
                        descricao = backupDescricao,
                        ultimaExecucao = backup.UltimaExecucao,
                        link = backup.Link
                    }
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao carregar monitor");
                return StatusCode(500, new { mensagem = "Erro ao carregar monitor." });
            }
        }

        // "Resolver" no Sentry (não dá pra apagar de verdade via API pública) — some da lista do
        // Monitor porque ObterIssuesRecentesAsync só busca "is:unresolved".
        [HttpPut("monitor/sentry/{issueId}/resolver")]
        public async Task<IActionResult> ResolverIssueSentry(string issueId)
        {
            var resultado = await _sentryMonitorService.ResolverIssueAsync(issueId);
            if (!resultado.Sucesso)
                return StatusCode(502, new { mensagem = resultado.Erro });

            await _auditLogService.RegistrarAsync(HttpContext, "Sistema", $"Marcou o erro do Sentry {issueId} como resolvido");
            return Ok(new { mensagem = "Erro marcado como resolvido no Sentry." });
        }

        [HttpPost("monitor/sentry/resolver-todos")]
        public async Task<IActionResult> ResolverTodasIssuesSentry()
        {
            var atual = await _sentryMonitorService.ObterIssuesRecentesAsync();
            if (!atual.Configurado)
                return StatusCode(502, new { mensagem = "Sentry não configurado." });

            var resolvidos = 0;
            var falhas = 0;
            string? ultimoErro = null;
            foreach (var issue in atual.Issues)
            {
                var resultado = await _sentryMonitorService.ResolverIssueAsync(issue.Id);
                if (resultado.Sucesso) resolvidos++;
                else { falhas++; ultimoErro = resultado.Erro; }
            }

            if (resolvidos == 0 && falhas > 0)
                return StatusCode(502, new { mensagem = ultimoErro ?? "Não foi possível resolver os erros no Sentry." });

            await _auditLogService.RegistrarAsync(HttpContext, "Sistema", $"Marcou {resolvidos} erro(s) do Sentry como resolvidos");
            return Ok(new { mensagem = $"{resolvidos} erro(s) marcados como resolvidos.", resolvidos, falhas });
        }

        // Caixa de teste do desenvolvedor — "SuperAdmin:Email" é só o login do painel, não uma
        // caixa de e-mail real.
        private const string EmailTeste = "avisos@example.com";

        [HttpPost("testar-email")]
        public async Task<IActionResult> TestarEmail()
        {
            try
            {
                await _emailSender.EnviarAsync(
                    EmailTeste,
                    "Churrasdora — Teste de envio de e-mail",
                    $"<p>Esse é um e-mail de teste disparado manualmente pelo Monitor do painel admin em {DateTime.UtcNow:dd/MM/yyyy HH:mm} UTC.</p><p>Se você recebeu isso, o envio de e-mail (Resend) está funcionando normalmente.</p>");

                await _auditLogService.RegistrarAsync(HttpContext, "Sistema", "Disparou um e-mail de teste pelo Monitor");

                return Ok(new { mensagem = $"E-mail de teste enviado para {EmailTeste}." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao enviar e-mail de teste");
                return StatusCode(500, new { mensagem = "Não foi possível enviar o e-mail de teste. Verifique a configuração do Resend." });
            }
        }

        // Um preço definido aqui deixa de ser sobrescrito automaticamente pelo scraper.
        [HttpPut("precos/{nomeProduto}")]
        public async Task<IActionResult> DefinirPrecoManual(string nomeProduto, [FromBody] AtualizarPrecoModel model)
        {
            try
            {
                if (model.NovoValor <= 0)
                    return BadRequest(new { mensagem = "O preço deve ser maior que zero." });

                var precoAntigo = await _precoProdutoRepository.ObterPrecoAtual(nomeProduto);

                var preco = await _precoProdutoRepository.DefinirPrecoManual(
                    nomeProduto,
                    model.Categoria ?? "Outros",
                    model.NovoValor);

                var descricaoAcao = precoAntigo != null
                    ? $"Alterou o preço de \"{nomeProduto}\" de R$ {precoAntigo.ValorPorKg:F2} para R$ {model.NovoValor:F2}"
                    : $"Definiu o preço de \"{nomeProduto}\" como R$ {model.NovoValor:F2}";
                await _auditLogService.RegistrarAsync(HttpContext, "Precos", descricaoAcao);

                return Ok(new
                {
                    nomeProduto = preco.NomeProduto,
                    categoria = preco.Categoria,
                    valorPorKg = preco.ValorPorKg,
                    ajustadoManualmente = preco.AjustadoManualmente,
                    dataAtualizacao = preco.DataAtualizacao
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao definir preço manual para {Produto}", nomeProduto);
                return StatusCode(500, new { mensagem = "Erro ao salvar o preço." });
            }
        }

        [HttpPut("precos/{nomeProduto}/automatico")]
        public async Task<IActionResult> RestaurarPrecoAutomatico(string nomeProduto)
        {
            try
            {
                var sucesso = await _precoProdutoRepository.RestaurarAtualizacaoAutomatica(nomeProduto);
                if (!sucesso)
                    return NotFound(new { mensagem = "Produto não encontrado." });

                await _auditLogService.RegistrarAsync(HttpContext, "Precos",
                    $"Restaurou a atualização automática (scraper) do preço de \"{nomeProduto}\"");

                return Ok(new { mensagem = "Produto voltará a ser atualizado automaticamente pelo scraper." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao restaurar atualização automática de {Produto}", nomeProduto);
                return StatusCode(500, new { mensagem = "Erro ao restaurar atualização automática." });
            }
        }

        [HttpDelete("precos/{nomeProduto}")]
        public async Task<IActionResult> RemoverPreco(string nomeProduto)
        {
            try
            {
                var precoAntigo = await _precoProdutoRepository.ObterPrecoAtual(nomeProduto);

                var sucesso = await _precoProdutoRepository.Remover(nomeProduto);
                if (!sucesso)
                    return NotFound(new { mensagem = "Produto não encontrado." });

                var precoTexto = precoAntigo != null ? $" (estava R$ {precoAntigo.ValorPorKg:F2})" : "";
                await _auditLogService.RegistrarAsync(HttpContext, "Precos",
                    $"Removeu o preço de \"{nomeProduto}\"{precoTexto}");

                return Ok(new { mensagem = "Produto removido com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover preço de {Produto}", nomeProduto);
                return StatusCode(500, new { mensagem = "Erro ao remover o produto." });
            }
        }

        // Versão administrativa (id + data), diferente da lista pública em ChurrascoController
        // que retorna só os textos.
        [HttpGet("dicas")]
        public async Task<IActionResult> ListarDicas()
        {
            try
            {
                var dicas = await _dicaRepository.ObterTodas();
                return Ok(dicas.Select(d => new { id = d.Id, texto = d.Texto, dataCriacao = d.DataCriacao }));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar dicas");
                return StatusCode(500, new { mensagem = "Erro ao carregar as dicas." });
            }
        }

        [HttpPost("dicas")]
        public async Task<IActionResult> CriarDica([FromBody] DicaModel model)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(model.Texto))
                    return BadRequest(new { mensagem = "O texto da dica não pode ficar vazio." });

                var dica = await _dicaRepository.Adicionar(model.Texto.Trim());

                await _auditLogService.RegistrarAsync(HttpContext, "Dicas",
                    $"Criou a dica: \"{TruncarTexto(dica.Texto)}\"");

                return Ok(new { id = dica.Id, texto = dica.Texto, dataCriacao = dica.DataCriacao });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar dica");
                return StatusCode(500, new { mensagem = "Erro ao criar a dica." });
            }
        }

        [HttpPut("dicas/{id}")]
        public async Task<IActionResult> EditarDica(Guid id, [FromBody] DicaModel model)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(model.Texto))
                    return BadRequest(new { mensagem = "O texto da dica não pode ficar vazio." });

                var textoAntigo = (await _dicaRepository.ObterTodas()).FirstOrDefault(d => d.Id == id)?.Texto;

                var dica = await _dicaRepository.Editar(id, model.Texto.Trim());
                if (dica == null)
                    return NotFound(new { mensagem = "Dica não encontrada." });

                await _auditLogService.RegistrarAsync(HttpContext, "Dicas",
                    $"Editou uma dica: de \"{TruncarTexto(textoAntigo ?? "")}\" para \"{TruncarTexto(dica.Texto)}\"");

                return Ok(new { id = dica.Id, texto = dica.Texto, dataCriacao = dica.DataCriacao });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao editar dica {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao editar a dica." });
            }
        }

        [HttpDelete("dicas/{id}")]
        public async Task<IActionResult> RemoverDica(Guid id)
        {
            try
            {
                var dica = (await _dicaRepository.ObterTodas()).FirstOrDefault(d => d.Id == id);

                var sucesso = await _dicaRepository.Remover(id);
                if (!sucesso)
                    return NotFound(new { mensagem = "Dica não encontrada." });

                if (dica != null)
                {
                    await _auditLogService.RegistrarAsync(HttpContext, "Dicas",
                        $"Removeu a dica: \"{TruncarTexto(dica.Texto)}\"");
                }

                return Ok(new { mensagem = "Dica removida com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover dica {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao remover a dica." });
            }
        }

        // Encurta o texto de uma dica pra caber numa linha de log.
        private static string TruncarTexto(string texto, int max = 60)
        {
            return texto.Length <= max ? texto : texto[..max].TrimEnd() + "...";
        }

        [HttpPost("scraper/forcar")]
        public async Task<IActionResult> ForcarScraping()
        {
            try
            {
                // Roda com seu próprio escopo/DbContext (via _scopeFactory) já que continua
                // executando depois desta requisição terminar; o log de auditoria abaixo usa
                // o DbContext da requisição normalmente.
                _ = Task.Run(async () =>
                {
                    try
                    {
                        using var scope = _scopeFactory.CreateScope();
                        var scraper = scope.ServiceProvider.GetRequiredService<Churrasdora.Business.Services.ScraperSupermercadoService>();
                        await scraper.ExecutarScraping();
                        _logger.LogInformation("[Admin] Scraping manual concluído com sucesso.");
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "[Admin] Erro no scraping manual.");
                    }
                });

                await _auditLogService.RegistrarAsync(HttpContext, "Precos", "Disparou o scraper de preços manualmente");

                return Ok(new { mensagem = "Scraping iniciado em background. Acompanhe pelo status do monitor." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao iniciar scraping manual");
                return StatusCode(500, new { mensagem = "Erro ao iniciar scraping." });
            }
        }

        // Dispara o workflow de backup (GitHub Actions) sem precisar abrir o GitHub.
        [HttpPost("monitor/backup/forcar")]
        public async Task<IActionResult> ForcarBackup()
        {
            var erro = await _gitHubBackupMonitorService.DispararBackupManualAsync();
            if (erro != null)
            {
                return StatusCode(500, new { mensagem = erro });
            }

            await _auditLogService.RegistrarAsync(HttpContext, "Sistema", "Disparou o backup manual do banco de dados");

            return Ok(new { mensagem = "Backup disparado. Pode levar alguns minutos até aparecer como concluído aqui." });
        }

        // Público (AllowAnonymous) para serviços externos (cron-job.org, UptimeRobot) manterem a
        // API acordada e disparar o scraping; protegido pela CRON_SECRET_KEY abaixo em vez de auth normal.
        [AllowAnonymous]
        [EnableRateLimiting("cron")]
        [HttpGet("/api/cron/scrape")]
        public IActionResult CronScrape([FromQuery] string key)
        {
            var expectedKey = Environment.GetEnvironmentVariable("CRON_SECRET_KEY");
            if (string.IsNullOrEmpty(expectedKey))
            {
                _logger.LogError("[Cron] CRON_SECRET_KEY não está configurada. Acesso negado.");
                return StatusCode(503, new { mensagem = "Serviço não configurado." });
            }

            // Comparação em tempo constante para evitar ataque de timing contra a chave do cron
            var keyBytes = Encoding.UTF8.GetBytes(key ?? string.Empty);
            var expectedBytes = Encoding.UTF8.GetBytes(expectedKey);
            var chaveValida = keyBytes.Length == expectedBytes.Length && CryptographicOperations.FixedTimeEquals(keyBytes, expectedBytes);
            if (!chaveValida) return Unauthorized(new { mensagem = "Chave inválida." });

            _ = Task.Run(async () =>
            {
                try
                {
                    using var scope = _scopeFactory.CreateScope();
                    var scraper = scope.ServiceProvider.GetRequiredService<Churrasdora.Business.Services.ScraperSupermercadoService>();
                    await scraper.ExecutarScraping();
                    _logger.LogInformation("[Cron] Scraping via cron concluído com sucesso.");
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "[Cron] Erro no scraping via cron.");
                }
            });
            return Ok(new { mensagem = "Scraping iniciado em background pelo cron." });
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

    public class AtualizarPrecoModel
    {
        public decimal NovoValor { get; set; }
        public string? Categoria { get; set; }
    }

    public class DicaModel
    {
        public string Texto { get; set; } = string.Empty;
    }
}
