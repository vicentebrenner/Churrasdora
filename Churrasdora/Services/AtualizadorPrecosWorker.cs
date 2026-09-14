using System;
using System.Threading;
using System.Threading.Tasks;
using Churrasdora.Business.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Services
{
    // Executa o scraping de preços uma vez por dia às 03:00 UTC. Usa IServiceScopeFactory pra
    // criar um scope por execução, pois ScraperSupermercadoService e seu repositório são Scoped
    // (dependem do DbContext, que é Scoped).
    public class AtualizadorPrecosWorker : BackgroundService
    {
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<AtualizadorPrecosWorker> _logger;

        // Horário diário de execução (UTC). 03:00 UTC ≈ 00:00 horário de Brasília.
        private static readonly TimeSpan HorarioExecucao = new TimeSpan(3, 0, 0);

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

            while (!stoppingToken.IsCancellationRequested)
            {
                await ExecutarScrapingComScope(stoppingToken);

                if (stoppingToken.IsCancellationRequested) break;

                TimeSpan delay = CalcularDelayAteProximaExecucao();
                _logger.LogInformation("[AtualizadorPrecos] Próximo scraping agendado em {Horas:F1} horas ({ProximaExecucao:dd/MM/yyyy HH:mm} UTC)",
                    delay.TotalHours,
                    DateTime.UtcNow.Add(delay));

                await Task.Delay(delay, stoppingToken);
            }

            _logger.LogInformation("[AtualizadorPrecos] Worker encerrado.");
        }

        private async Task ExecutarScrapingComScope(CancellationToken stoppingToken)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var scraper = scope.ServiceProvider.GetRequiredService<ScraperSupermercadoService>();
                await scraper.ExecutarScraping();
            }
            catch (OperationCanceledException)
            {
                _logger.LogInformation("[AtualizadorPrecos] Scraping cancelado (aplicação encerrando).");
            }
            catch (Exception ex)
            {
                // Captura qualquer exceção não tratada para não derrubar o Worker nem a API.
                _logger.LogError(ex, "[AtualizadorPrecos] Erro inesperado durante o scraping. Worker continuará normalmente.");
            }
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
