using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Business.Services
{
    public record PrevisaoClima(int Temperatura, int Minima, int Maxima, int ChanceDeChuva);

    // Previsão do tempo do local e do horário do churrasco, no Open-Meteo (gratuito, uso não comercial). Chamada pelo servidor,
    // com cache. Nunca bloqueia o app: quem chama trata falha como "sem previsão".
    public class ClimaService
    {
        public const int HoraPadrao = 14;
        public const int DuracaoPadraoHoras = 4;

        // O Open-Meteo prevê 16 dias contando hoje.
        private const int JanelaDias = 15;
        private const int LimiteJanelaHoras = 24;

        private readonly HttpClient _http;
        private readonly IMemoryCache _cache;
        private readonly ILogger<ClimaService> _logger;

        public ClimaService(HttpClient http, IMemoryCache cache, ILogger<ClimaService> logger)
        {
            _http = http;
            _cache = cache;
            _logger = logger;
        }

        public static bool DataNaJanela(string? data, out DateTime dia)
        {
            dia = default;
            if (!DateTime.TryParseExact(data, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out dia)) return false;
            var hoje = DateTime.UtcNow.AddHours(-3).Date;
            return dia >= hoje && dia <= hoje.AddDays(JanelaDias);
        }

        public static int HoraDoChurrasco(string? horario) =>
            TimeSpan.TryParse(horario, CultureInfo.InvariantCulture, out var h) && h >= TimeSpan.Zero && h < TimeSpan.FromDays(1) ? h.Hours : HoraPadrao;

        // Previsao nula e Falhou falso = não há previsão para esse dia (fora da janela ou sem dados); Falhou verdadeiro = o serviço externo falhou.
        public async Task<(PrevisaoClima? Previsao, bool Falhou)> ObterAsync(double latitude, double longitude, string? data, string? horario, int? duracaoHoras, CancellationToken cancelamento = default)
        {
            if (!DataNaJanela(data, out var dia)) return (null, false);

            var horaInicial = HoraDoChurrasco(horario);
            var duracao = Math.Clamp(duracaoHoras ?? DuracaoPadraoHoras, 1, LimiteJanelaHoras);
            var lat = latitude.ToString("0.00", CultureInfo.InvariantCulture);
            var lon = longitude.ToString("0.00", CultureInfo.InvariantCulture);
            var chave = $"clima:{lat}:{lon}:{data}:{horaInicial}:{duracao}";
            if (_cache.TryGetValue(chave, out PrevisaoClima? guardada) && guardada != null) return (guardada, false);
            if (_cache.TryGetValue(chave + ":falhou", out _)) return (null, true);
            if (_cache.TryGetValue(chave + ":semdados", out _)) return (null, false);

            var ultimoDia = DateTime.UtcNow.AddHours(-3).Date.AddDays(JanelaDias);
            var diaFinal = dia.AddHours(horaInicial + duracao - 1).Date;
            if (diaFinal > ultimoDia) diaFinal = ultimoDia;

            try
            {
                var url = $"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&hourly=temperature_2m,precipitation_probability&timezone=auto"
                    + $"&start_date={dia:yyyy-MM-dd}&end_date={diaFinal:yyyy-MM-dd}";
                using var resposta = await _http.GetAsync(url, cancelamento);
                if (!resposta.IsSuccessStatusCode)
                {
                    _logger.LogWarning("Open-Meteo respondeu {Status}", (int)resposta.StatusCode);
                    _cache.Set(chave + ":falhou", true, TimeSpan.FromMinutes(2));
                    return (null, true);
                }

                using var documento = await JsonDocument.ParseAsync(await resposta.Content.ReadAsStreamAsync(cancelamento), cancellationToken: cancelamento);
                var horaria = documento.RootElement.GetProperty("hourly");
                var temperaturas = horaria.GetProperty("temperature_2m").EnumerateArray().ToList();
                var chuvas = horaria.GetProperty("precipitation_probability").EnumerateArray().ToList();

                var temperaturasNaJanela = new List<double>();
                var chuvasNaJanela = new List<int>();
                for (var i = horaInicial; i < horaInicial + duracao; i++)
                {
                    if (i < temperaturas.Count && temperaturas[i].ValueKind == JsonValueKind.Number) temperaturasNaJanela.Add(temperaturas[i].GetDouble());
                    if (i < chuvas.Count && chuvas[i].ValueKind == JsonValueKind.Number) chuvasNaJanela.Add((int)Math.Round(chuvas[i].GetDouble()));
                }

                if (temperaturasNaJanela.Count == 0)
                {
                    _cache.Set(chave + ":semdados", true, TimeSpan.FromMinutes(30));
                    return (null, false);
                }

                var previsao = new PrevisaoClima(
                    (int)Math.Round(temperaturasNaJanela.Average(), MidpointRounding.AwayFromZero),
                    (int)Math.Round(temperaturasNaJanela.Min(), MidpointRounding.AwayFromZero),
                    (int)Math.Round(temperaturasNaJanela.Max(), MidpointRounding.AwayFromZero),
                    chuvasNaJanela.Count > 0 ? chuvasNaJanela.Max() : 0);
                _cache.Set(chave, previsao, TimeSpan.FromHours(3));
                return (previsao, false);
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TaskCanceledException || ex is JsonException || ex is InvalidOperationException || ex is KeyNotFoundException)
            {
                if (cancelamento.IsCancellationRequested) return (null, false);
                _logger.LogWarning(ex, "Previsão do tempo falhou");
                _cache.Set(chave + ":falhou", true, TimeSpan.FromMinutes(2));
                return (null, true);
            }
        }
    }
}
