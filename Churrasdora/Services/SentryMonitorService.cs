using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Business.Services
{
    /// <summary>
    /// Busca as últimas issues (erros) do Sentry via API REST, pra exibir direto no Monitor
    /// do painel admin — evita ter que abrir o site do Sentry pra saber se algo quebrou.
    ///
    /// Requer 3 variáveis de ambiente opcionais: Sentry:AuthToken (token com escopo
    /// "project:read", criado em sentry.io/settings/account/api/auth-tokens/),
    /// Sentry:Organization e Sentry:Project (slugs visíveis na URL do projeto no Sentry).
    /// Se não configuradas, a seção simplesmente aparece como "não configurado" — não é
    /// obrigatório pro resto do app funcionar (mesmo espírito do Sentry:Dsn opcional).
    /// </summary>
    public class SentryMonitorService
    {
        private readonly HttpClient _httpClient;
        private readonly IConfiguration _configuration;
        private readonly ILogger<SentryMonitorService> _logger;
        private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

        public SentryMonitorService(HttpClient httpClient, IConfiguration configuration, ILogger<SentryMonitorService> logger)
        {
            _httpClient = httpClient;
            _configuration = configuration;
            _logger = logger;
        }

        public async Task<SentryMonitorResultado> ObterIssuesRecentesAsync()
        {
            var token = _configuration["Sentry:AuthToken"];
            var organizacao = _configuration["Sentry:Organization"];
            var projeto = _configuration["Sentry:Project"];

            if (string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(organizacao) || string.IsNullOrWhiteSpace(projeto))
            {
                return new SentryMonitorResultado { Configurado = false };
            }

            try
            {
                // Contas Sentry mais novas ficam num host próprio (ex: "churrasdora.sentry.io"),
                // não no domínio genérico "sentry.io" — usar o domínio errado aqui dá 403.
                var url = $"https://{organizacao}.sentry.io/api/0/projects/{organizacao}/{projeto}/issues/?query=is:unresolved&statsPeriod=24h&sort=freq&limit=10";
                using var request = new HttpRequestMessage(HttpMethod.Get, url);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

                var response = await _httpClient.SendAsync(request);
                if (!response.IsSuccessStatusCode)
                {
                    var corpo = await response.Content.ReadAsStringAsync();
                    _logger.LogWarning("Sentry API retornou {Status} ao buscar issues: {Corpo}", response.StatusCode, corpo);
                    var detalhe = corpo.Length > 200 ? corpo[..200] : corpo;
                    return new SentryMonitorResultado { Configurado = true, Erro = $"Sentry retornou HTTP {(int)response.StatusCode}: {detalhe}" };
                }

                var issues = await response.Content.ReadFromJsonAsync<List<SentryIssueDto>>(JsonOptions) ?? new List<SentryIssueDto>();

                return new SentryMonitorResultado
                {
                    Configurado = true,
                    Issues = issues.ConvertAll(i => new SentryIssueResumo
                    {
                        Titulo = i.Title ?? "(sem título)",
                        Culprit = i.Culprit,
                        Nivel = i.Level ?? "error",
                        Ocorrencias = int.TryParse(i.Count, out var c) ? c : 0,
                        UltimaOcorrencia = i.LastSeen,
                        Link = i.Permalink
                    })
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao consultar a API do Sentry");
                return new SentryMonitorResultado { Configurado = true, Erro = "Não foi possível consultar o Sentry (ver logs)." };
            }
        }

        private class SentryIssueDto
        {
            public string? Title { get; set; }
            public string? Culprit { get; set; }
            public string? Level { get; set; }
            public string? Count { get; set; }
            public DateTime? LastSeen { get; set; }
            public string? Permalink { get; set; }
        }
    }

    public class SentryMonitorResultado
    {
        public bool Configurado { get; set; }
        public string? Erro { get; set; }
        public List<SentryIssueResumo> Issues { get; set; } = new();
    }

    public class SentryIssueResumo
    {
        public string Titulo { get; set; } = string.Empty;
        public string? Culprit { get; set; }
        public string Nivel { get; set; } = string.Empty;
        public int Ocorrencias { get; set; }
        public DateTime? UltimaOcorrencia { get; set; }
        public string? Link { get; set; }
    }
}
