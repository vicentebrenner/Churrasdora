using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Services
{
    public class CalculadoraService : ICalculadoraService
    {
        private const double ConsumoHomem = 0.5;
        private const double ConsumoMulher = 0.3;
        private const double ConsumoCrianca = 0.2;
        private const double ConsumoPetiscoPorPessoa = 0.15;
        // Provolone, bacon e torresmo: come-se menos que os outros petiscos.
        private const double ConsumoPetiscoForte = 0.06;
        private const double ConsumoTotalPetiscosPorPessoa = 0.2;
        private const double ConsumoVinagretePorPessoa = 0.08;
        private const double ProporcaoFrangoSuino = 0.3;
        // Cordeiro: proporção menor que frango/suíno por ser corte mais caro, consumido em porção menor.
        private const double ProporcaoCordeiro = 0.2;
        private const double PesoRelativoFrango = 0.7;
        private const double PesoRelativoSuino = 0.85;
        // Entre Frango (0.7) e Suíno (0.85).
        private const double PesoRelativoCordeiro = 0.75;
        private const double RedutorPetisco = 0.9;
        private const double FatorCarvaoGrande = 1.2;
        private const double PesoSacoCarvao = 5.0;
        private const double PesoSacoCarvaoPequeno = 3.0;

        private const double ConsumoArrozPorPessoa = 0.08;
        private const double PesoPacoteArroz = 5.0;
        private const double PesoPacoteArrozPequeno = 1.0;
        // A partir de 4 pacotes de 1kg, o de 5kg sai mais barato.
        private const double MaximoPacotesArrozPequeno = 3;

        private const double PesoMedioFrangoInteiroKg = 1.8;

        private const double PesoMedioLeitaoKg = 7.0;

        private const double PaoPorHomem = 2;
        private const double PaoPorMulher = 1;
        private const double PaoPorCrianca = 1;
        // Com pão de alho na mesa, metade do pão francês basta.
        private const double FatorPaoComPaoDeAlho = 0.5;
        private const double PrecoPadrao = 30.00;

        private const double ConsumoCervejaPorAdultoMl = 700;
        private const double TamanhoLataCervejaMl = 350;

        private const double ConsumoAguaReduzidoPorPessoaMl = 250;
        private const double ConsumoAguaPorPessoaMl = 500;
        private const double TamanhoGarrafaAguaMl = 500;

        private const double ConsumoRefrigeranteReduzidoPorPessoaMl = 300;
        private const double ConsumoRefrigerantePorPessoaMl = 600;
        private const double TamanhoGarrafaRefrigeranteMl = 2000;

        private const double ConsumoSucoPorCriancaMl = 300;
        private const double TamanhoGarrafaSucoMl = 1000;

        private const double ConsumoVinhoPorAdultoMl = 150;
        private const double TamanhoGarrafaVinhoMl = 750;

        private const double ConsumoAguaDeCocoPorPessoaMl = 300;
        private const double TamanhoGarrafaAguaDeCocoMl = 1000;

        private const double ConsumoIsotonicoPorPessoaMl = 250;
        private const double TamanhoGarrafaIsotonicoMl = 500;
        private const double ConsumoEnergeticoPorPessoaMl = 100;
        private const double TamanhoLataEnergeticoMl = 250;

        private const double TamanhoGarrafaEnergeticoGrandeMl = 2000;

        private const double ConsumoCervejaSemAlcoolPorAdultoMl = 350;
        private const double TamanhoLataCervejaSemAlcoolMl = 350;

        private const double ConsumoChaGeladoPorPessoaMl = 600;
        private const double TamanhoGarrafaChaGeladoMl = 1500;

        private const double ConsumoIcePorAdultoMl = 500;
        private const double TamanhoLataIceMl = 269;

        private const double ConsumoAguaComGasPorPessoaMl = 300;
        private const double TamanhoGarrafaAguaComGasMl = 500;

        private const double ConsumoChoppPorAdultoMl = 700;
        private const double TamanhoGarrafaChoppMl = 1500;

        private const double ConsumoBeatsPorAdultoMl = 500;
        private const double TamanhoLataBeatsMl = 269;

        private const double ConsumoGeloPorPessoaKg = 0.7;
        private const double PesoSacoGeloKg = 5.0;

        private const double PessoasPorGarrafaMolho = 12.0;

        private const double KgSalGrossoPorKgCarne = 0.015;

        private const double KgAlhoPicadoPorKgCarne = 0.02;
        private const double KgLimaoPorKgCarne = 0.03;

        private const double KgCarnePorUnidadeTemperoPequeno = 25.0;
        private static readonly HashSet<string> TemperosDeGuarnicaoPequena = new()
        {
            "PimentaDoReino", "PimentaBiquinho", "AlhoFrito", "Paprica", "Alecrim",
            "Oregano", "Cominho", "TemperoProntoParaCarne", "MolhoIngles",
            // Cominho mantido só para churrascos antigos que já tinham esse índice salvo -- não aparece mais na tela.
            "TemperoVerde", "SalDeParrilla", "AzeiteDeOliva"
        };
        private static readonly Dictionary<string, string> UnidadeTemperoPequeno = new()
        {
            ["PimentaDoReino"] = "pote",
            ["PimentaBiquinho"] = "pote",
            ["AlhoFrito"] = "pacote",
            ["Paprica"] = "pote",
            ["Alecrim"] = "pote",
            ["Oregano"] = "pote",
            ["Cominho"] = "pote",
            ["TemperoProntoParaCarne"] = "pacote",
            ["MolhoIngles"] = "garrafa",
            ["TemperoVerde"] = "pacote",
            ["SalDeParrilla"] = "pacote",
            ["AzeiteDeOliva"] = "garrafa",
        };

        private const double TamanhoGalaoAguaMl = 5000;

        private static readonly HashSet<Bebida> BebidasAlcoolicas = new()
        {
            Bebida.Cerveja, Bebida.Vinho, Bebida.Ice, Bebida.Chopp, Bebida.Beats
        };

        // Dentro de cada grupo a pessoa troca um item pelo outro: escolher vários divide o consumo, não soma.
        private static readonly HashSet<Bebida> GrupoCerveja = new() { Bebida.Cerveja, Bebida.Ice, Bebida.Chopp, Bebida.Beats };
        private static readonly HashSet<Bebida> GrupoRefrigerante = new()
        {
            Bebida.Refrigerante, Bebida.ChaGelado, Bebida.AguaDeCoco, Bebida.Isotonico
        };
        private static readonly HashSet<Petisco> GrupoLinguica = new()
        {
            Petisco.Salsichao, Petisco.Linguica, Petisco.LinguicaCalabresa, Petisco.LinguicaToscana,
            Petisco.LinguicaSuina, Petisco.LinguicaCuiabana
        };
        private static readonly HashSet<Petisco> GrupoPetiscoPorPeso = new()
        {
            Petisco.Coracaozinho, Petisco.Vinagrete, Petisco.BatataAssada, Petisco.PaoDeQueijo, Petisco.MilhoAssado,
            Petisco.Torresmo, Petisco.Mandioca, Petisco.Provolone, Petisco.BananaAssada, Petisco.BolinhoDeAipim,
            Petisco.Bacon, Petisco.BatataFrita, Petisco.AneisDeCebola, Petisco.PolentaFrita, Petisco.CebolaAssada,
            Petisco.PimentaoAssado, Petisco.MaioneseDeBatata
        };
        private static readonly HashSet<Petisco> PetiscosFortes = new() { Petisco.Provolone, Petisco.Bacon, Petisco.Torresmo };

        public const double DuracaoBaselineHoras = 4;
        public const int DuracaoMinimaHoras = 1;
        public const int DuracaoMaximaHoras = 72;
        // Cada vez que a duração dobra depois do baseline, o consumo cresce só 50% do baseline (a pessoa vai ficando cheia).
        private const double CrescimentoPorDobroDeDuracao = 0.5;

        private const int LimiteProdutosGenericos = 100;

        private readonly IPrecoProdutoRepository _precoProdutoRepository;
        private readonly IProdutoGenericoRepository _produtoGenericoRepository;

        private static readonly Dictionary<string, double> PrecosMediosFallback =
            PrecosFallback.Itens.ToDictionary(item => item.Nome, item => (double)item.Valor);

        private Dictionary<string, double>? _precosCache;
        private HashSet<string>? _semReferencia;

        public CalculadoraService(IPrecoProdutoRepository precoProdutoRepository, IProdutoGenericoRepository produtoGenericoRepository)
        {
            _precoProdutoRepository = precoProdutoRepository;
            _produtoGenericoRepository = produtoGenericoRepository;
        }

        // 1 no baseline (o cálculo de antes da duração existir); abaixo dele cai pela raiz, acima cresce em log.
        public static double FatorDuracao(double? duracaoHoras)
        {
            double horas = Math.Clamp(duracaoHoras ?? DuracaoBaselineHoras, DuracaoMinimaHoras, DuracaoMaximaHoras);
            return horas < DuracaoBaselineHoras
                ? Math.Sqrt(horas / DuracaoBaselineHoras)
                : 1 + CrescimentoPorDobroDeDuracao * Math.Log2(horas / DuracaoBaselineHoras);
        }

        // Bebidas a mais no calor: de 30 °C até 34 °C = +10%; a partir de 35 °C = +20%.
        public static int AjusteBebidaPorCalor(int? temperatura) =>
            temperatura >= 35 ? 20 : temperatura >= 30 ? 10 : 0;

        public async Task<CalculoReferenciado> CalcularComReferencias(Configuracao config, Convidados convidados, string nomeEvento, int? duracaoHoras = null)
        {
            _semReferencia = [];
            try
            {
                var resultado = await Calcular(config, convidados, nomeEvento, duracaoHoras);
                var nomes = resultado.ListaDeCompras.Select(i => i.Nome).ToHashSet();
                return new(resultado, _semReferencia.Where(nomes.Contains).OrderBy(n => n).ToList());
            }
            finally { _semReferencia = null; }
        }

        public async Task<Resultado> Calcular(Configuracao config, Convidados convidados, string nomeEvento, int? duracaoHoras = null, int ajusteCalorPercentual = 0, IReadOnlyDictionary<string, AjusteHistorico>? ajusteHistorico = null, QuantidadesPorPorcao? porcoes = null)
        {
            await CarregarPrecosAsync();

            var resultado = new Resultado
            {
                NomeEvento = nomeEvento,
                AjusteCalorPercentual = ajusteCalorPercentual
            };

            var consumo = porcoes ?? PorcaoRegras.SemAjuste(convidados);
            double redutorPetisco = config.Petiscos.Count > 3 ? RedutorPetisco : 1.0;

            double fatorMargem = 1.0 + (Math.Clamp(config.MargemExtra, 0, 100) / 100.0);
            double fatorDuracao = FatorDuracao(duracaoHoras);
            double fatorCarnes = AjusteHistoricoRegras.Fator(ajusteHistorico, "carnes");
            double fatorPetisco = AjusteHistoricoRegras.Fator(ajusteHistorico, "petiscos");
            double fatorBebida = fatorMargem * fatorDuracao * (1 + ajusteCalorPercentual / 100.0) * AjusteHistoricoRegras.Fator(ajusteHistorico, "bebidas");

            // pesoTotalCarne é o orçamento teórico baseado em convidados; o carvão mais abaixo usa
            // resultado.TotalCarneKg (carne realmente selecionada), não este valor.
            double pesoTotalCarne = CalcularPesoTotal(consumo) * FracaoQueComeCarne(convidados) * redutorPetisco * fatorCarnes * fatorMargem * fatorDuracao;

            if (FracaoQueComeCarne(convidados) > 0)
            {
                bool temBovino = config.CortesBovinos.Count > 0;
                bool temFrango = config.CortesFrango.Count > 0;
                bool temSuino = config.CortesSuinos.Count > 0;
                bool temCordeiro = config.CortesCordeiro.Count > 0;

                double pesoBovino = temBovino ? pesoTotalCarne : 0;
                double pesoFrango;
                double pesoSuino;
                double pesoCordeiro;

                if (temBovino)
                {
                    pesoFrango = temFrango ? pesoTotalCarne * ProporcaoFrangoSuino : 0;
                    pesoSuino = temSuino ? pesoTotalCarne * ProporcaoFrangoSuino : 0;
                    pesoCordeiro = temCordeiro ? pesoTotalCarne * ProporcaoCordeiro : 0;
                }
                else
                {
                    double somaPesos = (temFrango ? PesoRelativoFrango : 0) + (temSuino ? PesoRelativoSuino : 0) + (temCordeiro ? PesoRelativoCordeiro : 0);
                    pesoFrango = (temFrango && somaPesos > 0) ? pesoTotalCarne * (PesoRelativoFrango / somaPesos) : 0;
                    pesoSuino = (temSuino && somaPesos > 0) ? pesoTotalCarne * (PesoRelativoSuino / somaPesos) : 0;
                    pesoCordeiro = (temCordeiro && somaPesos > 0) ? pesoTotalCarne * (PesoRelativoCordeiro / somaPesos) : 0;
                }

                ProcessarCategoria(config.CortesBovinos, CategoriaItem.CarneBovina, pesoBovino, config.CortesBovinos.Count, resultado);
                ProcessarCategoria(config.CortesCordeiro, CategoriaItem.CarneCordeiro, pesoCordeiro, config.CortesCordeiro.Count, resultado);

                // Leitão é convertido para número de animais inteiros, não fração de peso -- por isso
                // fica fora do ProcessarCategoria genérico (mesmo tratamento do Frango Inteiro abaixo).
                bool temLeitao = config.CortesSuinos.Contains(CorteSuino.Leitao);
                var cortesSuinosPorPeso = temLeitao
                    ? config.CortesSuinos.Where(c => c != CorteSuino.Leitao).ToList()
                    : config.CortesSuinos;
                ProcessarCategoria(cortesSuinosPorPeso, CategoriaItem.CarneSuina, pesoSuino, config.CortesSuinos.Count, resultado);

                if (temLeitao)
                {
                    double pesoDestinadoSuino = pesoSuino / config.CortesSuinos.Count;
                    double qtdLeitoes = ArredondarParaCima(pesoDestinadoSuino / PesoMedioLeitaoKg);
                    double valorLeitao = qtdLeitoes * PesoMedioLeitaoKg * ObterPrecoMedio("Leitao");
                    AdicionarItemCompra(resultado, "Leitao", CategoriaItem.CarneSuina, qtdLeitoes, "unidade", valorLeitao);
                }

                // Frango Inteiro é vendido/comprado como ave inteira, não em fração de peso -- por isso
                // sai do ProcessarCategoria genérico (que sempre deixa em "kg") e converte para número
                // de aves, arredondando pra cima.
                bool temFrangoInteiro = config.CortesFrango.Contains(CorteFrango.FrangoInteiro);
                var cortesFrangoPorPeso = temFrangoInteiro
                    ? config.CortesFrango.Where(c => c != CorteFrango.FrangoInteiro).ToList()
                    : config.CortesFrango;
                ProcessarCategoria(cortesFrangoPorPeso, CategoriaItem.CarneFrango, pesoFrango, config.CortesFrango.Count, resultado);

                if (temFrangoInteiro)
                {
                    double pesoDestinado = pesoFrango / config.CortesFrango.Count;
                    double qtdAves = ArredondarParaCima(pesoDestinado / PesoMedioFrangoInteiroKg);
                    double valorFrangoInteiro = qtdAves * PesoMedioFrangoInteiroKg * ObterPrecoMedio("FrangoInteiro");
                    AdicionarItemCompra(resultado, "FrangoInteiro", CategoriaItem.CarneFrango, qtdAves, "unidade", valorFrangoInteiro);
                }
            }

            double totalPessoas = consumo.Total;
            foreach (var petisco in config.Petiscos)
            {
                string nome = petisco.ToString();
                double precoMedio = nome == "Pao" ? 1 : ObterPrecoMedio(nome);

                if (nome == "Pao")
                {
                    // Preço fixo de R$1,00 (não vem do scraper).
                    double fatorPaoDeAlho = config.Petiscos.Contains(Petisco.PaoDeAlho) ? FatorPaoComPaoDeAlho : 1;
                    double qtd = ArredondarParaCima(((consumo.Homens * PaoPorHomem) +
                                  (consumo.Mulheres * PaoPorMulher) +
                                  (consumo.Criancas * PaoPorCrianca)) * fatorPaoDeAlho * fatorPetisco * fatorMargem);
                    double valor = qtd * 1.00;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "unidade", valor);
                }
                else if (nome == "AbacaxiAssado")
                {
                    // 1 unidade serve 10 pessoas
                    double qtd = ArredondarParaCima(((totalPessoas / 10.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "unidade", valor);
                }
                else if (nome == "PaoDeAlho")
                {
                    // 1 pacote serve 4 pessoas
                    double qtd = ArredondarParaCima(((totalPessoas / 4.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "QueijoCoalho")
                {
                    // Pacote de espetos (~300g) vem com 5 palitos -- 1 palito por pessoa
                    double qtd = ArredondarParaCima(((totalPessoas / 5.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote com 5 espetos", valor);
                }
                else if (nome == "Maionese")
                {
                    // 1 pote (500g) serve 10 pessoas
                    double qtd = ArredondarParaCima(((totalPessoas / 10.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pote de 500g", valor);
                }
                else if (nome == "Farofa")
                {
                    // 1 pacote (500g) serve 25 pessoas (~20g cada)
                    double qtd = ArredondarParaCima(((totalPessoas / 25.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote de 500g", valor);
                }
                else if (nome == "Coxinha")
                {
                    // Pacote congelado, não a granel -- 1 pacote serve 5 pessoas
                    double qtd = ArredondarParaCima(((totalPessoas / 5.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "SalGrosso")
                {
                    // Mantido só para churrascos antigos que já tinham esse índice salvo em
                    // Petiscos -- a tela atual usa Temperos (ver loop de config.Temperos abaixo).
                    double qtd = ArredondarParaCima(resultado.TotalCarneKg * KgSalGrossoPorKgCarne * fatorPetisco);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "kg", valor);
                }
                else if (nome == "Kibe")
                {
                    // Pacote congelado -- 1 pacote serve 5 pessoas
                    double qtd = ArredondarParaCima(((totalPessoas / 5.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "Croquete" || nome == "BolinhoDeQueijo" || nome == "BolinhoDeBacalhau")
                {
                    // Pacotes congelados -- 1 pacote serve 5 pessoas
                    double qtd = ArredondarParaCima(((totalPessoas / 5.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "PimentaBiquinho")
                {
                    // 1 pote serve 15 pessoas
                    double qtd = ArredondarParaCima(((totalPessoas / 15.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pote", valor);
                }
                else if (nome == "AlhoFrito")
                {
                    // 1 pacote serve 15 pessoas
                    double qtd = ArredondarParaCima(((totalPessoas / 15.0) * fatorPetisco) * fatorMargem);
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "Arroz")
                {
                    double totalArrozKg = totalPessoas * ConsumoArrozPorPessoa * fatorPetisco;
                    double qtd = ArredondarParaCima(totalArrozKg / PesoPacoteArrozPequeno * fatorMargem);
                    double valor; string unidade;
                    if (qtd <= MaximoPacotesArrozPequeno)
                    {
                        valor = qtd * ObterPrecoMedio("Arroz1kg");
                        unidade = "pacote de 1kg";
                    }
                    else
                    {
                        qtd = ArredondarParaCima((totalArrozKg / PesoPacoteArroz) * fatorMargem);
                        valor = qtd * precoMedio; // precoMedio = preço do pacote de 5kg (nome == "Arroz")
                        unidade = "pacote de 5kg";
                    }
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, unidade, valor);
                }
                else
                {
                    double qtd = totalPessoas * ConsumoPetiscoPorPeso(petisco, config.Petiscos) * fatorPetisco * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "kg", valor);
                }
            }

            // resultado.TotalCarneKg já inclui fatorMargem (aplicado nos pesos de cada corte
            // processado acima) -- não multiplicar de novo aqui.
            if (config.CalcularCarvao && resultado.TotalCarneKg > 0)
            {
                // Mais de 10kg de carne: queima mais carvão (+20%).
                double fatorCarvao = resultado.TotalCarneKg >= 10.0 ? FatorCarvaoGrande : 1.0;
                double totalCarvaoKg = resultado.TotalCarneKg * fatorCarvao;

                // Saco de 3kg quando o total cabe nele, senão sacos de 5kg (arredondando pra cima)
                string unidadeCarvao; double precoCarvao; int sacosCarvao;
                if (totalCarvaoKg <= PesoSacoCarvaoPequeno)
                {
                    sacosCarvao = 1;
                    unidadeCarvao = "saco de 3kg";
                    precoCarvao = ObterPrecoMedio("Carvao3kg");
                }
                else
                {
                    sacosCarvao = (int)ArredondarParaCima(totalCarvaoKg / PesoSacoCarvao);
                    unidadeCarvao = "saco de 5kg";
                    precoCarvao = ObterPrecoMedio("Carvão");
                }

                AdicionarItemCompra(resultado, "Carvão", CategoriaItem.Outros, sacosCarvao, unidadeCarvao, sacosCarvao * precoCarvao);
            }

            int bebidasTipoCerveja = Math.Max(1, config.Bebidas.Count(GrupoCerveja.Contains));
            int bebidasTipoRefrigerante = Math.Max(1, config.Bebidas.Count(GrupoRefrigerante.Contains));
            foreach (var bebida in config.Bebidas)
            {
                string nomeBebida = bebida.ToString();

                if (nomeBebida == "Cerveja")
                {
                    double publico = consumo.Bebedores;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoCervejaPorAdultoMl * fatorBebida / bebidasTipoCerveja;
                    double qtd = ArredondarParaCima(totalMl / TamanhoLataCervejaMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "lata de 350ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Agua")
                {
                    if (totalPessoas == 0) continue;

                    // Taxa reduzida pra quem já bebe álcool; taxa cheia pro resto.
                    double adultosQueBebem = consumo.Bebedores;
                    double restante = totalPessoas - adultosQueBebem;
                    double totalMl = ((adultosQueBebem * ConsumoAguaReduzidoPorPessoaMl) +
                                       (restante * ConsumoAguaPorPessoaMl)) * fatorBebida;

                    // Só troca para galão de 5L quando a necessidade já bate o galão inteiro.
                    if (totalMl > TamanhoGalaoAguaMl)
                    {
                        double qtdGalao = ArredondarParaCima(totalMl / TamanhoGalaoAguaMl);
                        AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtdGalao, "galão de 5L", qtdGalao * ObterPrecoMedio("AguaGalao"));
                    }
                    else
                    {
                        double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaAguaMl);
                        AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 500ml", qtd * ObterPrecoMedio(nomeBebida));
                    }
                }
                else if (nomeBebida == "Refrigerante")
                {
                    if (totalPessoas == 0) continue;

                    // Taxa reduzida pra quem bebe álcool, só quando tem bebida alcoólica na lista.
                    double adultosQueBebem = config.Bebidas.Any(BebidasAlcoolicas.Contains) ? consumo.Bebedores : 0;
                    double totalMl = ((adultosQueBebem * ConsumoRefrigeranteReduzidoPorPessoaMl) +
                                       ((totalPessoas - adultosQueBebem) * ConsumoRefrigerantePorPessoaMl)) * fatorBebida / bebidasTipoRefrigerante;
                    double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaRefrigeranteMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 2L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Suco")
                {
                    // Fallback: sem isso, marcar a bebida sem ninguém no público específico faria
                    // o item nunca aparecer na lista.
                    double publico = consumo.Criancas;
                    if (publico == 0) publico = totalPessoas;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoSucoPorCriancaMl * fatorBebida;
                    double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaSucoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 1L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Vinho")
                {
                    double publico = consumo.Bebedores;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoVinhoPorAdultoMl * fatorBebida;
                    double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaVinhoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 750ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "AguaDeCoco")
                {
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoAguaDeCocoPorPessoaMl * fatorBebida / bebidasTipoRefrigerante;
                    double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaAguaDeCocoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 1L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Isotonico")
                {
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoIsotonicoPorPessoaMl * fatorBebida / bebidasTipoRefrigerante;
                    double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaIsotonicoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 500ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Energetico")
                {
                    if (consumo.Adultos == 0) continue;

                    double totalMl = consumo.Adultos * ConsumoEnergeticoPorPessoaMl * fatorBebida;

                    // A lata de 250ml já custa quase o preço da garrafa de 2L -- troca pra garrafa
                    // assim que passar de 1 lata.
                    if (totalMl > TamanhoLataEnergeticoMl)
                    {
                        double qtdGarrafa = ArredondarParaCima(totalMl / TamanhoGarrafaEnergeticoGrandeMl);
                        AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtdGarrafa, "garrafa de 2L", qtdGarrafa * ObterPrecoMedio("Energetico2L"));
                    }
                    else
                    {
                        double qtd = ArredondarParaCima(totalMl / TamanhoLataEnergeticoMl);
                        AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "lata de 250ml", qtd * ObterPrecoMedio(nomeBebida));
                    }
                }
                else if (nomeBebida == "CervejaSemAlcool")
                {
                    double publico = consumo.NaoBebemAlcool;
                    if (publico == 0) publico = consumo.Adultos;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoCervejaSemAlcoolPorAdultoMl * fatorBebida;
                    double qtd = ArredondarParaCima(totalMl / TamanhoLataCervejaSemAlcoolMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "lata de 350ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "ChaGelado")
                {
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoChaGeladoPorPessoaMl * fatorBebida / bebidasTipoRefrigerante;
                    double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaChaGeladoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 1,5L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Ice")
                {
                    double publico = consumo.Bebedores;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoIcePorAdultoMl * fatorBebida / bebidasTipoCerveja;
                    double qtd = ArredondarParaCima(totalMl / TamanhoLataIceMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "lata de 269ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "AguaComGas")
                {
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoAguaComGasPorPessoaMl * fatorBebida;
                    double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaAguaComGasMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 500ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Chopp")
                {
                    double publico = consumo.Bebedores;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoChoppPorAdultoMl * fatorBebida / bebidasTipoCerveja;
                    double qtd = ArredondarParaCima(totalMl / TamanhoGarrafaChoppMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 1,5L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Beats")
                {
                    double publico = consumo.Bebedores;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoBeatsPorAdultoMl * fatorBebida / bebidasTipoCerveja;
                    double qtd = ArredondarParaCima(totalMl / TamanhoLataBeatsMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "unidade de 269ml", qtd * ObterPrecoMedio(nomeBebida));
                }
            }

            var totalConvidados = convidados.CalcularTotalPessoas();
            foreach (var itemExtra in config.ItensExtras)
            {
                string nomeExtra = itemExtra.ToString();
                double precoMedioExtra = ObterPrecoMedio(nomeExtra);

                if (nomeExtra == "Gelo")
                {
                    if (totalConvidados == 0) continue;

                    double totalKg = totalConvidados * ConsumoGeloPorPessoaKg * fatorMargem;
                    double qtd = ArredondarParaCima(totalKg / PesoSacoGeloKg);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "saco de 5kg", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "CopoDescartavel")
                {
                    // 1 pacote (~50 unidades) serve 10 pessoas (2 copos/pessoa em média)
                    double qtd = ArredondarParaCima((totalConvidados / 10.0) * fatorMargem);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "PratoDescartavel")
                {
                    // 1 pacote (~10 unidades) serve 7 pessoas (considera repetir prato)
                    double qtd = ArredondarParaCima((totalConvidados / 7.0) * fatorMargem);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "Guardanapo")
                {
                    // 1 pacote (~50 unidades) serve 12 pessoas
                    double qtd = ArredondarParaCima((totalConvidados / 12.0) * fatorMargem);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "PapelAluminio")
                {
                    double qtd = ArredondarParaCima((totalConvidados / 20.0) * fatorMargem);
                    if (qtd < 1) qtd = 1;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "rolo", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "PalitoDeChurrasco")
                {
                    // 1 pacote (~50 unidades) serve 10 pessoas
                    double qtd = ArredondarParaCima((totalConvidados / 10.0) * fatorMargem);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "Alcool")
                {
                    double qtd = ArredondarParaCima((totalConvidados / 20.0) * fatorMargem);
                    if (qtd < 1) qtd = 1;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "frasco", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "FosforoIsqueiro")
                {
                    double qtd = ArredondarParaCima((totalConvidados / 30.0) * fatorMargem);
                    if (qtd < 1) qtd = 1;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "unidade", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "SacoDeLixo")
                {
                    // 1 pacote (10-20 unidades) serve 15 pessoas
                    double qtd = ArredondarParaCima((totalConvidados / 15.0) * fatorMargem);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "ToalhaDePapel")
                {
                    // Mesma taxa do Guardanapo -- 1 pacote/rolo serve 12 pessoas
                    double qtd = ArredondarParaCima((totalConvidados / 12.0) * fatorMargem);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "GarfoDescartavel" || nomeExtra == "FacaDescartavel")
                {
                    // 1 pacote (~50 unidades) serve 25 pessoas (2 talheres/pessoa, considera reposição)
                    double qtd = ArredondarParaCima((totalConvidados / 25.0) * fatorMargem);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
            }

            foreach (var molho in config.Molhos)
            {
                string nomeMolho = molho.ToString();
                double precoMedioMolho = ObterPrecoMedio(nomeMolho);

                if (nomeMolho == "Vinagrete")
                {
                    double qtd = totalPessoas * ConsumoVinagretePorPessoa * fatorMargem;
                    double valor = qtd * precoMedioMolho;
                    AdicionarItemCompra(resultado, nomeMolho, CategoriaItem.Molho, qtd, "kg", valor);
                }
                else if (nomeMolho == "Maionese")
                {
                    double qtd = ArredondarParaCima((totalPessoas / 10.0) * fatorMargem);
                    double valor = qtd * precoMedioMolho;
                    AdicionarItemCompra(resultado, nomeMolho, CategoriaItem.Molho, qtd, "pote de 500g", valor);
                }
                else
                {
                    // Condimento em garrafa (280-400g) -- 1 garrafa serve 12 pessoas
                    double qtd = ArredondarParaCima((totalPessoas / PessoasPorGarrafaMolho) * fatorMargem);
                    double valor = qtd * precoMedioMolho;
                    AdicionarItemCompra(resultado, nomeMolho, CategoriaItem.Molho, qtd, "garrafa", valor);
                }
            }

            foreach (var tempero in config.Temperos)
            {
                string nomeTempero = tempero.ToString();
                double precoMedioTempero = ObterPrecoMedio(nomeTempero);

                // Sem carne selecionada, não tem o que temperar. TotalCarneKg já inclui a margem: não multiplicar de novo.
                if (resultado.TotalCarneKg <= 0) continue;

                if (nomeTempero == "SalGrosso")
                {
                    // ~15g de sal por kg de carne, pacotes de 1kg (não existe fracionado)
                    double qtd = ArredondarParaCima(resultado.TotalCarneKg * KgSalGrossoPorKgCarne);
                    double valor = qtd * precoMedioTempero;
                    AdicionarItemCompra(resultado, nomeTempero, CategoriaItem.Tempero, qtd, "kg", valor);
                }
                else if (nomeTempero == "AlhoPicado")
                {
                    // ~20g de alho por kg de carne
                    double qtd = Math.Max(0.1, resultado.TotalCarneKg * KgAlhoPicadoPorKgCarne);
                    double valor = qtd * precoMedioTempero;
                    AdicionarItemCompra(resultado, nomeTempero, CategoriaItem.Tempero, qtd, "kg", valor);
                }
                else if (nomeTempero == "Limao")
                {
                    // ~30g de limão por kg de carne
                    double qtd = Math.Max(0.1, resultado.TotalCarneKg * KgLimaoPorKgCarne);
                    double valor = qtd * precoMedioTempero;
                    AdicionarItemCompra(resultado, nomeTempero, CategoriaItem.Tempero, qtd, "kg", valor);
                }
                else if (TemperosDeGuarnicaoPequena.Contains(nomeTempero))
                {
                    // 1 unidade rende para ~25kg de carne (ver UnidadeTemperoPequeno)
                    double qtd = ArredondarParaCima(resultado.TotalCarneKg / KgCarnePorUnidadeTemperoPequeno);
                    double valor = qtd * precoMedioTempero;
                    AdicionarItemCompra(resultado, nomeTempero, CategoriaItem.Tempero, qtd, UnidadeTemperoPequeno[nomeTempero], valor);
                }
            }

            await AdicionarProdutosGenericos(config, consumo, resultado, fatorMargem, fatorBebida, ajusteHistorico);

            return resultado;
        }

        // Produtos cadastrados pelo admin. Id desconhecido, inativo ou repetido é descartado (e some da Configuracao salva).
        private async Task AdicionarProdutosGenericos(Configuracao config, QuantidadesPorPorcao consumo, Resultado resultado, double fatorMargem, double fatorBebida, IReadOnlyDictionary<string, AjusteHistorico>? ajusteHistorico)
        {
            var ids = (config.ProdutosGenericos ?? new List<Guid>()).Distinct().Take(LimiteProdutosGenericos).ToList();
            var produtos = ids.Count == 0 ? new List<ProdutoGenerico>() : await _produtoGenericoRepository.ObterAtivosPorIds(ids);
            produtos = produtos.OrderBy(p => p.Ordem).ThenBy(p => p.Nome).ToList();
            config.ProdutosGenericos = produtos.Select(p => p.Id).ToList();

            foreach (var produto in produtos)
            {
                double pessoas = produto.Publico switch
                {
                    PublicoProduto.Adultos => produto.Alcoolico ? consumo.Bebedores : consumo.Adultos,
                    PublicoProduto.CriancasESemAlcool => consumo.Criancas + consumo.NaoBebemAlcool,
                    _ => consumo.Total
                };
                if (pessoas == 0) pessoas = consumo.Total;
                if (pessoas == 0) continue;

                double fator = produto.Categoria == CategoriaItem.Bebida ? fatorBebida : fatorMargem * AjusteHistoricoRegras.Fator(ajusteHistorico, AjusteHistoricoRegras.Grupo(produto.Categoria));
                double quantidade;
                string unidade;
                switch (produto.Unidade)
                {
                    case UnidadeProduto.Kg:
                        quantidade = Math.Max(0.01, Math.Round(pessoas * produto.Rendimento * fator, 2));
                        unidade = "kg";
                        break;
                    case UnidadeProduto.Litro:
                        quantidade = Math.Max(1, ArredondarParaCima(pessoas * produto.Rendimento * fator));
                        unidade = "litro";
                        break;
                    case UnidadeProduto.Pacote:
                        quantidade = Math.Max(1, ArredondarParaCima(pessoas / produto.Rendimento * fator));
                        unidade = "pacote";
                        break;
                    default:
                        quantidade = Math.Max(1, ArredondarParaCima(pessoas / produto.Rendimento * fator));
                        unidade = "unidade";
                        break;
                }

                AdicionarItemCompra(resultado, produto.Nome, produto.Categoria, quantidade, unidade, quantidade * (double)produto.Preco,
                    bebidaAlcoolica: produto.Categoria == CategoriaItem.Bebida && produto.Alcoolico);
            }
        }

        // 10 / 3 * 1,2 dá 4,000000000000001 em ponto flutuante: sem arredondar antes, o Ceiling pediria uma unidade a mais.
        private static double ArredondarParaCima(double valor) => Math.Ceiling(Math.Round(valor, 9));

        private async Task CarregarPrecosAsync()
        {
            if (_precosCache != null) return;

            try
            {
                var precosNoBanco = (await _precoProdutoRepository.ObterTodos()).ToList();

                if (precosNoBanco.Count > 0)
                {
                    _precosCache = precosNoBanco.ToDictionary(
                        p => p.NomeProduto,
                        p => (double)p.ValorPorKg);
                }
                else
                {
                    _precosCache = new Dictionary<string, double>(PrecosMediosFallback);
                }
            }
            catch
            {
                _precosCache = new Dictionary<string, double>(PrecosMediosFallback);
            }
        }

        private static double ConsumoPetiscoPorPeso(Petisco petisco, List<Petisco> escolhidos)
        {
            if (GrupoLinguica.Contains(petisco))
                return ConsumoPetiscoPorPessoa / escolhidos.Count(GrupoLinguica.Contains);

            double teto = PetiscosFortes.Contains(petisco) ? ConsumoPetiscoForte : ConsumoPetiscoPorPessoa;
            return Math.Min(teto, ConsumoTotalPetiscosPorPessoa / Math.Max(1, escolhidos.Count(GrupoPetiscoPorPeso.Contains)));
        }

        private static double FracaoQueComeCarne(Convidados c)
        {
            int total = c.CalcularTotalPessoas();
            if (total <= 0) return 1.0;
            return 1.0 - (Math.Clamp(c.NaoComemCarne, 0, total) / (double)total);
        }

        private double CalcularPesoTotal(QuantidadesPorPorcao c)
        {
            return ((c.Homens * ConsumoHomem) +
                    (c.Mulheres * ConsumoMulher) +
                    (c.Criancas * ConsumoCrianca));
        }

        private void AdicionarItemCompra(Resultado resultado, string nome, CategoriaItem categoria, double quantidade, string unidade, double valorAproximado, bool bebidaAlcoolica = false)
        {
            resultado.ListaDeCompras.Add(new ItemCompra
            {
                NomeEvento = resultado.NomeEvento,
                Nome = ObterNomeExibicao(nome),
                Categoria = categoria,
                Quantidade = quantidade,
                UnidadeMedida = unidade,
                ValorAproximado = valorAproximado,
                Comprado = false,
                BebidaAlcoolica = bebidaAlcoolica
            });
        }

        public static string ObterNomeExibicao(string nomeEnum)
        {
            return nomeEnum switch
            {
                "ContraFile"    => "Contra Filé",
                "FileMignon"    => "Filé Mignon",
                "PicanhaSuina"  => "Picanha Suína",
                "CopaLombo"     => "Copa Lombo",
                "FileMignonSuino" => "Filé Mignon Suíno",
                "Sobrecoxa"     => "Sobre Coxa",
                "CoxinhaDaAsa"  => "Coxinha da Asa",
                "FileDePeito"   => "Filé de Peito",
                "PaoDeAlho"     => "Pão de Alho",
                "Coracaozinho"  => "Coraçãozinho",
                "Salsichao"     => "Salsichão",
                "Linguica"      => "Linguiça",
                "Pao"           => "Pão",
                "QueijoCoalho"  => "Queijo Coalho",
                "BatataAssada"  => "Batata Assada",
                "AbacaxiAssado" => "Abacaxi Assado",
                "SalGrosso"     => "Sal Grosso",
                "CoxaoMole"     => "Coxão Mole",
                "CoxaoDuro"     => "Coxão Duro",
                "BistecaSuina"  => "Bisteca Suína",
                "JoelhoSuino"   => "Joelho Suíno",
                "FrangoInteiro" => "Frango Inteiro",
                "LinguicaCalabresa" => "Linguiça Calabresa",
                "LinguicaToscana"   => "Linguiça Toscana",
                "LinguicaSuina"     => "Linguiça Suína",
                "LinguicaCuiabana"  => "Linguiça Cuiabana",
                "PaoDeQueijo"       => "Pão de Queijo",
                "MilhoAssado"       => "Milho Assado",
                "Agua"              => "Água",
                "BifeAncho"         => "Bife Ancho",
                "BifeChorizo"       => "Bife Chorizo",
                "FrangoPassarinho"  => "Frango a Passarinho",
                "AguaDeCoco"        => "Água de Coco",
                "LinguaBovina"      => "Língua Bovina",
                "Leitao"            => "Leitão",
                "PapadaSuina"       => "Papada Suína",
                "FileDeCoxa"        => "Filé de Coxa",
                "MeioDaAsa"         => "Meio da Asa",
                "PeitoComOsso"      => "Peito com Osso",
                "BananaAssada"      => "Banana Assada",
                "BolinhoDeAipim"    => "Bolinho de Aipim",
                "PimentaBiquinho"   => "Pimenta Biquinho",
                "AlhoFrito"         => "Alho Frito",
                "Isotonico"         => "Isotônico",
                "Energetico"        => "Energético",
                "CopoDescartavel"   => "Copo Descartável",
                "PratoDescartavel"  => "Prato Descartável",
                "PapelAluminio"     => "Papel Alumínio",
                "PalitoDeChurrasco" => "Palito de Churrasco",
                "GarfoDescartavel"  => "Garfo Descartável",
                "FacaDescartavel"   => "Faca Descartável",
                "AneisDeCebola"     => "Anéis de Cebola",
                "BatataFrita"       => "Batata Frita",
                "PolentaFrita"      => "Polenta Frita",
                "MolhoBarbecue"     => "Molho Barbecue",
                "MolhoChimichurri"  => "Molho Chimichurri",
                "PimentaDoReino"    => "Pimenta do Reino",
                "CebolaAssada"      => "Cebola Assada",
                "PimentaoAssado"    => "Pimentão Assado",
                "BolinhoDeQueijo"   => "Bolinho de Queijo",
                "BolinhoDeBacalhau" => "Bolinho de Bacalhau",
                "MolhoDeAlho"       => "Molho de Alho",
                "MolhoDePimenta"    => "Molho de Pimenta",
                "MaioneseVerde"     => "Maionese Verde",
                "Paprica"           => "Páprica",
                "Oregano"           => "Orégano",
                "AlhoPicado"        => "Alho Picado",
                "TemperoProntoParaCarne" => "Tempero Pronto para Carne",
                "MolhoIngles"       => "Molho Inglês",
                "Limao"             => "Limão",
                "TemperoVerde"      => "Tempero Verde",
                "SalDeParrilla"     => "Sal de Parrilla",
                "AzeiteDeOliva"     => "Azeite de Oliva",
                "MostardaComMel"    => "Mostarda e Mel",
                "Alcool"            => "Álcool",
                "FosforoIsqueiro"   => "Fósforo/Isqueiro",
                "SacoDeLixo"        => "Saco de Lixo",
                "ToalhaDePapel"     => "Toalha de Papel",
                "CervejaSemAlcool"  => "Cerveja Sem Álcool",
                "ChaGelado"         => "Chá Gelado",
                "AguaComGas"        => "Água com Gás",
                "MaioneseDeBatata"  => "Maionese de Batata",
                "CostelaDeCordeiro" => "Costela de Cordeiro",
                "PernilDeCordeiro"  => "Pernil de Cordeiro",
                "PaletaDeCordeiro"  => "Paleta de Cordeiro",
                "CarreDeCordeiro"   => "Carré de Cordeiro",
                "PaletaBovina"      => "Paleta Bovina",
                "PaletaSuina"       => "Paleta Suína",
                _               => nomeEnum
            };
        }

        private void ProcessarCategoria<T>(List<T> cortes, CategoriaItem categoria, double pesoTotal, int totalCortes, Resultado res)
        {
            if (totalCortes == 0) return;

            double pesoPorItem = pesoTotal / totalCortes;

            foreach (var corte in cortes)
            {
                string nome = corte?.ToString() ?? "Item";
                AdicionarItemCompra(res, nome, categoria, pesoPorItem, "kg", pesoPorItem * ObterPrecoMedio(nome));
            }
        }

        private double ObterPrecoMedio(string nomeItem)
        {
            if (_precosCache != null && _precosCache.TryGetValue(nomeItem, out double precoCache))
                return precoCache;

            if (PrecosMediosFallback.TryGetValue(nomeItem, out double precoFallback)) return precoFallback;
            if (_semReferencia != null)
            {
                _semReferencia.Add(CardapiosPorOrcamento.NomeDaReferencia(nomeItem));
                return 0;
            }
            return PrecoPadrao;
        }
    }
}
