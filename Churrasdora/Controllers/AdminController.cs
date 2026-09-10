using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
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
            _scopeFactory = scopeFactory;
            _logger = logger;
            _passwordResetService = passwordResetService;
            _emailSender = emailSender;
            _sentryMonitorService = sentryMonitorService;
            _gitHubBackupMonitorService = gitHubBackupMonitorService;
        }

        // [GET] Dashboard com métricas gerais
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
                _logger.LogError(ex, "Erro ao carregar dashboard");
                return StatusCode(500, new { mensagem = "Erro ao carregar dashboard." });
            }
        }

        // [GET] Listar todos os usuários com contagem de churrascos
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
                        totalChurrascos = await _resultadoRepository.ContarChurrascosPorUsuarioIdAsync(u.Id)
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

        // [GET] Lista contas que se autoexcluíram (sinal de churn) — alimenta o sino de
        // notificações do painel junto com os novos cadastros.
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

        // [DELETE] Remove um registro de auditoria de conta excluída (ex: "limpar" uma
        // notificação do sino, ou remover uma entrada de teste). Não afeta nenhum usuário real.
        [HttpDelete("contas-excluidas/{id}")]
        public async Task<IActionResult> RemoverContaExcluida(Guid id)
        {
            try
            {
                var removido = await _contaExcluidaRepository.Remover(id);
                if (!removido)
                    return NotFound(new { mensagem = "Registro não encontrado." });

                return Ok(new { mensagem = "Registro removido." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover registro de conta excluída {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao remover registro." });
            }
        }

        // [GET] Lista todos os feedbacks enviados pelos usuários (nota + mensagem opcional).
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
                    dataCriacao = DateTime.SpecifyKind(f.DataCriacao, DateTimeKind.Utc)
                }));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar feedbacks");
                return StatusCode(500, new { mensagem = "Erro ao carregar os feedbacks." });
            }
        }

        // [DELETE] Remove um feedback (ex: spam ou entrada de teste).
        [HttpDelete("feedbacks/{id}")]
        public async Task<IActionResult> RemoverFeedback(Guid id)
        {
            try
            {
                var removido = await _feedbackRepository.Remover(id);
                if (!removido)
                    return NotFound(new { mensagem = "Feedback não encontrado." });

                return Ok(new { mensagem = "Feedback removido." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover feedback {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao remover feedback." });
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

                return Ok(new { mensagem = "Senha alterada com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao alterar senha do usuário {UsuarioId}", id);
                return StatusCode(500, new { mensagem = "Erro ao alterar senha." });
            }
        }

        // [POST] Envia manualmente o e-mail de redefinição de senha pra um usuário (o Super
        // Admin dispara pela tabela, sem precisar que o usuário peça pelo "esqueci minha senha").
        [HttpPost("usuarios/{id}/enviar-redefinicao-senha")]
        public async Task<IActionResult> EnviarRedefinicaoSenha(string id)
        {
            try
            {
                var user = await _userManager.FindByIdAsync(id);
                if (user == null)
                    return NotFound(new { mensagem = "Usuário não encontrado." });

                await _passwordResetService.EnviarLinkRedefinicaoAsync(user);

                return Ok(new { mensagem = $"Link de redefinição enviado para {user.Email}." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao enviar e-mail de redefinição para o usuário {UsuarioId}", id);
                return StatusCode(500, new { mensagem = "Erro ao enviar e-mail de redefinição." });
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
                _logger.LogError(ex, "Erro ao editar usuário {UsuarioId}", id);
                return StatusCode(500, new { mensagem = "Erro ao editar usuário." });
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
                await _resultadoRepository.RemoverResultadosPorUsuarioIdAsync(id);

                var result = await _userManager.DeleteAsync(user);
                if (!result.Succeeded)
                    return BadRequest(new { mensagem = "Erro ao excluir usuário.", errors = result.Errors });

                return Ok(new { mensagem = "Usuário e seus churrascos excluídos com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir usuário {UsuarioId}", id);
                return StatusCode(500, new { mensagem = "Erro ao excluir usuário." });
            }
        }

        // [GET] Listar todos os churrascos de todos os usuários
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
                    .ToList();

                return Ok(churrascos);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar churrascos");
                return StatusCode(500, new { mensagem = "Erro ao listar churrascos." });
            }
        }

        // [DELETE] Excluir um churrasco específico
        [HttpDelete("churrascos/{id}")]
        public async Task<IActionResult> ExcluirChurrasco(Guid id)
        {
            try
            {
                var resultado = await _resultadoRepository.ObterResultadoPorIdAsync(id);
                if (resultado == null)
                    return NotFound(new { mensagem = "Churrasco não encontrado." });

                await _resultadoRepository.RemoverResultadoAsync(resultado);

                return Ok(new { mensagem = "Churrasco excluído com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao excluir churrasco {ChurrascoId}", id);
                return StatusCode(500, new { mensagem = "Erro ao excluir churrasco." });
            }
        }

        // [GET] Status completo do sistema para o painel de monitoramento
        [HttpGet("monitor")]
        public async Task<IActionResult> GetMonitor()
        {
            try
            {
                // --- Saúde do Banco de Dados ---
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

                // --- Status do Scraper de Preços ---
                var todosOsPrecos = (await _precoProdutoRepository.ObterTodos()).ToList();
                var totalPrecos = todosOsPrecos.Count;
                DateTime? ultimaAtualizacao = totalPrecos > 0
                    ? todosOsPrecos.Max(p => p.DataAtualizacao)
                    : null;

                // Calcula há quanto tempo foi o último scraping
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

                // Próxima execução às 03:00 UTC
                var agora = DateTime.UtcNow;
                var proximaExecucao = agora.Date.AddHours(3);
                if (agora >= proximaExecucao) proximaExecucao = proximaExecucao.AddDays(1);

                // --- Uptime da API ---
                var uptime = DateTime.UtcNow - _startTime;
                string uptimeFormatado = uptime.TotalDays >= 1
                    ? $"{(int)uptime.TotalDays}d {uptime.Hours}h {uptime.Minutes}min"
                    : $"{uptime.Hours}h {uptime.Minutes}min {uptime.Seconds}s";

                // --- Dados do Ambiente ---
                var ambiente = Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT") ?? "Production";
                var versaoDotnet = Environment.Version.ToString();

                // --- Lista completa de preços para exibir na tabela ---
                var listaPrecos = todosOsPrecos.Select(p => new
                {
                    nomeProduto = p.NomeProduto,
                    categoria = p.Categoria,
                    valorPorKg = p.ValorPorKg,
                    dataAtualizacao = p.DataAtualizacao,
                    ajustadoManualmente = p.AjustadoManualmente
                }).ToList();

                // --- Últimas issues do Sentry (opcional — ver SentryMonitorService) ---
                var sentry = await _sentryMonitorService.ObterIssuesRecentesAsync();

                // --- Status do último backup semanal do banco (opcional — ver GitHubBackupMonitorService) ---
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
                    // Workflow roda toda semana (domingo 03:00 UTC) — mais de 8 dias sem rodar
                    // sugere que o cron parou de disparar ou algo está silenciosamente quebrado.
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
                    // Saúde geral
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

        // [POST] Envia um e-mail de teste pra confirmar que o Resend está configurado e
        // funcionando, sem precisar esperar um usuário real usar "esqueci a senha". Vai pra
        // uma caixa de teste do próprio desenvolvedor — o "SuperAdmin:Email" configurado no
        // servidor é só o identificador de login do painel, não uma caixa de e-mail real.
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

                return Ok(new { mensagem = $"E-mail de teste enviado para {EmailTeste}." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao enviar e-mail de teste");
                return StatusCode(500, new { mensagem = "Não foi possível enviar o e-mail de teste. Verifique a configuração do Resend." });
            }
        }

        // [PUT] Definir manualmente o preço de um produto (não é mais sobrescrito pelo scraper)
        [HttpPut("precos/{nomeProduto}")]
        public async Task<IActionResult> DefinirPrecoManual(string nomeProduto, [FromBody] AtualizarPrecoModel model)
        {
            try
            {
                if (model.NovoValor <= 0)
                    return BadRequest(new { mensagem = "O preço deve ser maior que zero." });

                var preco = await _precoProdutoRepository.DefinirPrecoManual(
                    nomeProduto,
                    model.Categoria ?? "Outros",
                    model.NovoValor);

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

        // [PUT] Volta um produto a ser atualizado automaticamente pelo scraper
        [HttpPut("precos/{nomeProduto}/automatico")]
        public async Task<IActionResult> RestaurarPrecoAutomatico(string nomeProduto)
        {
            try
            {
                var sucesso = await _precoProdutoRepository.RestaurarAtualizacaoAutomatica(nomeProduto);
                if (!sucesso)
                    return NotFound(new { mensagem = "Produto não encontrado." });

                return Ok(new { mensagem = "Produto voltará a ser atualizado automaticamente pelo scraper." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao restaurar atualização automática de {Produto}", nomeProduto);
                return StatusCode(500, new { mensagem = "Erro ao restaurar atualização automática." });
            }
        }

        // [DELETE] Remove definitivamente um registro de preço (ex: item criado por engano)
        [HttpDelete("precos/{nomeProduto}")]
        public async Task<IActionResult> RemoverPreco(string nomeProduto)
        {
            try
            {
                var sucesso = await _precoProdutoRepository.Remover(nomeProduto);
                if (!sucesso)
                    return NotFound(new { mensagem = "Produto não encontrado." });

                return Ok(new { mensagem = "Produto removido com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover preço de {Produto}", nomeProduto);
                return StatusCode(500, new { mensagem = "Erro ao remover o produto." });
            }
        }

        // [GET] Lista todas as dicas cadastradas (gerenciamento no painel)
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

        // [POST] Cria uma nova dica
        [HttpPost("dicas")]
        public async Task<IActionResult> CriarDica([FromBody] DicaModel model)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(model.Texto))
                    return BadRequest(new { mensagem = "O texto da dica não pode ficar vazio." });

                var dica = await _dicaRepository.Adicionar(model.Texto.Trim());
                return Ok(new { id = dica.Id, texto = dica.Texto, dataCriacao = dica.DataCriacao });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao criar dica");
                return StatusCode(500, new { mensagem = "Erro ao criar a dica." });
            }
        }

        // [PUT] Edita o texto de uma dica existente
        [HttpPut("dicas/{id}")]
        public async Task<IActionResult> EditarDica(Guid id, [FromBody] DicaModel model)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(model.Texto))
                    return BadRequest(new { mensagem = "O texto da dica não pode ficar vazio." });

                var dica = await _dicaRepository.Editar(id, model.Texto.Trim());
                if (dica == null)
                    return NotFound(new { mensagem = "Dica não encontrada." });

                return Ok(new { id = dica.Id, texto = dica.Texto, dataCriacao = dica.DataCriacao });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao editar dica {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao editar a dica." });
            }
        }

        // [DELETE] Remove uma dica
        [HttpDelete("dicas/{id}")]
        public async Task<IActionResult> RemoverDica(Guid id)
        {
            try
            {
                var sucesso = await _dicaRepository.Remover(id);
                if (!sucesso)
                    return NotFound(new { mensagem = "Dica não encontrada." });

                return Ok(new { mensagem = "Dica removida com sucesso." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover dica {Id}", id);
                return StatusCode(500, new { mensagem = "Erro ao remover a dica." });
            }
        }

        // [POST] Forçar atualização de preços (manual pelo painel)
        [HttpPost("scraper/forcar")]
        public IActionResult ForcarScraping()
        {
            try
            {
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
                return Ok(new { mensagem = "Scraping iniciado em background. Acompanhe pelo status do monitor." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao iniciar scraping manual");
                return StatusCode(500, new { mensagem = "Erro ao iniciar scraping." });
            }
        }

        // [POST] Dispara manualmente o workflow de backup do banco (GitHub Actions), sem
        // precisar abrir o GitHub e clicar em "Run workflow".
        [HttpPost("monitor/backup/forcar")]
        public async Task<IActionResult> ForcarBackup()
        {
            var erro = await _gitHubBackupMonitorService.DispararBackupManualAsync();
            if (erro != null)
            {
                return StatusCode(500, new { mensagem = erro });
            }

            return Ok(new { mensagem = "Backup disparado. Pode levar alguns minutos até aparecer como concluído aqui." });
        }

        // [GET] Endpoint para serviços externos (cron-job.org, UptimeRobot) manterem a API acordada e forçarem scraping
        [AllowAnonymous]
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
