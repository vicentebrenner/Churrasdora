using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.Extensions.Logging;

namespace Churrasdora.Business.Services
{
    /// <summary>
    /// Serviço responsável por coletar preços de produtos de churrasco através das APIs
    /// de busca (VTEX) de redes de supermercado (resposta JSON, sem necessidade de JS rendering).
    ///
    /// Nota: Carrefour e Pão de Açúcar (fontes originais) passaram a bloquear/mudar de endpoint
    /// (403/503/404 vindos do IP do Render — ver diagnóstico via logs). Trocado para Atacadão,
    /// Zaffari e Super Muffato, que respondem normalmente e usam o mesmo formato VTEX.
    ///
    /// Estratégia de robustez:
    /// - Consulta todas as fontes e junta as amostras (o filtro de outliers abaixo reduz o
    ///   impacto de uma loja com match ruim, em vez de depender de uma fonte só).
    /// - Em caso de falha total, registra o erro no log e NÃO sobrescreve os preços existentes no banco.
    /// - Aplica filtro IQR (Interquartile Range) para remover outliers antes de calcular a média.
    /// </summary>
    public class ScraperSupermercadoService
    {
        private readonly HttpClient _httpClient;
        private readonly IPrecoProdutoRepository _precoProdutoRepository;
        private readonly ILogger<ScraperSupermercadoService> _logger;

        // Trava estática (o serviço é registrado como Scoped, uma instância nova por requisição/
        // execução) contra rodadas simultâneas: o cron público (/api/cron/scrape) e o botão manual
        // do Super Admin (scraper/forcar) chamam ExecutarScraping em Task.Run "fire-and-forget" sem
        // aguardar a rodada anterior terminar (~45-60s), então duas chamadas próximas rodariam ao
        // mesmo tempo, duplicando requisições aos supermercados e podendo salvar preços de rodadas
        // diferentes fora de ordem.
        private static int _execucaoEmAndamento = 0;

        // Mapeamento: NomeProduto (chave do sistema) → (termo de busca, categoria)
        private static readonly Dictionary<string, (string TermoBusca, string Categoria)> ProdutosParaBuscar = new()
        {
            // Bovinos
            ["Picanha"]     = ("picanha bovina kg", "Bovino"),
            ["Costela"]     = ("costela bovina kg", "Bovino"),
            ["Fraldinha"]   = ("fraldinha bovina kg", "Bovino"),
            ["Alcatra"]     = ("alcatra bovina kg", "Bovino"),
            ["ContraFile"]  = ("contra file bovino kg", "Bovino"),
            ["Maminha"]     = ("maminha bovina kg", "Bovino"),
            ["Entrecot"]    = ("entrecot bovino kg", "Bovino"),
            ["Chuleta"]     = ("chuleta bovina kg", "Bovino"),
            ["Cupim"]       = ("cupim bovino kg", "Bovino"),
            ["FileMignon"]  = ("file mignon bovino kg", "Bovino"),
            ["Vazio"]       = ("vazio bovino kg", "Bovino"),
            ["Matambre"]    = ("matambre bovino kg", "Bovino"),

            // Suínos
            ["Costelinha"]      = ("costelinha suina kg", "Suino"),
            ["Lombo"]           = ("lombo suino kg", "Suino"),
            ["PicanhaSuina"]    = ("picanha suina kg", "Suino"),
            ["FileMignonSuino"] = ("file mignon suino kg", "Suino"),
            ["Pernil"]          = ("pernil suino kg", "Suino"),
            ["Barriga"]         = ("barriga suina kg", "Suino"),
            ["CopaLombo"]       = ("copa lombo suino kg", "Suino"),

            // Frango
            ["Coxa"]         = ("coxa frango kg", "Frango"),
            ["Sobrecoxa"]    = ("sobrecoxa frango kg", "Frango"),
            ["Peito"]        = ("peito frango kg", "Frango"),
            ["Tulipa"]       = ("tulipa frango kg", "Frango"),
            ["Asa"]          = ("asa de frango kg", "Frango"),
            ["CoxinhaDaAsa"] = ("coxinha da asa frango kg", "Frango"),
            ["FileDePeito"]  = ("file de peito de frango kg", "Frango"),

            // Petiscos e outros
            ["Coracaozinho"] = ("coracao frango kg", "Petisco"),
            ["Linguica"]     = ("linguica churrasco kg", "Petisco"),
            ["Salsichao"]    = ("salsichao kg", "Petisco"),
            ["QueijoCoalho"] = ("queijo coalho kg", "Petisco"),
            ["PaoDeAlho"]    = ("pao de alho pacote", "Petisco"),
            ["Farofa"]       = ("farofa pronta pacote", "Petisco"),
            ["Maionese"]     = ("maionese pote", "Petisco"),
            ["Vinagrete"]    = ("vinagrete pronto", "Petisco"),
            ["SalGrosso"]    = ("sal grosso kg", "Petisco"),
            ["BatataAssada"] = ("batata kg", "Petisco"),
            ["AbacaxiAssado"] = ("abacaxi unidade", "Petisco"),

            // Outros
            ["Carvão"] = ("carvao churrasco 5kg", "Outros"),
        };

