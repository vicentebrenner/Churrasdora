using System;
using System.Diagnostics;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Services
{
    // IServiceScopeFactory é necessário pois ScraperSupermercadoService e seu repositório são
    // Scoped (dependem do DbContext, que é Scoped).
    public class AtualizadorPrecosWorker : BackgroundService
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<AtualizadorPrecosWorker> _logger;

        // Horário diário de execução (UTC). 03:00 UTC ≈ 00:00 horário de Brasília.
        private static readonly TimeSpan HorarioExecucao = new TimeSpan(3, 0, 0);
        private static readonly TimeSpan IntervaloMinimoNoBoot = TimeSpan.FromHours(12);

        public AtualizadorPrecosWorker(
            IServiceScopeFactory scopeFactory,
            ILogger<AtualizadorPrecosWorker> logger)
        {
            _scopeFactory = scopeFactory;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("[AtualizadorPrecos] Worker iniciado. Primeiro scraping em 30 segundos...");

            // Aguarda a inicialização terminar de aplicar as migrations antes do primeiro scraping.
            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);

            var aoIniciar = true;
            while (!stoppingToken.IsCancellationRequested)
            {
                await ExecutarScrapingComScope(stoppingToken, aoIniciar);
                aoIniciar = false;

                if (stoppingToken.IsCancellationRequested) break;

                TimeSpan delay = CalcularDelayAteProximaExecucao();
                _logger.LogInformation("[AtualizadorPrecos] Próximo scraping agendado em {Horas:F1} horas ({ProximaExecucao:dd/MM/yyyy HH:mm} UTC)",
                    delay.TotalHours,
                    DateTime.UtcNow.Add(delay));

                await Task.Delay(delay, stoppingToken);
            }

            _logger.LogInformation("[AtualizadorPrecos] Worker encerrado.");
        }

        private async Task ExecutarScrapingComScope(CancellationToken stoppingToken, bool aoIniciar)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();

                // No plano grátis (0,15 CPU) o scraping disputa CPU com os usuários; todo deploy ou despertar da instância
                // reiniciava o processo e disparava uma rodada à toa.
                if (aoIniciar && await PrecosAtualizadosRecentemente(scope.ServiceProvider))
                {
                    _logger.LogInformation("[AtualizadorPrecos] Preços atualizados há menos de {Horas} h; pulando o scraping do boot.", IntervaloMinimoNoBoot.TotalHours);
                    return;
                }

                LogarMemoria("antes do scraping");
                var scraper = scope.ServiceProvider.GetRequiredService<ScraperSupermercadoService>();
                await scraper.ExecutarScraping();
                LogarMemoria("depois do scraping");
            }
            catch (OperationCanceledException)
            {
                _logger.LogInformation("[AtualizadorPrecos] Scraping cancelado (aplicação encerrando).");
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[AtualizadorPrecos] Erro inesperado durante o scraping. Worker continuará normalmente.");
            }
        }

        private static async Task<bool> PrecosAtualizadosRecentemente(IServiceProvider servicos)
        {
            var precos = await servicos.GetRequiredService<IPrecoProdutoRepository>().ObterTodos();
            var datas = precos.Where(p => !p.AjustadoManualmente).Select(p => p.DataAtualizacao).ToList();
            return datas.Count > 0 && DateTime.UtcNow - datas.Max() < IntervaloMinimoNoBoot;
        }

        // O Render grátis não mostra memória/CPU (só em plano pago, limite de 512 MB): este log é a medição disponível.
        private void LogarMemoria(string momento)
        {
            var megabytes = Process.GetCurrentProcess().WorkingSet64 / 1024 / 1024;
            _logger.LogInformation("[AtualizadorPrecos] Memória do processo {Momento}: {Mb} MB (limite do plano: 512 MB)", momento, megabytes);
        }

        private TimeSpan CalcularDelayAteProximaExecucao()
        {
            DateTime agora = DateTime.UtcNow;
            DateTime proximaExecucao = agora.Date.Add(HorarioExecucao);

            if (agora >= proximaExecucao)
                proximaExecucao = proximaExecucao.AddDays(1);

            TimeSpan delay = proximaExecucao - agora;

            // Nunca esperar menos de 1 minuto, pra evitar loop acidental.
            return delay < TimeSpan.FromMinutes(1) ? TimeSpan.FromHours(24) : delay;
        }
    }
}
