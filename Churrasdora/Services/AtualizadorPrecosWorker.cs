using System;
using System.Threading;
using System.Threading.Tasks;
using Churrasdora.Business.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Services
{
    /// <summary>
    /// Background Service que executa o scraping de preços uma vez por dia às 03:00 (horário UTC).
    /// 
    /// Comportamento:
    /// - Ao iniciar: aguarda 30 segundos (para o banco e migrations estarem prontos) e faz o primeiro scraping.
    /// - Após o primeiro scraping: calcula quanto tempo falta para as 03:00 do dia seguinte e aguarda.
    /// - Repete o ciclo indefinidamente, sem bloquear a API principal.
    /// 
    /// Usa IServiceScopeFactory para criar um scope por execução, pois ScraperSupermercadoService
    /// e seu repositório são Scoped (dependem do DbContext, que é Scoped).
    /// </summary>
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

            // Aguarda 30 segundos na inicialização para garantir que as migrations já foram aplicadas
            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);

            while (!stoppingToken.IsCancellationRequested)
            {
                // Executa o scraping dentro de um scope isolado
                await ExecutarScrapingComScope(stoppingToken);

                if (stoppingToken.IsCancellationRequested) break;

                // Calcula o delay até a próxima execução às HorarioExecucao (03:00 UTC)
                TimeSpan delay = CalcularDelayAteProximaExecucao();
                _logger.LogInformation("[AtualizadorPrecos] Próximo scraping agendado em {Horas:F1} horas ({ProximaExecucao:dd/MM/yyyy HH:mm} UTC)",
                    delay.TotalHours,
                    DateTime.UtcNow.Add(delay));

                await Task.Delay(delay, stoppingToken);
            }

            _logger.LogInformation("[AtualizadorPrecos] Worker encerrado.");
        }

        /// <summary>
        /// Executa o ScraperSupermercadoService dentro de um IServiceScope isolado.
        /// Isso é necessário porque o scraper depende de serviços Scoped (DbContext).
        /// </summary>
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
                // Captura qualquer exceção não tratada para não derrubar o Worker nem a API
                _logger.LogError(ex, "[AtualizadorPrecos] Erro inesperado durante o scraping. Worker continuará normalmente.");
            }
        }

        /// <summary>
        /// Calcula quanto tempo falta para o próximo HorarioExecucao (03:00 UTC).
        /// Se já passou das 03:00 hoje, agenda para amanhã às 03:00.
        /// Garante um mínimo de 1 minuto de delay para evitar loops rápidos.
        /// </summary>
        private TimeSpan CalcularDelayAteProximaExecucao()
        {
            DateTime agora = DateTime.UtcNow;
            DateTime proximaExecucao = agora.Date.Add(HorarioExecucao);

            // Se o horário de hoje já passou, agenda para amanhã
            if (agora >= proximaExecucao)
                proximaExecucao = proximaExecucao.AddDays(1);

            TimeSpan delay = proximaExecucao - agora;

            // Segurança: nunca esperar menos de 1 minuto (evita loop acidental)
            return delay < TimeSpan.FromMinutes(1) ? TimeSpan.FromHours(24) : delay;
        }
    }
}
