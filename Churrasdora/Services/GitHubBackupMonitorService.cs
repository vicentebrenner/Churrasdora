using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Business.Services
{
    public class GitHubBackupMonitorService
    {
        private readonly HttpClient _httpClient;
        private readonly IConfiguration _configuration;
        private readonly ILogger<GitHubBackupMonitorService> _logger;

        // O backup roda em um repositório privado, separado do código.
        private const string RepositorioPadrao = "vicentebrenner/Churrasdora";
        private const string WorkflowFile = "backup-supabase.yml";
        private const string Branch = "main";

        public GitHubBackupMonitorService(HttpClient httpClient, IConfiguration configuration, ILogger<GitHubBackupMonitorService> logger)
        {
            _httpClient = httpClient;
            _configuration = configuration;
            _logger = logger;
        }

        private string Repositorio => _configuration["GitHub:BackupRepository"] is { Length: > 0 } repo ? repo : RepositorioPadrao;

        public async Task<BackupMonitorResultado> ObterStatusUltimoBackupAsync()
        {
            var token = _configuration["GitHub:Token"];
            if (string.IsNullOrWhiteSpace(token))
            {
                return new BackupMonitorResultado { Configurado = false };
            }

            try
            {
                var url = $"https://api.github.com/repos/{Repositorio}/actions/workflows/{WorkflowFile}/runs?per_page=1";
                using var request = new HttpRequestMessage(HttpMethod.Get, url);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                // A API do GitHub exige um User-Agent em toda requisição, senão recusa com 403.
                request.Headers.UserAgent.ParseAdd("Churrasdora-Admin-Monitor");
                request.Headers.Accept.ParseAdd("application/vnd.github+json");

                var response = await _httpClient.SendAsync(request);
                if (!response.IsSuccessStatusCode)
                {
                    var corpo = await response.Content.ReadAsStringAsync();
                    _logger.LogWarning("GitHub Actions API retornou {Status} ao buscar runs do backup: {Corpo}", response.StatusCode, corpo);
                    var detalhe = corpo.Length > 200 ? corpo[..200] : corpo;
                    return new BackupMonitorResultado { Configurado = true, Erro = $"GitHub retornou HTTP {(int)response.StatusCode}: {detalhe}" };
                }

                var json = await response.Content.ReadFromJsonAsync<JsonElement>();
                if (!json.TryGetProperty("workflow_runs", out var runs) || runs.GetArrayLength() == 0)
                {
                    return new BackupMonitorResultado { Configurado = true };
                }

                var run = runs[0];
                var statusExecucao = run.GetProperty("status").GetString(); // queued | in_progress | completed
                var conclusao = run.TryGetProperty("conclusion", out var c) ? c.GetString() : null; // success | failure | cancelled | timed_out | null
                var criadoEm = run.GetProperty("created_at").GetDateTime();
                var link = run.TryGetProperty("html_url", out var l) ? l.GetString() : null;

                return new BackupMonitorResultado
                {
                    Configurado = true,
                    StatusExecucao = statusExecucao,
                    Conclusao = conclusao,
                    UltimaExecucao = criadoEm,
                    Link = link
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao consultar a API do GitHub Actions");
                return new BackupMonitorResultado { Configurado = true, Erro = "Não foi possível consultar o GitHub Actions (ver logs)." };
            }
        }

        public async Task<string?> DispararBackupManualAsync()
        {
            var token = _configuration["GitHub:Token"];
            if (string.IsNullOrWhiteSpace(token))
            {
                return "GitHub:Token não configurado.";
            }

            try
            {
                var url = $"https://api.github.com/repos/{Repositorio}/actions/workflows/{WorkflowFile}/dispatches";
                using var request = new HttpRequestMessage(HttpMethod.Post, url);
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                request.Headers.UserAgent.ParseAdd("Churrasdora-Admin-Monitor");
                request.Headers.Accept.ParseAdd("application/vnd.github+json");
                request.Content = new StringContent($$"""{"ref":"{{Branch}}"}""", Encoding.UTF8, "application/json");

                var response = await _httpClient.SendAsync(request);
                if (response.IsSuccessStatusCode)
                {
                    return null;
                }

                var corpo = await response.Content.ReadAsStringAsync();
                _logger.LogWarning("GitHub Actions API retornou {Status} ao disparar backup manual: {Corpo}", response.StatusCode, corpo);
                var detalhe = corpo.Length > 200 ? corpo[..200] : corpo;
                return $"GitHub retornou HTTP {(int)response.StatusCode}: {detalhe}";
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao disparar backup manual via GitHub Actions");
                return "Não foi possível disparar o backup (ver logs).";
            }
        }
    }

    public class BackupMonitorResultado
    {
        public bool Configurado { get; set; }
        public string? Erro { get; set; }
        public string? StatusExecucao { get; set; }
        public string? Conclusao { get; set; }
        public DateTime? UltimaExecucao { get; set; }
        public string? Link { get; set; }
    }
}
