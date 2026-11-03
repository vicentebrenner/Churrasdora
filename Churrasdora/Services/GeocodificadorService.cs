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

        public GeocodificadorService(HttpClient http, CacheGeocodificacao cache, ILogger<GeocodificadorService> logger)
        {
            _http = http;
            _cache = cache;
            _logger = logger;
        }

        // Endereço curto ("Rua X, 123 - Bairro, Cidade") do ponto marcado no mapa; nulo se os serviços falharam ou não há endereço.
        // O Photon vai primeiro porque o Nominatim costuma recusar IPs de hospedagem compartilhada.
        public async Task<string?> EnderecoDoPontoAsync(double latitude, double longitude, CancellationToken cancelamento = default)
        {
            var lat = latitude.ToString("0.00000", CultureInfo.InvariantCulture);
            var lon = longitude.ToString("0.00000", CultureInfo.InvariantCulture);
            var chave = $"rev:{lat}:{lon}";
            if (_cache.TryGetValue(chave, out string? guardado) && guardado != null) return guardado;

            var endereco = await EnderecoNoPhotonAsync(lat, lon, cancelamento) ?? await EnderecoNoNominatimAsync(lat, lon, cancelamento);
            if (endereco != null) _cache.Set(chave, endereco, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(12), Size = 1 });
            return endereco;
        }

        private async Task<string?> EnderecoNoPhotonAsync(string lat, string lon, CancellationToken cancelamento)
        {
            try
            {
                using var resposta = await _http.GetAsync($"https://photon.komoot.io/reverse?lat={lat}&lon={lon}", cancelamento);
                if (!resposta.IsSuccessStatusCode) return null;

                using var documento = await JsonDocument.ParseAsync(await resposta.Content.ReadAsStreamAsync(cancelamento), cancellationToken: cancelamento);
                var lugares = documento.RootElement.GetProperty("features");
                if (lugares.GetArrayLength() == 0) return null;
                var propriedades = lugares[0].GetProperty("properties");

                var rua = Campo(propriedades, "street") ?? Campo(propriedades, "name");
                var numero = Campo(propriedades, "housenumber");
                var bairro = Campo(propriedades, "district", "locality");
                var cidade = Campo(propriedades, "city", "county");
                var principal = rua != null && numero != null ? $"{rua}, {numero}" : rua;
                var partes = new List<string>();
                if (principal != null) partes.Add(bairro != null && bairro != principal ? $"{principal} - {bairro}" : principal);
                else if (bairro != null) partes.Add(bairro);
                if (cidade != null && !partes.Contains(cidade)) partes.Add(cidade);
                return partes.Count > 0 ? string.Join(", ", partes) : null;
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TaskCanceledException || ex is JsonException || ex is InvalidOperationException || ex is KeyNotFoundException)
            {
                _logger.LogWarning(ex, "Busca reversa de endereço no Photon falhou; usando o Nominatim");
                return null;
            }
        }

        private async Task<string?> EnderecoNoNominatimAsync(string lat, string lon, CancellationToken cancelamento)
        {
            var chave = $"rev:{lat}:{lon}";
            string? guardado;

            if (!await Fila.WaitAsync(TimeSpan.FromSeconds(8), cancelamento)) return null;
            try
            {
                if (_cache.TryGetValue(chave, out guardado) && guardado != null) return guardado;

                var espera = TimeSpan.FromMilliseconds(1100) - (DateTime.UtcNow - _ultimaConsulta);
                if (espera > TimeSpan.Zero) await Task.Delay(espera, cancelamento);
                _ultimaConsulta = DateTime.UtcNow;

                using var resposta = await _http.GetAsync($"reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=pt-BR&lat={lat}&lon={lon}", cancelamento);
                if (!resposta.IsSuccessStatusCode)
                {
                    _logger.LogWarning("Nominatim reverso respondeu {Status}", (int)resposta.StatusCode);
                    return null;
                }

                using var documento = await JsonDocument.ParseAsync(await resposta.Content.ReadAsStreamAsync(cancelamento), cancellationToken: cancelamento);
                return MontarEnderecoCurto(documento.RootElement);
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TaskCanceledException || ex is JsonException || ex is InvalidOperationException || ex is KeyNotFoundException)
            {
                _logger.LogWarning(ex, "Busca reversa de endereço falhou");
                return null;
            }
            finally
            {
                Fila.Release();
            }
        }

        private static string? Campo(JsonElement objeto, params string[] nomes)
        {
            foreach (var nome in nomes)
            {
                if (objeto.TryGetProperty(nome, out var valor) && valor.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(valor.GetString()))
                    return valor.GetString();
            }
            return null;
        }

        private static string? MontarEnderecoCurto(JsonElement raiz)
        {
            if (raiz.TryGetProperty("address", out var endereco) && endereco.ValueKind == JsonValueKind.Object)
            {
                var rua = Campo(endereco, "road", "pedestrian", "footway", "path", "cycleway");
                var numero = Campo(endereco, "house_number");
                var bairro = Campo(endereco, "suburb", "neighbourhood", "quarter", "city_district");
                var cidade = Campo(endereco, "city", "town", "village", "municipality", "county");
                var nome = Campo(raiz, "name");

                var principal = rua != null ? (numero != null ? $"{rua}, {numero}" : rua) : nome;
                var partes = new List<string>();
                if (principal != null) partes.Add(bairro != null && bairro != principal ? $"{principal} - {bairro}" : principal);
                else if (bairro != null) partes.Add(bairro);
                if (cidade != null && !partes.Contains(cidade)) partes.Add(cidade);
                if (partes.Count > 0) return string.Join(", ", partes);
            }

            var completo = Campo(raiz, "display_name");
            if (completo == null) return null;
            var pedacos = completo.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
            return string.Join(", ", pedacos.Length > 3 ? pedacos[..3] : pedacos);
        }

        // Busca enquanto a pessoa digita: o Photon (OpenStreetMap) entende palavras incompletas ("porto" acha Porto Alegre); se ele falhar, cai no Nominatim.
        public async Task<List<LugarEncontrado>?> BuscarAsync(string consulta, CancellationToken cancelamento = default)
        {
            var resultado = await BuscarNoPhotonAsync(consulta, cancelamento);
            return resultado ?? await BuscarNoNominatimAsync(consulta, cancelamento);
        }

        private async Task<List<LugarEncontrado>?> BuscarNoPhotonAsync(string consulta, CancellationToken cancelamento)
        {
            var chave = "ph:" + consulta.Trim().ToLowerInvariant();
            if (_cache.TryGetValue(chave, out List<LugarEncontrado>? guardado) && guardado != null) return guardado;

            try
            {
                using var resposta = await _http.GetAsync($"https://photon.komoot.io/api/?limit=15&lat=-14.2&lon=-51.9&q={Uri.EscapeDataString(consulta)}", cancelamento);
                if (!resposta.IsSuccessStatusCode) return null;

                using var documento = await JsonDocument.ParseAsync(await resposta.Content.ReadAsStreamAsync(cancelamento), cancellationToken: cancelamento);
                var doBrasil = new List<LugarEncontrado>();
                var deFora = new List<LugarEncontrado>();
                foreach (var item in documento.RootElement.GetProperty("features").EnumerateArray())
                {
                    var coordenadas = item.GetProperty("geometry").GetProperty("coordinates");
                    var propriedades = item.GetProperty("properties");
                    var nome = NomeDoLugarPhoton(propriedades);
                    if (string.IsNullOrWhiteSpace(nome)) continue;
                    var longitude = coordenadas[0].GetDouble();
                    var latitude = coordenadas[1].GetDouble();
                    var destino = string.Equals(Campo(propriedades, "countrycode"), "BR", StringComparison.OrdinalIgnoreCase) ? doBrasil : deFora;
                    if (doBrasil.Concat(deFora).Any(l => l.Nome == nome)) continue;
                    destino.Add(new LugarEncontrado(nome.Length > 160 ? nome.Substring(0, 160) : nome, latitude, longitude));
                }

                // Resultados do Brasil primeiro (o app é em português); os de fora completam a lista.
                var lugares = doBrasil.Concat(deFora).Take(6).ToList();

                _cache.Set(chave, lugares, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(12), Size = 1 });
                return lugares;
            }
            catch (Exception ex) when (ex is HttpRequestException || ex is TaskCanceledException || ex is JsonException || ex is InvalidOperationException || ex is KeyNotFoundException)
            {
                _logger.LogWarning(ex, "Busca de lugar no Photon falhou; usando o Nominatim");
                return null;
            }
        }

        private static string? NomeDoLugarPhoton(JsonElement propriedades)
        {
            var nome = Campo(propriedades, "name");
            var rua = Campo(propriedades, "street");
            var numero = Campo(propriedades, "housenumber");
            var partes = new List<string>();
            void Adicionar(string? parte)
            {
                if (!string.IsNullOrWhiteSpace(parte) && !partes.Contains(parte)) partes.Add(parte);
            }

            Adicionar(nome ?? (rua != null && numero != null ? $"{rua}, {numero}" : rua));
            if (nome != null && rua != null) Adicionar(numero != null ? $"{rua}, {numero}" : rua);
            Adicionar(Campo(propriedades, "district"));
            Adicionar(Campo(propriedades, "city"));
            Adicionar(Campo(propriedades, "state"));
            Adicionar(Campo(propriedades, "country"));
            return partes.Count > 0 ? string.Join(", ", partes) : null;
        }

        // Nulo = o serviço externo falhou ou demorou; lista vazia = nada encontrado.
        private async Task<List<LugarEncontrado>?> BuscarNoNominatimAsync(string consulta, CancellationToken cancelamento)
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

                _cache.Set(chave, lugares, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(12), Size = 1 });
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
