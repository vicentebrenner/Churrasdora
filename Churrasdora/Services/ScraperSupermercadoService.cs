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
    public class ScraperSupermercadoService
    {
        private readonly HttpClient _httpClient;
        private readonly IPrecoProdutoRepository _precoProdutoRepository;
        private readonly ILogger<ScraperSupermercadoService> _logger;

        // Trava contra rodadas simultâneas: cron e botão admin chamam via Task.Run fire-and-forget,
        // sem esperar a rodada anterior terminar (serviço é Scoped, por isso a trava é estática).
        private static int _execucaoEmAndamento = 0;

        // vendidoPorKg=true: preço normalizado por peso quando o nome do produto traz um peso de
        // pacote (a VTEX mistura granel com pacote fechado multi-kg no mesmo resultado de busca).
        // false: preço já é do pacote/unidade inteiro, nunca normalizar por peso.
        private static readonly Dictionary<string, (string TermoBusca, string Categoria, bool VendidoPorKg)> ProdutosParaBuscar = new()
        {
            ["Picanha"]     = ("picanha bovina kg", "Bovino", true),
            ["Costela"]     = ("costela bovina kg", "Bovino", true),
            ["Fraldinha"]   = ("fraldinha bovina kg", "Bovino", true),
            ["Alcatra"]     = ("alcatra bovina kg", "Bovino", true),
            ["ContraFile"]  = ("contrafile bovino kg", "Bovino", true), // sem espaço: "contra file" casava com Filé Mignon
            ["Maminha"]     = ("maminha bovina kg", "Bovino", true),
            ["Entrecot"]    = ("entrecot bovino kg", "Bovino", true),
            ["Chuleta"]     = ("chuleta bovina kg", "Bovino", true),
            ["Cupim"]       = ("cupim bovino kg", "Bovino", true),
            ["FileMignon"]  = ("file mignon bovino kg", "Bovino", true),
            ["Vazio"]       = ("vazio bovino kg", "Bovino", true),
            ["Matambre"]    = ("matambre bovina kg", "Bovino", true), // produto real da Zaffari usa "Bovina" (concorda com "costela", não com "matambre")
            ["CoxaoMole"]   = ("coxao mole bovino kg", "Bovino", true),
            ["CoxaoDuro"]   = ("coxao duro kg", "Bovino", true), // sem "bovino": Atacadão vende como "Carne Bovina Coxão Duro"
            ["Patinho"]     = ("patinho bovino kg", "Bovino", true),
            ["BifeAncho"]   = ("bife ancho bovino kg", "Bovino", true),
            ["BifeChorizo"] = ("bife chorizo bovino kg", "Bovino", true),
            ["Peixinho"] = ("peixinho bovino kg", "Bovino", true),
            ["PaletaBovina"] = ("paleta bovina kg", "Bovino", true),
            // LinguaBovina sem entrada aqui de propósito (removida da tela, enum mantido).

            ["CostelaDeCordeiro"] = ("costela de cordeiro", "Cordeiro", true),
            ["PernilDeCordeiro"]  = ("pernil de cordeiro", "Cordeiro", true),
            ["PaletaDeCordeiro"]  = ("paleta de cordeiro", "Cordeiro", true),
            ["CarreDeCordeiro"]   = ("carre de cordeiro", "Cordeiro", true),

            ["Costelinha"]      = ("costelinha suina kg", "Suino", true),
            ["Lombo"]           = ("lombo suino kg", "Suino", true),
            ["PicanhaSuina"]    = ("picanha suina kg", "Suino", true),
            ["FileMignonSuino"] = ("filezinho suino", "Suino", true), // nome real do produto -- "file mignon suino" casava com presunto fatiado
            ["Pernil"]          = ("pernil suino kg", "Suino", true),
            ["Barriga"]         = ("barriga suina kg", "Suino", true),
            ["CopaLombo"]       = ("copa lombo suino kg", "Suino", true),
            ["BistecaSuina"]    = ("bisteca suina kg", "Suino", true),
            ["Panceta"]         = ("panceta suina kg", "Suino", true),
            ["JoelhoSuino"]     = ("joelho suino kg", "Suino", true),
            ["PaletaSuina"]     = ("paleta suina kg", "Suino", true),

            ["Coxa"]         = ("coxa frango kg", "Frango", true),
            ["Sobrecoxa"]    = ("sobrecoxa frango kg", "Frango", true),
            ["Peito"]        = ("peito frango kg", "Frango", true),
            ["Asa"]          = ("asa de frango kg", "Frango", true),
            ["CoxinhaDaAsa"] = ("coxinha da asa frango kg", "Frango", true),
            ["FileDePeito"]  = ("file de peito de frango kg", "Frango", true),
            ["FrangoInteiro"] = ("frango inteiro kg", "Frango", true),
            ["FrangoPassarinho"] = ("frango a passarinho kg", "Frango", true),
            ["FileDeCoxa"] = ("file de coxa de frango kg", "Frango", true), // mercado vende combinado com sobrecoxa; preço aceito como aproximação
            ["MeioDaAsa"]  = ("meio da asa de frango kg", "Frango", true),

            ["Coracaozinho"] = ("coracao de frango", "Petisco", true),
            ["Linguica"]     = ("linguica churrasco kg", "Petisco", true),
            ["Salsichao"]    = ("salsichao kg", "Petisco", true),
            ["QueijoCoalho"] = ("queijo coalho kg", "Petisco", false),
            ["PaoDeAlho"]    = ("pao de alho pacote", "Petisco", false),
            ["Farofa"]       = ("farofa pronta pacote", "Petisco", false),
            ["Maionese"]     = ("maionese pote", "Molho", false),
            ["SalGrosso"]    = ("sal grosso para churrasco", "Tempero", true), // "para" barra sal grosso temperado e pão com sal grosso
            ["BatataAssada"] = ("batata kg", "Petisco", true),
            ["AbacaxiAssado"] = ("abacaxi unidade", "Petisco", false),
            ["LinguicaCalabresa"] = ("linguica calabresa kg", "Petisco", true),
            ["LinguicaToscana"]   = ("linguica toscana kg", "Petisco", true),
            ["LinguicaSuina"]     = ("linguica suina kg", "Petisco", true),
            ["LinguicaCuiabana"]  = ("linguica cuiabana kg", "Petisco", true),
            ["PaoDeQueijo"]       = ("pao de queijo kg", "Petisco", true),
            ["MilhoAssado"] = ("milho verde bandeja", "Petisco", true), // espiga fresca; sem "bandeja" casava milho em lata
            ["Torresmo"]    = ("torresmo", "Petisco", true),
            ["Mandioca"] = ("mandioca congelada kg", "Petisco", true), // sem "congelada" casava farinha/goma de mandioca
            ["Provolone"] = ("queijo provolone kg", "Petisco", true),
            ["Coxinha"] = ("mini coxinha", "Petisco", false), // "coxinha de frango congelada" casava coxinha da asa (frango cru) em 10 de 11 amostras
            ["BananaAssada"] = ("banana prata kg", "Petisco", true),
            ["Kibe"] = ("kibe congelado", "Petisco", false),
            ["BolinhoDeAipim"] = ("bolinho de aipim", "Petisco", true),
            ["PimentaBiquinho"] = ("pimenta biquinho conserva", "Tempero", false),
            ["AlhoFrito"] = ("alho frito", "Tempero", false),
            ["Bacon"] = ("bacon fatiado kg", "Petisco", true),
            ["BatataFrita"] = ("batata frita congelada kg", "Petisco", true),
            ["AneisDeCebola"] = ("aneis de cebola congelado", "Petisco", true),
            ["PolentaFrita"] = ("polenta palito congelada", "Petisco", true),
            ["CebolaAssada"] = ("cebola roxa kg", "Petisco", true),
            ["PimentaoAssado"] = ("pimentao kg", "Petisco", true),
            ["Croquete"] = ("croquete de carne", "Petisco", false),
            ["Arroz"]        = ("arroz 5kg", "Petisco", false), // "kg" sozinho casava pacotes de tamanhos variados e ração
            ["Arroz1kg"]     = ("arroz branco 1kg", "Petisco", false), // "1kg" sozinho casava ração de cachorro

            ["Carvão"] = ("carvao vegetal 5kg", "Outros", false), // "carvao churrasco" casava com Churrasqueira (grelha)
            ["Carvao3kg"] = ("carvao vegetal 3kg", "Outros", false),

            ["Cerveja"] = ("cerveja pilsen lata 350ml", "Bebida", false), // sem "pilsen" vinha IPA, malzbier e sem álcool, mais caras
            ["Agua"] = ("agua mineral 500ml", "Bebida", false), // chave sem acento: precisa bater com Bebida.Agua.ToString()
            ["Refrigerante"] = ("refrigerante 2l", "Bebida", false),
            ["Suco"] = ("suco 1l", "Bebida", false),
            ["Vinho"] = ("vinho tinto seco 750ml", "Bebida", false),
            ["AguaDeCoco"] = ("agua de coco 1l", "Bebida", false),
            ["Isotonico"] = ("isotonico 500ml", "Bebida", false),
            ["Energetico"] = ("energetico 250ml", "Bebida", false),
            ["Energetico2L"] = ("energetico 2l", "Bebida", false),
            ["AguaGalao"] = ("agua mineral 5l", "Bebida", false),

            ["CervejaSemAlcool"] = ("cerveja sem alcool lata", "Bebida", false),
            ["ChaGelado"] = ("ice tea 1,5l", "Bebida", false), // trava no formato grande pra não misturar tamanhos
            ["Ice"] = ("smirnoff ice", "Bebida", false), // termo usa a marca dominante; item exibido como "Ice" genérico
            ["AguaComGas"] = ("agua mineral com gas 500ml", "Bebida", false), // sem "500ml" casava a de 1,5L; não existe formato galão de água com gás
            ["Chopp"] = ("chopp 1,5l", "Bebida", false), // trava no formato garrafa 1,5L -- mais consistente entre as 3 fontes que o de 1L
            ["Beats"] = ("beats 269ml", "Bebida", false), // sem marca: "skol" só aparece no nome da Zaffari, Atacadão/Muffato vendem genérico "Beats"

            ["Gelo"] = ("gelo em cubo 5kg", "Outros", false),
            ["CopoDescartavel"] = ("copo descartavel 200ml pacote", "Outros", false),
            ["PratoDescartavel"] = ("prato descartavel pacote", "Outros", false),
            ["Guardanapo"] = ("guardanapo pacote", "Outros", false),
            ["PapelAluminio"] = ("papel aluminio rolo", "Outros", false), // amostra só na Zaffari; Atacadão chama "Folha de Alumínio"
            ["PalitoDeChurrasco"] = ("espeto de bambu churrasco", "Outros", false), // "churrasco" já filtra espetos de metal
            ["Alcool"] = ("alcool gel acendedor", "Outros", false), // sem "acendedor" misturava álcool em gel higienizador
            ["FosforoIsqueiro"] = ("fosforo", "Outros", false), // item combinado na tela, busca só o mais barato
            ["SacoDeLixo"] = ("saco de lixo", "Outros", false),
            ["ToalhaDePapel"] = ("toalha de papel", "Outros", false), // "porta" na exclusão global evita casar com porta-papel-toalha
            ["GarfoDescartavel"] = ("garfo descartavel", "Outros", false),
            ["FacaDescartavel"] = ("faca descartavel", "Outros", false), // pouca amostra no mercado, a maioria vem só em kit combinado com garfo

            ["MolhoBarbecue"] = ("molho barbecue", "Molho", false),
            ["MolhoChimichurri"] = ("molho chimichurri", "Molho", false),
            ["PimentaDoReino"] = ("pimenta do reino", "Tempero", false),

            ["MolhoDeAlho"] = ("molho de alho", "Molho", false),
            ["MolhoDePimenta"] = ("molho de pimenta", "Molho", false),
            ["Ketchup"] = ("ketchup", "Molho", false),
            ["Mostarda"] = ("mostarda", "Molho", false),
            ["MaioneseVerde"] = ("maionese verde", "Molho", false),
            ["Paprica"] = ("paprica", "Tempero", false),
            ["Alecrim"] = ("alecrim tempero", "Tempero", false), // sem "tempero" traz majoritariamente sabonete/incenso com esse aroma
            ["Oregano"] = ("oregano", "Tempero", false),
            ["AlhoPicado"] = ("alho picado", "Tempero", true),
            ["TemperoProntoParaCarne"] = ("tempero pronto para carne", "Tempero", false),
            ["MolhoIngles"] = ("molho ingles", "Tempero", false),
            ["Limao"] = ("limao taiti kg", "Tempero", true), // sem "taiti" traz produto de limpeza, suco e até espremedor

            ["TemperoVerde"] = ("tempero verde", "Tempero", false),
            ["SalDeParrilla"] = ("sal de parrilla", "Tempero", false),
            ["AzeiteDeOliva"] = ("azeite de oliva", "Tempero", false),
            ["MostardaComMel"] = ("mostarda mel", "Molho", false),
        };

        public ScraperSupermercadoService(
            HttpClient httpClient,
            IPrecoProdutoRepository precoProdutoRepository,
            ILogger<ScraperSupermercadoService> logger)
        {
            _httpClient = httpClient;
            _precoProdutoRepository = precoProdutoRepository;
            _logger = logger;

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

                foreach (var (nomeProduto, (termoBusca, categoria, vendidoPorKg)) in ProdutosParaBuscar)
                {
                    try
                    {
                        var precos = await BuscarPrecos(termoBusca, vendidoPorKg);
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

                        await Task.Delay(TimeSpan.FromSeconds(1.5)); // delay entre requisições pra não sobrecarregar o servidor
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

        // Consulta todas as fontes (não para na primeira que responder) -- um match ruim vira
        // outlier e é descartado por CalcularMediaFiltrada, em vez de definir sozinho o preço salvo.
        private async Task<List<decimal>> BuscarPrecos(string termoBusca, bool vendidoPorKg)
        {
            var precos = new List<decimal>();
            var termoCodificado = Uri.EscapeDataString(termoBusca);
            var palavrasChave = ObterPalavrasChave(termoBusca);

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
                        ExtrairPrecosDaRespostaVtex(json, precos, vendidoPorKg, palavrasChave);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogDebug(ex, "[Scraper] API {Fonte} falhou para '{Busca}'", nomeFonte, termoBusca);
                }
            }

            return precos;
        }

        // Espécie (bovino/suíno/frango) NÃO é genérica de propósito: removê-la da exigência
        // permitia cruzar, por exemplo, Picanha bovina com suína.
        private static readonly HashSet<string> PalavrasGenericasBusca = new()
        {
            "kg", "g", "unidade", "pacote", "pote",
            "pronto", "pronta", "churrasco", "vegetal", "branco", "de", "da", "do",
        };

        private static string RemoverAcentos(string texto)
        {
            var comAcento = "áàãâäéèêëíìîïóòõôöúùûüçÁÀÃÂÄÉÈÊËÍÌÎÏÓÒÕÔÖÚÙÛÜÇ";
            var semAcento = "aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC";
            var chars = texto.ToCharArray();
            for (int i = 0; i < chars.Length; i++)
            {
                int idx = comAcento.IndexOf(chars[i]);
                if (idx >= 0) chars[i] = semAcento[idx];
            }
            return new string(chars);
        }

        // Exige que o produto contenha todas as palavras-chave do termo (sem os qualificadores
        // genéricos) -- cobre casos em que a fonte devolve um "cardápio genérico" não relacionado
        // à busca em vez de lista vazia.
        private static string[] ObterPalavrasChave(string termoBusca)
        {
            return termoBusca
                .Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Where(p => !PalavrasGenericasBusca.Contains(p.ToLowerInvariant()))
                .Select(p => p.ToLowerInvariant())
                .ToArray();
        }

        // Palavra-chave que começa com dígito (ex: "5l") precisa de tratamento especial: um
        // Contains() simples teria falso positivo ("5l" dentro de "1,5L") e falso negativo (nome
        // com espaço, "1,5 Litro", que o termo de busca não tem).
        private static readonly System.Text.RegularExpressions.Regex RegexEspacoEntreDigitoELetra =
            new(@"(\d)\s+([a-z])", System.Text.RegularExpressions.RegexOptions.Compiled);

        private static bool ContemPalavraChave(string nomeSemAcento, string palavra)
        {
            if (!char.IsDigit(palavra[0]))
                return nomeSemAcento.Contains(palavra);

            var nomeSemEspacoNumerico = RegexEspacoEntreDigitoELetra.Replace(nomeSemAcento, "$1$2");
            var padrao = $@"(?<![\d,.]){System.Text.RegularExpressions.Regex.Escape(palavra)}(?!\d)";
            return System.Text.RegularExpressions.Regex.IsMatch(nomeSemEspacoNumerico, padrao);
        }

        // Palavras que indicam produto de categoria/unidade errada, vistas poluindo buscas por
        // relevância (a VTEX não faz frase exata).
        private static readonly string[] PalavrasExcluidas = new[]
        {
            " ração",         // poluía busca de arroz; o espaço evita casar com "coração"
            "churrasqueira",  // equipamento, não o carvão em si
            "salame",         // poluía busca de sal grosso
            "himalaia",       // sal gourmet, poluía busca de sal grosso
            "jerked",         // carne seca, poluía busca de Coxão Duro
            "charque",        // idem, carne seca
            "salgadinho",     // chips sabor torresmo
            "farinha",        // poluía busca de mandioca e milho
            "amido",          // poluía busca de milho
            "goma",           // poluía busca de mandioca
            "bolo",           // mistura pra bolo
            "pizza",          // poluía busca de pão de queijo
            "bebida láctea",  // poluía busca de milho -- "bebida" sozinho também excluía o Beats ("Bebida Skol Beats...", "Bebida Alcoólica Mista Beats...")
            "wagyu",          // linha premium, inflava o preço
            "guidara",        // marca de linha importada
            "las piedras",    // marca de linha importada
            "uruguai",        // linha importada inflando preço
            "hereford",       // linha importada
            "gran selezione", // linha boutique
            "estâncias",      // linha boutique
            "strogonoff",     // prato pronto, não corte cru
            "brochete",       // espetinho montado, não corte cru
            "snack",          // poluía busca de páprica/orégano
            "amendoim",       // poluía busca de molho de pimenta
            "porta",          // porta-papel-toalha poluindo busca de toalha de papel
            "sobrepaleta",    // corte diferente (mais caro) que "paleta", casava por substring
            "gelatina",       // poluía busca de abacaxi
            "polpa",          // idem, polpa congelada
            "hambúrguer",     // hambúrguer de picanha/costela, não o corte
            "hamburguer",
            "pack",           // multi-pack (ex: "Pack Chopp Lata 12 Unidades") com preço do pack inteiro, não da unidade
        };

        // Pega o ÚLTIMO peso no nome (costuma vir no final: "Linguiça Paio Aurora 2,5kg");
        // "kg" testado antes de "g" pra não cortar o "kg" pela metade.
        private static readonly System.Text.RegularExpressions.Regex RegexPesoNoNome = new(
            @"(\d+(?:[.,]\d+)?)\s*(kg|g)\b",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Compiled);

        private static decimal? ExtrairPesoEmKgDoNome(string nomeProduto)
        {
            var matches = RegexPesoNoNome.Matches(nomeProduto);
            if (matches.Count == 0) return null;

            var ultimo = matches[matches.Count - 1];
            var numeroTexto = ultimo.Groups[1].Value.Replace(',', '.');
            if (!decimal.TryParse(numeroTexto, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var numero) || numero <= 0)
                return null;

            var unidade = ultimo.Groups[2].Value.ToLowerInvariant();
            return unidade == "kg" ? numero : numero / 1000m;
        }

        private void ExtrairPrecosDaRespostaVtex(string json, List<decimal> precos, bool vendidoPorKg, string[] palavrasChave)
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
                        var nomeLower = ' ' + nomeProduto.ToLowerInvariant();
                        if (PalavrasExcluidas.Any(p => nomeLower.Contains(p)))
                            continue;

                        // O Atacadão marca assim o que vende por peso: serve para item por kg, não para pacote fechado.
                        if (!vendidoPorKg && nomeLower.Contains("preço por quilo"))
                            continue;

                        if (palavrasChave.Length > 0)
                        {
                            var nomeSemAcento = RemoverAcentos(nomeLower);
                            if (!palavrasChave.All(p => ContemPalavraChave(nomeSemAcento, p)))
                                continue;
                        }

                        decimal? pesoKg = vendidoPorKg ? ExtrairPesoEmKgDoNome(nomeProduto) : null;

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
                                            if (pesoKg.HasValue)
                                                price /= pesoKg.Value;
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

        // Remove outliers via IQR e retorna a MEDIANA (não a média) do que sobrar: buscas por
        // relevância às vezes misturam produto de categoria/tamanho errado que fica acima do IQR
        // mas ainda puxa a média pra cima -- a mediana ignora isso. Com 3 amostras ou menos, usa
        // média simples (mediana de poucos pontos não é confiável).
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