        public ScraperSupermercadoService(
            HttpClient httpClient,
            IPrecoProdutoRepository precoProdutoRepository,
            ILogger<ScraperSupermercadoService> logger)
        {
            _httpClient = httpClient;
            _precoProdutoRepository = precoProdutoRepository;
            _logger = logger;

            // Headers para simular navegador e evitar bloqueios simples por User-Agent
            _httpClient.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36");
            _httpClient.DefaultRequestHeaders.TryAddWithoutValidation("Accept", "application/json");
            _httpClient.Timeout = TimeSpan.FromSeconds(30);
        }

        /// <summary>
        /// Ponto de entrada principal: executa o scraping de todos os produtos mapeados,
        /// calcula médias filtradas e salva no banco.
        /// </summary>
        public async Task ExecutarScraping()
        {
            if (Interlocked.CompareExchange(ref _execucaoEmAndamento, 1, 0) != 0)
            {
                _logger.LogWarning("[Scraper] Chamada ignorada: já existe uma rodada de scraping em andamento.");
                return;
            }

            try
            {
                _logger.LogInformation("[Scraper] === Iniciando rotina de atualização de preços ===");
                var precosColetados = new List<PrecoProduto>();
                int sucessos = 0, falhas = 0;

                foreach (var (nomeProduto, (termoBusca, categoria)) in ProdutosParaBuscar)
                {
                    try
                    {
                        var precos = await BuscarPrecos(termoBusca);
                        if (precos.Count == 0)
                        {
                            _logger.LogWarning("[Scraper] Nenhum preço encontrado para '{Produto}' (busca: '{Busca}')", nomeProduto, termoBusca);
                            falhas++;
                            continue;
                        }

                        decimal mediaFiltrada = CalcularMediaFiltrada(precos);
                        if (mediaFiltrada <= 0)
                        {
                            _logger.LogWarning("[Scraper] Média inválida para '{Produto}': {Media}", nomeProduto, mediaFiltrada);
                            falhas++;
                            continue;
                        }

                        precosColetados.Add(new PrecoProduto
                        {
                            NomeProduto = nomeProduto,
                            Categoria = categoria,
                            ValorPorKg = mediaFiltrada,
                            DataAtualizacao = DateTime.UtcNow
                        });

                        _logger.LogInformation("[Scraper] {Produto} → R$ {Media:F2}/kg ({Qtd} amostras)", nomeProduto, mediaFiltrada, precos.Count);
                        sucessos++;

                        // Delay respeitoso entre requisições para não sobrecarregar o servidor
                        await Task.Delay(TimeSpan.FromSeconds(1.5));
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "[Scraper] Erro ao buscar preço de '{Produto}'", nomeProduto);
                        falhas++;
                    }
                }

                if (precosColetados.Count > 0)
                {
                    await _precoProdutoRepository.SalvarOuAtualizar(precosColetados);
                    _logger.LogInformation("[Scraper] === Concluído: {Sucessos} produtos salvos, {Falhas} falhas ===", sucessos, falhas);
                }
                else
                {
                    _logger.LogError("[Scraper] === Scraping falhou completamente: nenhum preço foi salvo. Preços anteriores mantidos no banco. ===");
                }
            }
            finally
            {
                Interlocked.Exchange(ref _execucaoEmAndamento, 0);
            }
        }

