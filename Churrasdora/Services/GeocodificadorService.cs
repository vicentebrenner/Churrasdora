using System;
using System.Collections.Generic;
using System.Globalization;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Business.Services
{
    public record LugarEncontrado(string Nome, double Latitude, double Longitude);

    // Busca de endereço/lugar para o mapa do churrasco, no Nominatim do OpenStreetMap. Chamada pelo servidor (esconde o IP
    // do usuário), com cache e no máximo 1 consulta por segundo, que é o limite da política de uso do Nominatim.
    public class GeocodificadorService
    {
        private static readonly SemaphoreSlim Fila = new SemaphoreSlim(1, 1);
        private static DateTime _ultimaConsulta = DateTime.MinValue;

        private readonly HttpClient _http;
        private readonly IMemoryCache _cache;
        private readonly ILogger<GeocodificadorService> _logger;

        public GeocodificadorService(HttpClient http, IMemoryCache cache, ILogger<GeocodificadorService> logger)
        {
            _http = http;
            _cache = cache;
            _logger = logger;
        }

        // Nulo = o serviço externo falhou ou demorou; lista vazia = nada encontrado.
        public async Task<List<LugarEncontrado>?> BuscarAsync(string consulta, CancellationToken cancelamento = default)
        {
            var chave = "geo:" + consulta.Trim().ToLowerInvariant();
            if (_cache.TryGetValue(chave, out List<LugarEncontrado>? guardado) && guardado != null) return guardado;

            if (!await Fila.WaitAsync(TimeSpan.FromSeconds(8), cancelamento)) return null;
            try
            {
                if (_cache.TryGetValue(chave, out guardado) && guardado != null) return guardado;

                var espera = TimeSpan.FromMilliseconds(1100) - (DateTime.UtcNow - _ultimaConsulta);
                if (espera > TimeSpan.Zero) await Task.Delay(espera, cancelamento);
                _ultimaConsulta = DateTime.UtcNow;

                using var resposta = await _http.GetAsync($"search?format=jsonv2&limit=5&accept-language=pt-BR&q={Uri.EscapeDataString(consulta)}", cancelamento);
                if (!resposta.IsSuccessStatusCode) return null;

                using var documento = await JsonDocument.ParseAsync(await resposta.Content.ReadAsStreamAsync(cancelamento), cancellationToken: cancelamento);
                var lugares = new List<LugarEncontrado>();
                foreach (var item in documento.RootElement.EnumerateArray())
                {
                    var nome = item.GetProperty("display_name").GetString();
                    if (string.IsNullOrWhiteSpace(nome)) continue;
                    if (!double.TryParse(item.GetProperty("lat").GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var latitude)) continue;
                    if (!double.TryParse(item.GetProperty("lon").GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var longitude)) continue;
                    lugares.Add(new LugarEncontrado(nome.Length > 160 ? nome.Substring(0, 160) : nome, latitude, longitude));
                }

                _cache.Set(chave, lugares, TimeSpan.FromHours(12));
                return lugares;
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TaskCanceledException || ex is JsonException || ex is InvalidOperationException || ex is KeyNotFoundException)
            {
                _logger.LogWarning(ex, "Busca de lugar no mapa falhou");
                return null;
            }
            finally
            {
                Fila.Release();
            }
        }
    }
}
