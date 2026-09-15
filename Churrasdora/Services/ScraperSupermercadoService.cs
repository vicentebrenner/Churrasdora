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
    /// Coleta preços via APIs de busca VTEX de supermercados (JSON, sem precisar de JS rendering).
    ///
    /// Carrefour e Pão de Açúcar (fontes originais) passaram a bloquear/mudar de endpoint
    /// (403/503/404 vindos do IP do Render) — trocados por Atacadão, Zaffari e Super Muffato,
    /// que usam o mesmo formato VTEX.
    ///
    /// Consulta todas as fontes e junta as amostras (filtro IQR abaixo reduz o impacto de uma
    /// loja com match ruim). Em falha total, mantém os preços já salvos no banco.
    /// </summary>
    public class ScraperSupermercadoService
    {
        private readonly HttpClient _httpClient;
        private readonly IPrecoProdutoRepository _precoProdutoRepository;
        private readonly ILogger<ScraperSupermercadoService> _logger;

        // Trava estática (o serviço é Scoped, uma instância nova por execução) contra rodadas
        // simultâneas: cron público e botão manual do admin chamam ExecutarScraping via Task.Run
        // fire-and-forget sem esperar a rodada anterior (~45-60s) terminar — sem a trava, duas
        // chamadas próximas duplicariam requisições e poderiam salvar preços fora de ordem.
        private static int _execucaoEmAndamento = 0;

        // Mapeamento: NomeProduto (chave do sistema) → (termo de busca, categoria)
        private static readonly Dictionary<string, (string TermoBusca, string Categoria)> ProdutosParaBuscar = new()
        {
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

            ["Costelinha"]      = ("costelinha suina kg", "Suino"),
            ["Lombo"]           = ("lombo suino kg", "Suino"),
            ["PicanhaSuina"]    = ("picanha suina kg", "Suino"),
            ["FileMignonSuino"] = ("file mignon suino kg", "Suino"),
            ["Pernil"]          = ("pernil suino kg", "Suino"),
            ["Barriga"]         = ("barriga suina kg", "Suino"),
            ["CopaLombo"]       = ("copa lombo suino kg", "Suino"),

            ["Coxa"]         = ("coxa frango kg", "Frango"),
            ["Sobrecoxa"]    = ("sobrecoxa frango kg", "Frango"),
            ["Peito"]        = ("peito frango kg", "Frango"),
            ["Tulipa"]       = ("tulipa frango kg", "Frango"),
            ["Asa"]          = ("asa de frango kg", "Frango"),
            ["CoxinhaDaAsa"] = ("coxinha da asa frango kg", "Frango"),
            ["FileDePeito"]  = ("file de peito de frango kg", "Frango"),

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
            // "5kg" (não "kg" solto) de propósito: arroz nunca é vendido a granel, só em pacotes
            // fechados. "arroz kg" casava tanto pacotes de 1kg (~R$4) quanto de 5kg (~R$19, preço
            // do pacote INTEIRO, não por kg) e até ração de cachorro — a média saía sem sentido
            // (~R$19,50 tratado como se fosse preço por kg). "arroz 5kg" trava no tamanho de pacote
            // mais comum, com preço consistente entre as fontes (~R$17-20/pacote).
            ["Arroz"]        = ("arroz 5kg", "Petisco"),
            // Preço à parte pro pacote pequeno, usado pra churrascos menores (evita recomendar um
            // pacote de 5kg pra 3 pessoas). "arroz 3kg" não é um tamanho real vendido no mercado
            // (testado: só casa ração de gato) — 1kg é o tamanho pequeno de verdade. "arroz 1kg"
            // sozinho casava ração de cachorro ("Frango e Arroz 1kg", ~R$35 - 7x o preço real);
            // "arroz branco 1kg" evita a maior parte disso (ainda casa algum pacote de 5kg por
            // relevância nas 3 fontes, resíduo aceitável perto do problema que resolveu).
            ["Arroz1kg"]     = ("arroz branco 1kg", "Petisco"),

            // "carvao churrasco Xkg" casava com "Churrasqueira" (grelha, R$150-300) por causa da
            // palavra "churrasco" — inflava a média pra ~R$99 num saco que custa ~R$20-24 de
            // verdade (visto em produção). "carvao vegetal Xkg" evita esse casamento errado.
            ["Carvão"] = ("carvao vegetal 5kg", "Outros"),
            // Mesma ideia do arroz: pacote pequeno pra churrascos menores. Diferente do arroz,
            // carvão de 3kg é um tamanho real e comum (testado, preços consistentes ~R$20-24).
            ["Carvao3kg"] = ("carvao vegetal 3kg", "Outros"),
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
        /// Consulta todas as fontes (não para na primeira que responder) — uma loja com match
        /// ruim tende a virar outlier e ser descartada por CalcularMediaFiltrada, em vez de
        /// definir sozinha o preço salvo.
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

        // Palavras que sinalizam um produto de categoria/unidade diferente da pretendida, vistas
        // poluindo buscas de verdade (ft= da VTEX é por relevância, não por frase exata — ex:
        // "sal grosso kg" também retornava "Salame..." e "Sal Rosa do Himalaia"). Genéricas o
        // bastante pra não arriscar excluir um match legítimo de outro item.
        private static readonly string[] PalavrasExcluidas = new[]
        {
            "ração",          // ex: "Ração para Cães...Arroz 1kg" poluindo busca de arroz
            "churrasqueira",  // grelha/equipamento, não o carvão em si
            "salame",         // embutido diferente, poluía busca de sal grosso
            "provolone",      // queijo diferente, poluía busca de queijo coalho
            "himalaia",       // sal gourmet, poluía busca de sal grosso comum
            "parrilla",       // linha de sal temperado diferente do sal grosso comum
            "molho",          // ex: molho barbecue poluindo busca de maionese
            "preço por quilo", // sinaliza produto vendido por kg na peça, não pacote fechado
        };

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
                        var nomeProduto = item.TryGetProperty("productName", out var nomeEl) ? nomeEl.GetString() ?? "" : "";
                        var nomeLower = nomeProduto.ToLowerInvariant();
                        if (PalavrasExcluidas.Any(p => nomeLower.Contains(p)))
                            continue;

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
        /// Remove outliers extremos com IQR (Interquartile Range: valores abaixo de Q1 - 1.5*IQR
        /// ou acima de Q3 + 1.5*IQR) e retorna a MEDIANA do que sobrar (não a média).
        ///
        /// Por quê mediana: a busca da VTEX é por relevância, não frase exata, e frequentemente
        /// devolve um produto de categoria/tamanho diferente do pretendido MISTURADO com os
        /// produtos certos (ex: "queijo coalho kg" traz tanto pacotes pequenos de ~R$20 quanto
        /// peças inteiras de ~R$80-100 vendidas por kg — visto direto na API, não é um caso
        /// isolado). Esses matches errados quase sempre ficam OK a média-alta pra virar outlier
        /// do IQR (que só pega valores muito distantes do grosso da distribuição), mas continuam
        /// puxando a MÉDIA pra cima. A mediana ignora esse puxão desde que os matches errados
        /// sejam menos da metade da amostra. Com menos de 4 amostras, usa média simples (mediana
        /// de poucos pontos não é confiável).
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
            if (filtrados.Count == 0)
                filtrados = ordenados;

            int meio = filtrados.Count / 2;
            return filtrados.Count % 2 == 0
                ? (filtrados[meio - 1] + filtrados[meio]) / 2m
                : filtrados[meio];
        }
    }
}