        /// <summary>
        /// Busca preços via APIs JSON (VTEX) de supermercados.
        /// Consulta todas as fontes (em vez de parar na primeira que responder) e junta as
        /// amostras — uma busca com match ruim numa loja (ex: termo genérico que casa com
        /// produto errado) tende a virar outlier e ser descartada por CalcularMediaFiltrada,
        /// em vez de definir sozinha o preço salvo.
        /// </summary>
        private async Task<List<decimal>> BuscarPrecos(string termoBusca)
        {
            var precos = new List<decimal>();
            var termoCodificado = Uri.EscapeDataString(termoBusca);

            var fontes = new (string Nome, string Url)[]
            {
                ("Zaffari", $"https://www.zaffari.com.br/api/catalog_system/pub/products/search?ft={termoCodificado}&_from=0&_to=9"),
                ("Atacadão", $"https://www.atacadao.com.br/io/api/catalog_system/pub/products/search?ft={termoCodificado}&_from=0&_to=9"),
                ("Super Muffato", $"https://www.supermuffato.com.br/api/catalog_system/pub/products/search?ft={termoCodificado}&_from=0&_to=9"),
            };

            foreach (var (nomeFonte, url) in fontes)
            {
                try
                {
                    var response = await _httpClient.GetAsync(url);
                    if (response.IsSuccessStatusCode)
                    {
                        var json = await response.Content.ReadAsStringAsync();
                        ExtrairPrecosDaRespostaVtex(json, precos);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogDebug(ex, "[Scraper] API {Fonte} falhou para '{Busca}'", nomeFonte, termoBusca);
                }
            }

            return precos;
        }

        /// <summary>Extrai preços do JSON padrão VTEX (múltiplas lojas usam o mesmo formato).</summary>
        private void ExtrairPrecosDaRespostaVtex(string json, List<decimal> precos)
        {
            try
            {
                using var doc = JsonDocument.Parse(json);
                var root = doc.RootElement;

                // Suporta tanto array raiz quanto objeto com propriedade "products"
                JsonElement produtos;
                if (root.ValueKind == JsonValueKind.Array)
                    produtos = root;
                else if (root.TryGetProperty("products", out produtos) == false)
                    return;

                foreach (var item in produtos.EnumerateArray())
                {
                    try
                    {
                        if (item.TryGetProperty("items", out var itens))
                        {
                            foreach (var sku in itens.EnumerateArray())
                            {
                                if (sku.TryGetProperty("sellers", out var sellers))
                                {
                                    foreach (var seller in sellers.EnumerateArray())
                                    {
                                        if (seller.TryGetProperty("commertialOffer", out var oferta) &&
                                            oferta.TryGetProperty("Price", out var priceEl))
                                        {
                                            decimal price = priceEl.GetDecimal();
                                            if (price > 0.5m && price < 2000m)
                                                precos.Add(price);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    catch { /* Ignora itens malformados */ }
                }
            }
            catch { /* JSON inválido ou estrutura inesperada */ }
        }

        /// <summary>
        /// Calcula a média dos preços após remover outliers usando o método IQR
        /// (Interquartile Range). Remove valores abaixo de Q1 - 1.5*IQR e acima de Q3 + 1.5*IQR.
        /// Com menos de 4 amostras, usa média simples.
        /// </summary>
        private static decimal CalcularMediaFiltrada(List<decimal> precos)
        {
            if (precos.Count == 0) return 0;
            if (precos.Count <= 3) return precos.Average();

            var ordenados = precos.OrderBy(p => p).ToList();
            int n = ordenados.Count;

            decimal q1 = ordenados[n / 4];
            decimal q3 = ordenados[(3 * n) / 4];
            decimal iqr = q3 - q1;

            decimal limiteInferior = q1 - 1.5m * iqr;
            decimal limiteSuperior = q3 + 1.5m * iqr;

            var filtrados = ordenados.Where(p => p >= limiteInferior && p <= limiteSuperior).ToList();

            return filtrados.Count > 0 ? filtrados.Average() : precos.Average();
        }
    }
}
