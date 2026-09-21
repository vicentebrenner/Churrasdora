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
        // Antes era "ConsumoIdoso" (card #19) -- essa pessoa não é mais "idosa", é um adulto que
        // não bebe álcool (afeta o cálculo de BEBIDA, ver card #13 abaixo). Pra carne continua
        // sendo tratado como um adulto qualquer -- como o formulário não pergunta o gênero dessa
        // pessoa, usa a média entre Homem (0.5) e Mulher (0.3) em vez de presumir um dos dois.
        private const double ConsumoAdultoSemAlcool = 0.4;
        private const double ConsumoMulher = 0.3;
        private const double ConsumoCrianca = 0.2;
        private const double ConsumoPetiscoPorPessoa = 0.15;
        private const double ProporcaoFrangoSuino = 0.3;
        // Cordeiro (2026-09-21) -- tratado como "extra" igual Frango/Suíno quando tem Bovino, mas
        // com proporção menor (20% em vez de 30%) -- é uma carne mais cara e costuma entrar em
        // porção menor/de "especial" no churrasco, não igual a um segundo prato principal.
        private const double ProporcaoCordeiro = 0.2;
        // Usados só sem carne bovina: nesse caso frango/suíno/cordeiro viram a carne principal e
        // dividem pesoTotalCarne proporcionalmente entre si, em vez do "extra" fixo (ver Calcular()).
        private const double PesoRelativoFrango = 0.7;
        private const double PesoRelativoSuino = 0.85;
        // Entre Frango (0.7) e Suíno (0.85) -- cordeiro tem bastante osso nos cortes populares
        // (costela, pernil com osso), mas menos que frango inteiro proporcionalmente.
        private const double PesoRelativoCordeiro = 0.75;
        private const double RedutorPetisco = 0.9;
        private const double FatorCarvaoGrande = 1.2;
        // Dois tamanhos de saco pra não recomendar sempre o pacote grande em churrascos pequenos
        // (desperdício). Até PesoSacoCarvaoPequeno, usa 1 saco pequeno; acima disso, sacos de 5kg.
        private const double PesoSacoCarvao = 5.0;
        private const double PesoSacoCarvaoPequeno = 3.0;

        // Estimativa de consumo de arroz como acompanhamento (não é o prato principal) — ajustar
        // se não bater com a realidade. Vendido só em pacotes fechados (nunca a granel). Dois
        // tamanhos pelo mesmo motivo do carvão acima; "3kg" não existe como produto real no
        // mercado (testado), por isso o tamanho pequeno é 1kg.
        private const double ConsumoArrozPorPessoa = 0.08;
        private const double PesoPacoteArroz = 5.0;
        private const double PesoPacoteArrozPequeno = 1.0;

        // Peso médio de uma ave inteira resfriada/congelada vendida em supermercado (achado
        // pedindo pra revisar Frango Inteiro: preço é por kg, mas a ave é uma unidade indivisível
        // -- ajustar se não bater com a realidade, é só uma média).
        private const double PesoMedioFrangoInteiroKg = 1.8;

        // Mesmo motivo do Frango Inteiro acima -- Leitão também é comprado como animal inteiro
        // pra assar, nunca por fração de peso (achado ao revisar todos os cortes depois do
        // feedback do dono sobre o Frango Inteiro, card #51). Peso médio de leitão assado
        // (carcaça, já sem parte dos órgãos) -- ajustar se não bater com a realidade.
        private const double PesoMedioLeitaoKg = 7.0;

        private const double PaoPorHomem = 3;
        private const double PaoPorAdultoSemAlcool = 2;
        private const double PaoPorMulher = 2;
        private const double PaoPorCrianca = 1;
        private const double PrecoPadrao = 30.00;

        // Card #13 (cálculo de bebidas). Consumo base fixo por pessoa pro evento inteiro -- SEM
        // fator de duração ainda (isso é o card #27, que vai escalar carne E bebida juntos pela
        // duração do evento quando esse campo existir no formulário). Cerveja só entra pra quem
        // bebe álcool (Homens+Mulheres); Refrigerante é a alternativa não-alcoólica de quem não
        // bebe (Crianças+AdultosSemAlcool); Suco só pras crianças. Cada bebida vira uma unidade de
        // compra real (lata/garrafa) de tamanho fixo, arredondando pra cima -- mesmo padrão de
        // conversão kg-total→pacotes já usado pro Arroz/Carvão acima.
        private const double ConsumoCervejaPorAdultoMl = 1000;
        private const double TamanhoLataCervejaMl = 350;

        // Água é pra todo mundo, mas não na mesma taxa: quem bebe álcool (Homens+Mulheres) já
        // mata boa parte da sede/bebida com a cerveja, então consome bem menos água pura --
        // dar a taxa cheia pra esse grupo também inflava a compra à toa (feedback do dono).
        // "AdultosSemAlcool" só significa isso mesmo -- não bebe álcool -- não é "bebe menos de
        // tudo", então continua na taxa cheia igual às Crianças.
        private const double ConsumoAguaReduzidoPorPessoaMl = 250;
        private const double ConsumoAguaPorPessoaMl = 500;
        private const double TamanhoGarrafaAguaMl = 500;

        private const double ConsumoRefrigerantePorPessoaMl = 600;
        private const double TamanhoGarrafaRefrigeranteMl = 2000;

        private const double ConsumoSucoPorCriancaMl = 300;
        private const double TamanhoGarrafaSucoMl = 1000;

        // Vinho é uma bebida extra/opcional pra quem já bebe álcool (não substitui a cerveja,
        // então consumo bem menor por pessoa). Água de Coco é opcional pra todo mundo, também em
        // quantidade pequena (não é a hidratação principal do evento, é um extra).
        private const double ConsumoVinhoPorAdultoMl = 150;
        private const double TamanhoGarrafaVinhoMl = 750;

        private const double ConsumoAguaDeCocoPorPessoaMl = 300;
        private const double TamanhoGarrafaAguaDeCocoMl = 1000;

        // Isotônico e Energético (card #51) -- extras opcionais pra todo mundo, mesmo padrão da
        // Água de Coco. Energético em quantidade bem menor (bebida forte, ninguém toma litros).
        private const double ConsumoIsotonicoPorPessoaMl = 250;
        private const double TamanhoGarrafaIsotonicoMl = 500;
        private const double ConsumoEnergeticoPorPessoaMl = 100;
        private const double TamanhoLataEnergeticoMl = 250;

        // Achado do dono (card #53, 2026-09-18): existem garrafas de 2L de energético (Baly,
        // Elev...) por ~R$8-12, MUITO mais em conta por litro que a lata de 250ml (uma lata
        // sozinha já custa quase o preço de uma garrafa de 2L inteira). Troca pra garrafa assim
        // que passar de 1 lata -- diferente do padrão Arroz/Carvão (que só troca pro tamanho
        // grande quando o pequeno não é mais suficiente), aqui até uma necessidade pequena já
        // compensa comprar a garrafa por causa da desproporção de preço por ml.
        private const double TamanhoGarrafaEnergeticoGrandeMl = 2000;

        // Bebidas novas (card #59 fase 2, 2026-09-21) -- testadas ao vivo. Cerveja Sem Álcool:
        // mesmo público/consumo da Cerveja normal (Homens+Mulheres, quem gosta do sabor de
        // cerveja), mas NÃO entra na divisão de custo alcoólico do card #52 (ver
        // NOMES_BEBIDA_ALCOOLICA em app.js, só lista Cerveja/Vinho/Ice). Chá Gelado: opcional pra
        // todo mundo, mesma taxa do Refrigerante. Ice: mesmo público da Cerveja (é bebida
        // alcoólica de verdade, ENTRA na divisão de custo alcoólico), mas consumida em menor
        // quantidade (bebida mais doce/forte, não uma "cerveja substituta" 1-pra-1). Água com Gás:
        // extra opcional pra todo mundo -- NUNCA reaproveitar a lógica de galão de 5L da Água
        // normal (AguaGalao, card #53), confirmado ao vivo que não existe formato galão pra água
        // com gás no mercado -- fica só na garrafinha pequena, mesmo padrão da Água de Coco.
        private const double ConsumoCervejaSemAlcoolPorAdultoMl = 1000;
        private const double TamanhoLataCervejaSemAlcoolMl = 350;

        private const double ConsumoChaGeladoPorPessoaMl = 600;
        private const double TamanhoGarrafaChaGeladoMl = 1500;

        private const double ConsumoIcePorAdultoMl = 500;
        private const double TamanhoLataIceMl = 269;

        private const double ConsumoAguaComGasPorPessoaMl = 300;
        private const double TamanhoGarrafaAguaComGasMl = 500;

        // Gelo (card #51) -- pra resfriar bebidas na caixa térmica/isopor, não é gelo de consumo
        // direto. Estimativa de ~0,7kg por pessoa pro evento inteiro -- ajustar se não bater com
        // a realidade.
        private const double ConsumoGeloPorPessoaKg = 0.7;
        private const double PesoSacoGeloKg = 5.0;

        // Molhos (card #59, 2026-09-21) -- condimento de MESA (cada um usa no próprio prato ao
        // servir), por isso continua escalando por PESSOA, mesmo espírito do Ketchup/Maionese.
        // Molho (garrafa 280-400g): 1 garrafa serve 12 pessoas.
        private const double PessoasPorGarrafaMolho = 12.0;

        // Temperos (card #59, 2026-09-21) -- diferente de Molho, tempero vai DIRETO NA CARNE
        // antes/durante o preparo -- por isso escala pelo PESO DE CARNE REALMENTE SELECIONADA
        // (resultado.TotalCarneKg), não por pessoa (achado do dono: dois churrascos com o mesmo
        // nº de convidados mas quantidade de carne diferente precisam de tempero diferente, não
        // do mesmo jeito que bebida/petisco escalam com gente). Sal Grosso: ~15g de sal por kg
        // de carne (regra clássica de churrasco brasileiro, "1 colher de sopa rasa por kg"),
        // comprado em pacotes de 1kg (não existe fracionado no mercado). Pimenta do Reino: usada
        // bem mais esparsamente que sal (só uma polvilhada leve, não em toda a carne) -- 1 pote
        // pequeno (30-60g) rende pra ~25kg de carne (mesma regra usada pros outros temperos "de
        // guarnição pequena" abaixo -- ver KgCarnePorUnidadeTemperoPequeno).
        private const double KgSalGrossoPorKgCarne = 0.015;

        // Fase 2 (card #59, 2026-09-21) -- mesmo raciocínio do Sal Grosso (escala por carne, não
        // por pessoa), mas vendidos por PESO (não em pote/pacote fechado) -- Alho Picado usado em
        // quantidade um pouco menor que sal (~20g/kg de carne); Limão espremido na carne
        // (~30g/kg, ~1 limão a cada 3kg de carne).
        private const double KgAlhoPicadoPorKgCarne = 0.02;
        private const double KgLimaoPorKgCarne = 0.03;

        // Temperos "de guarnição pequena" (pote/pacote/garrafa pequena, usados esparsamente, só
        // uma polvilhada/borrifada) -- mesma regra pra todos: 1 unidade rende pra ~25kg de carne.
        // Agrupados num conjunto só (em vez de uma constante por item) porque a regra é IDÊNTICA
        // pra todos -- só a unidade de exibição (pote/pacote/garrafa) muda por item, ver
        // UnidadeTemperoPequeno logo abaixo.
        private const double KgCarnePorUnidadeTemperoPequeno = 25.0;
        private static readonly HashSet<string> TemperosDeGuarnicaoPequena = new()
        {
            "PimentaDoReino", "PimentaBiquinho", "AlhoFrito", "Paprica", "Alecrim",
            "Oregano", "Cominho", "TemperoProntoParaCarne", "MolhoIngles",
            // Ajuste de ingredientes (2026-09-21) -- mesma regra dos demais (1 unidade rende pra
            // ~25kg de carne). Cominho acima é mantido só pra churrascos antigos que já tinham esse
            // índice salvo -- não aparece mais na tela (ver OrdemExibicaoTempero em app.js).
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

        // Água em galão de 5L (card #53, 2026-09-18) -- ~R$7-13 o galão contra R$1,69 a garrafa
        // de 500ml, bem mais em conta por litro pra churrasco grande. Diferente do Energético: o
        // preço por ml da garrafinha de água não é tão desproporcional (a diferença só compensa
        // de verdade quando a necessidade já é grande), por isso o limite pra trocar é o tamanho
        // do PRÓPRIO galão (5L) -- abaixo disso continua em garrafinhas avulsas pra não recomendar
        // um galão de 5L quase inteiro sobrando pra um churrasco pequeno.
        private const double TamanhoGalaoAguaMl = 5000;

        private readonly IPrecoProdutoRepository _precoProdutoRepository;

        // Mesma fonte que popula o banco no primeiro start (ver Program.cs); usado aqui só
        // enquanto a tabela PrecoProdutos está vazia (antes do scraper rodar).
        private static readonly Dictionary<string, double> PrecosMediosFallback =
            PrecosFallback.Itens.ToDictionary(item => item.Nome, item => (double)item.Valor);

        // Cache em memória por instância (Scoped = por requisição), evita múltiplas queries ao banco.
        private Dictionary<string, double>? _precosCache;

        public CalculadoraService(IPrecoProdutoRepository precoProdutoRepository)
        {
            _precoProdutoRepository = precoProdutoRepository;
        }

        public async Task<Resultado> Calcular(Configuracao config, Convidados convidados, string nomeEvento)
        {
            await CarregarPrecosAsync();

            var resultado = new Resultado
            {
                NomeEvento = nomeEvento
            };

            // Mais de 3 tipos de petiscos: assume-se que as pessoas comem menos carne, aplica -10%.
            double redutorPetisco = config.Petiscos.Count > 3 ? RedutorPetisco : 1.0;

            // Clamp defensivo: o formulário já limita 0-100, mas não confiamos só no client.
            double fatorMargem = 1.0 + (Math.Clamp(config.MargemExtra, 0, 100) / 100.0);

            // Resultado.TotalCarneKg é propriedade calculada a partir de ListaDeCompras (ver
            // Resultado.cs) -- pesoTotalCarne abaixo é só o ORÇAMENTO TEÓRICO (baseado em
            // convidados) usado pra distribuir entre bovino/frango/suíno/cordeiro. Carvão (mais
            // abaixo) usa resultado.TotalCarneKg, não pesoTotalCarne -- carvão é proporcional à
            // carne REALMENTE selecionada, não ao orçamento teórico (2026-09-22).
            double pesoTotalCarne = CalcularPesoTotal(convidados) * redutorPetisco * fatorMargem;

            // Com bovina selecionada: ela recebe o total, frango/suíno/cordeiro (se também
            // escolhidos) entram como um extra por cima do total (30% frango/suíno, 20% cordeiro).
            // Sem bovina: frango/suíno/cordeiro viram a carne principal, então dividem
            // pesoTotalCarne proporcionalmente entre si (por peso relativo) — evita cada um ficar
            // preso a uma fração fixa baixa e resultar numa quantidade pouco realista quando só há
            // uma carne.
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

            // Leitão sai do ProcessarCategoria genérico pelo mesmo motivo do Frango Inteiro
            // abaixo -- conversão pra número de animais inteiros, não fração de peso em kg.
            bool temLeitao = config.CortesSuinos.Contains(CorteSuino.Leitao);
            var cortesSuinosPorPeso = temLeitao
                ? config.CortesSuinos.Where(c => c != CorteSuino.Leitao).ToList()
                : config.CortesSuinos;
            ProcessarCategoria(cortesSuinosPorPeso, CategoriaItem.CarneSuina, pesoSuino, config.CortesSuinos.Count, resultado);

            if (temLeitao)
            {
                double pesoDestinadoSuino = pesoSuino / config.CortesSuinos.Count;
                double qtdLeitoes = Math.Ceiling(pesoDestinadoSuino / PesoMedioLeitaoKg);
                double valorLeitao = qtdLeitoes * PesoMedioLeitaoKg * ObterPrecoMedio("Leitao");
                AdicionarItemCompra(resultado, "Leitao", CategoriaItem.CarneSuina, qtdLeitoes, "unidade", valorLeitao);
            }

            // Frango Inteiro é o único corte vendido como unidade indivisível (a ave inteira),
            // não em qualquer fração de peso -- ninguém compra "1,8kg de frango inteiro", compra
            // aves inteiras (o preço É por kg no caixa, mas cada ave pesa uma quantidade diferente
            // e variável). Por isso sai do ProcessarCategoria genérico (que sempre deixa em "kg",
            // certo pra cortes soltos tipo Coxa/Peito) e recebe conversão pra número de aves,
            // arredondando pra cima -- mesmo espírito do Abacaxi Assado/Pão já serem por "unidade".
            bool temFrangoInteiro = config.CortesFrango.Contains(CorteFrango.FrangoInteiro);
            var cortesFrangoPorPeso = temFrangoInteiro
                ? config.CortesFrango.Where(c => c != CorteFrango.FrangoInteiro).ToList()
                : config.CortesFrango;
            ProcessarCategoria(cortesFrangoPorPeso, CategoriaItem.CarneFrango, pesoFrango, config.CortesFrango.Count, resultado);

            if (temFrangoInteiro)
            {
                double pesoDestinado = pesoFrango / config.CortesFrango.Count;
                double qtdAves = Math.Ceiling(pesoDestinado / PesoMedioFrangoInteiroKg);
                double valorFrangoInteiro = qtdAves * PesoMedioFrangoInteiroKg * ObterPrecoMedio("FrangoInteiro");
                AdicionarItemCompra(resultado, "FrangoInteiro", CategoriaItem.CarneFrango, qtdAves, "unidade", valorFrangoInteiro);
            }

            int totalPessoas = convidados.CalcularTotalPessoas();
            foreach (var petisco in config.Petiscos)
            {
                string nome = petisco.ToString();
                double precoMedio = ObterPrecoMedio(nome);

                if (nome == "Pao")
                {
                    // Preço fixo de R$ 1,00 (pão francês de padaria) — não vem do scraper.
                    double qtd = ((convidados.Homens * PaoPorHomem) +
                                  (convidados.AdultosSemAlcool * PaoPorAdultoSemAlcool) +
                                  (convidados.Mulheres * PaoPorMulher) +
                                  (convidados.Criancas * PaoPorCrianca)) * fatorMargem;
                    double valor = qtd * 1.00;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "unidade", valor);
                }
                else if (nome == "AbacaxiAssado")
                {
                    // 1 unidade serve 10 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 10.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "unidade", valor);
                }
                else if (nome == "PaoDeAlho")
                {
                    // 1 pacote serve 4 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 4.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "QueijoCoalho")
                {
                    // 1 pacote serve 4 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 4.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "Maionese")
                {
                    // 1 pote (500g) serve 10 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 10.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pote", valor);
                }
                else if (nome == "Farofa")
                {
                    // 1 pacote (500g) serve 15 pessoas
                    double qtd = Math.Ceiling(totalPessoas / 15.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "Coxinha")
                {
                    // Vendida em pacote fechado (congelado), não a granel -- 1 pacote serve 5
                    // pessoas (porção de festa, unidades pequenas).
                    double qtd = Math.Ceiling(totalPessoas / 5.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "SalGrosso")
                {
                    // Mantido aqui só pra churrascos ANTIGOS que já tinham esse índice salvo em
                    // Petiscos -- a partir do card #59 (2026-09-21), a tela só oferece esse item
                    // via Temperos (ver loop de config.Temperos abaixo, mesma regra de kg de sal
                    // por kg de carne). Usa resultado.TotalCarneKg (carne REALMENTE selecionada e
                    // já adicionada em ListaDeCompras até aqui), não pesoTotalCarne (que é só o
                    // orçamento teórico baseado em convidados, poderia sugerir sal mesmo sem
                    // nenhum corte escolhido).
                    double qtd = Math.Ceiling(resultado.TotalCarneKg * KgSalGrossoPorKgCarne) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "kg", valor);
                }
                else if (nome == "Kibe")
                {
                    // Vendido em pacote fechado (congelado), não a granel -- mesmo padrão da
                    // Coxinha: 1 pacote serve 5 pessoas.
                    double qtd = Math.Ceiling(totalPessoas / 5.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "Croquete" || nome == "BolinhoDeQueijo" || nome == "BolinhoDeBacalhau")
                {
                    // Fase 2 (card #59, 2026-09-21) -- vendidos em pacote fechado (congelado), não
                    // a granel, mesmo padrão da Coxinha/Kibe: 1 pacote serve 5 pessoas.
                    // BolinhoDeQueijo não tem produto real encontrado em nenhuma das 3 fontes
                    // (testado ao vivo) -- preço só em PrecosFallback.cs, sem entrada no scraper.
                    double qtd = Math.Ceiling(totalPessoas / 5.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "PimentaBiquinho")
                {
                    // Condimento/guarnição em pote de conserva, consumido em pouca quantidade --
                    // 1 pote serve 15 pessoas (mesma taxa do Sal Grosso).
                    double qtd = Math.Ceiling(totalPessoas / 15.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pote", valor);
                }
                else if (nome == "AlhoFrito")
                {
                    // Guarnição consumida em pouca quantidade -- 1 pacote pequeno serve 15 pessoas.
                    double qtd = Math.Ceiling(totalPessoas / 15.0) * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "pacote", valor);
                }
                else if (nome == "Arroz")
                {
                    // Vendido só em pacote fechado (nunca a granel). Dois tamanhos pra não
                    // recomendar sempre o pacote de 5kg num churrasco pequeno: usa 1kg quando o
                    // total necessário cabe nele, senão pacotes de 5kg arredondando pra cima
                    // (mesmo padrão do cálculo de sacos de carvão logo abaixo).
                    double totalArrozKg = totalPessoas * ConsumoArrozPorPessoa;
                    double qtd; double valor; string unidade;
                    if (totalArrozKg <= PesoPacoteArrozPequeno)
                    {
                        qtd = fatorMargem;
                        valor = qtd * ObterPrecoMedio("Arroz1kg");
                        unidade = "pacote de 1kg";
                    }
                    else
                    {
                        qtd = Math.Ceiling(totalArrozKg / PesoPacoteArroz) * fatorMargem;
                        valor = qtd * precoMedio; // precoMedio = preço do pacote de 5kg (nome == "Arroz")
                        unidade = "pacote de 5kg";
                    }
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, unidade, valor);
                }
                else
                {
                    double qtd = totalPessoas * ConsumoPetiscoPorPessoa * fatorMargem;
                    double valor = qtd * precoMedio;
                    AdicionarItemCompra(resultado, nome, CategoriaItem.Petisco, qtd, "kg", valor);
                }
            }

            // Bug achado pelo dono (2026-09-22): usava pesoTotalCarne (orçamento TEÓRICO baseado só
            // em convidados) em vez da carne REALMENTE selecionada -- mesma classe de bug já
            // corrigida pros Temperos (ver resultado.TotalCarneKg acima). Consequência dupla: 1)
            // recomendava carvão mesmo sem nenhum corte de carne escolhido (nada pra assar); 2)
            // superestimava/subestimava o carvão sempre que a carne real selecionada divergisse do
            // orçamento teórico. resultado.TotalCarneKg já reflete a margem extra (fatorMargem já
            // embutido nos pesos de cada corte processado acima) -- não precisa multiplicar de novo.
            if (config.CalcularCarvao && resultado.TotalCarneKg > 0)
            {
                // Mais de 10kg de carne: churrasco possivelmente mais longo, queima mais carvão (+20%).
                double fatorCarvao = resultado.TotalCarneKg >= 10.0 ? FatorCarvaoGrande : 1.0;
                double totalCarvaoKg = resultado.TotalCarneKg * fatorCarvao;

                // Dois tamanhos de saco pra não recomendar sempre o de 5kg num churrasco pequeno:
                // usa 1 saco de 3kg quando o total cabe nele, senão sacos de 5kg arredondando pra
                // cima (não se vende saco fracionado, ex: precisa de 6kg = leva 2 sacos de 5kg).
                string unidadeCarvao; double precoCarvao;
                if (totalCarvaoKg <= PesoSacoCarvaoPequeno)
                {
                    resultado.SacosCarvao = 1;
                    unidadeCarvao = "saco de 3kg";
                    precoCarvao = ObterPrecoMedio("Carvao3kg");
                }
                else
                {
                    resultado.SacosCarvao = (int)Math.Ceiling(totalCarvaoKg / PesoSacoCarvao);
                    unidadeCarvao = "saco de 5kg";
                    precoCarvao = ObterPrecoMedio("Carvão");
                }

                AdicionarItemCompra(resultado, "Carvão", CategoriaItem.Outros, resultado.SacosCarvao, unidadeCarvao, resultado.SacosCarvao * precoCarvao);
            }

            // Card #13. Cada bebida só entra se o dono escolheu ela (checkbox tipo Petiscos, não
            // é mais um "tudo ou nada"). O "público-alvo" de cada uma é só a hipótese mais comum
            // de quem bebe aquilo (ex: cerveja = quem bebe álcool) -- mas se esse grupo específico
            // vier vazio (ex: churrasco só de Homens/Mulheres e a pessoa marca Suco mesmo sem
            // nenhuma criança), cai pra todo mundo em vez de sumir sem explicação. Escolher a
            // bebida e ela não aparecer na lista seria muito mais confuso do que ela aparecer
            // calculada de forma mais genérica.
            foreach (var bebida in config.Bebidas)
            {
                string nomeBebida = bebida.ToString();

                if (nomeBebida == "Cerveja")
                {
                    int publico = convidados.Homens + convidados.Mulheres;
                    if (publico == 0) publico = totalPessoas;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoCervejaPorAdultoMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoLataCervejaMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "lata de 350ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Agua")
                {
                    if (totalPessoas == 0) continue;

                    // Taxa reduzida pra quem bebe álcool (já hidrata/bebe boa parte com a
                    // cerveja), taxa cheia pro resto (Crianças + AdultosSemAlcool).
                    int adultosQueBebem = convidados.Homens + convidados.Mulheres;
                    int restante = totalPessoas - adultosQueBebem;
                    double totalMl = ((adultosQueBebem * ConsumoAguaReduzidoPorPessoaMl) +
                                       (restante * ConsumoAguaPorPessoaMl)) * fatorMargem;

                    // Card #53: churrasco grande sai bem mais barato em galão de 5L do que em
                    // garrafinhas de 500ml -- só troca quando a necessidade já bate o galão
                    // inteiro, senão fica em garrafinhas (ver comentário de TamanhoGalaoAguaMl).
                    if (totalMl > TamanhoGalaoAguaMl)
                    {
                        double qtdGalao = Math.Ceiling(totalMl / TamanhoGalaoAguaMl);
                        AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtdGalao, "galão de 5L", qtdGalao * ObterPrecoMedio("AguaGalao"));
                    }
                    else
                    {
                        double qtd = Math.Ceiling(totalMl / TamanhoGarrafaAguaMl);
                        AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 500ml", qtd * ObterPrecoMedio(nomeBebida));
                    }
                }
                else if (nomeBebida == "Refrigerante")
                {
                    int publico = convidados.Criancas + convidados.AdultosSemAlcool;
                    if (publico == 0) publico = totalPessoas;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoRefrigerantePorPessoaMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoGarrafaRefrigeranteMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 2L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Suco")
                {
                    // Motivo do fallback: sem ele, marcar "Suco" num churrasco sem nenhuma
                    // criança cadastrada resultava num item que nunca aparecia -- confuso pra
                    // quem marcou o checkbox esperando ver o item na lista.
                    int publico = convidados.Criancas;
                    if (publico == 0) publico = totalPessoas;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoSucoPorCriancaMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoGarrafaSucoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 1L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Vinho")
                {
                    // Bebida extra pra quem já bebe álcool, não substitui a cerveja.
                    int publico = convidados.Homens + convidados.Mulheres;
                    if (publico == 0) publico = totalPessoas;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoVinhoPorAdultoMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoGarrafaVinhoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 750ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "AguaDeCoco")
                {
                    // Extra opcional pra todo mundo, quantidade pequena (não é a hidratação
                    // principal do evento -- essa continua sendo a Água normal).
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoAguaDeCocoPorPessoaMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoGarrafaAguaDeCocoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 1L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Isotonico")
                {
                    // Extra opcional pra todo mundo, mesmo padrão da Água de Coco.
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoIsotonicoPorPessoaMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoGarrafaIsotonicoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 500ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Energetico")
                {
                    // Extra opcional pra todo mundo, quantidade pequena (bebida forte, não é
                    // pra tomar litros dela no evento).
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoEnergeticoPorPessoaMl * fatorMargem;

                    // Card #53: a lata de 250ml já custa quase o preço de uma garrafa de 2L
                    // inteira -- troca pra garrafa assim que passar de 1 lata (ver comentário de
                    // TamanhoGarrafaEnergeticoGrandeMl pra entender por que o limite é tão baixo
                    // aqui, diferente da Água).
                    if (totalMl > TamanhoLataEnergeticoMl)
                    {
                        double qtdGarrafa = Math.Ceiling(totalMl / TamanhoGarrafaEnergeticoGrandeMl);
                        AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtdGarrafa, "garrafa de 2L", qtdGarrafa * ObterPrecoMedio("Energetico2L"));
                    }
                    else
                    {
                        double qtd = Math.Ceiling(totalMl / TamanhoLataEnergeticoMl);
                        AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "lata de 250ml", qtd * ObterPrecoMedio(nomeBebida));
                    }
                }
                else if (nomeBebida == "CervejaSemAlcool")
                {
                    // Mesmo público da Cerveja normal (quem gosta do sabor, sem querer o álcool).
                    int publico = convidados.Homens + convidados.Mulheres;
                    if (publico == 0) publico = totalPessoas;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoCervejaSemAlcoolPorAdultoMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoLataCervejaSemAlcoolMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "lata de 350ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "ChaGelado")
                {
                    // Opcional pra todo mundo, mesma taxa do Refrigerante.
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoChaGeladoPorPessoaMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoGarrafaChaGeladoMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 1,5L", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "Ice")
                {
                    // Mesmo público da Cerveja (bebida alcoólica) -- consumida em menor
                    // quantidade que cerveja (mais doce/forte, não é "cerveja substituta" 1-pra-1).
                    int publico = convidados.Homens + convidados.Mulheres;
                    if (publico == 0) publico = totalPessoas;
                    if (publico == 0) continue;

                    double totalMl = publico * ConsumoIcePorAdultoMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoLataIceMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "lata de 269ml", qtd * ObterPrecoMedio(nomeBebida));
                }
                else if (nomeBebida == "AguaComGas")
                {
                    // Extra opcional pra todo mundo, mesmo padrão da Água de Coco -- SEM o salto
                    // pra formato galão que a Água normal tem (card #53), confirmado ao vivo que
                    // esse formato não existe no mercado pra água com gás.
                    if (totalPessoas == 0) continue;

                    double totalMl = totalPessoas * ConsumoAguaComGasPorPessoaMl * fatorMargem;
                    double qtd = Math.Ceiling(totalMl / TamanhoGarrafaAguaComGasMl);
                    AdicionarItemCompra(resultado, nomeBebida, CategoriaItem.Bebida, qtd, "garrafa de 500ml", qtd * ObterPrecoMedio(nomeBebida));
                }
            }

            // Itens Extras (card #51) -- categoria própria (Outros), seleção individual igual
            // Petiscos/Bebidas. Cada item tem sua própria lógica de consumo, bem diferente entre
            // si (peso/duração pro gelo, por pessoa pros descartáveis, quantidade fixa pequena
            // pros itens que "sempre esquece" tipo papel alumínio/acendedor).
            foreach (var itemExtra in config.ItensExtras)
            {
                string nomeExtra = itemExtra.ToString();
                double precoMedioExtra = ObterPrecoMedio(nomeExtra);

                if (nomeExtra == "Gelo")
                {
                    if (totalPessoas == 0) continue;

                    double totalKg = totalPessoas * ConsumoGeloPorPessoaKg * fatorMargem;
                    double qtd = Math.Ceiling(totalKg / PesoSacoGeloKg);
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "saco de 5kg", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "CopoDescartavel")
                {
                    // 1 pacote (~50 unidades) serve 10 pessoas (2 copos/pessoa em média).
                    double qtd = Math.Ceiling(totalPessoas / 10.0) * fatorMargem;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "PratoDescartavel")
                {
                    // 1 pacote (~10 unidades) serve 7 pessoas (considera repetir prato).
                    double qtd = Math.Ceiling(totalPessoas / 7.0) * fatorMargem;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "Guardanapo")
                {
                    // 1 pacote (~50 unidades) serve 12 pessoas.
                    double qtd = Math.Ceiling(totalPessoas / 12.0) * fatorMargem;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "PapelAluminio")
                {
                    // Quantidade fixa pequena -- 1 rolo já dá pra maioria dos churrascos, só
                    // dobra em eventos bem grandes.
                    double qtd = Math.Ceiling(totalPessoas / 20.0) * fatorMargem;
                    if (qtd < 1) qtd = 1;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "rolo", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "PalitoDeChurrasco")
                {
                    // 1 pacote (~50 unidades) serve 10 pessoas (espetinhos/petiscos no palito).
                    double qtd = Math.Ceiling(totalPessoas / 10.0) * fatorMargem;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "Alcool")
                {
                    // Fase 2 (card #59) -- quantidade fixa pequena, mesmo padrão do Papel
                    // Alumínio: 1 frasco já dá pra maioria dos churrascos, só dobra em eventos
                    // bem grandes.
                    double qtd = Math.Ceiling(totalPessoas / 20.0) * fatorMargem;
                    if (qtd < 1) qtd = 1;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "frasco", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "FosforoIsqueiro")
                {
                    // Item "sempre esquece" -- 1 caixa/isqueiro já dura o churrasco inteiro,
                    // dificilmente precisa de mais de 1 mesmo em eventos grandes.
                    double qtd = Math.Ceiling(totalPessoas / 30.0) * fatorMargem;
                    if (qtd < 1) qtd = 1;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "unidade", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "SacoDeLixo")
                {
                    // 1 pacote (10-20 unidades) serve 15 pessoas.
                    double qtd = Math.Ceiling(totalPessoas / 15.0) * fatorMargem;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
                else if (nomeExtra == "ToalhaDePapel")
                {
                    // Mesma taxa do Guardanapo -- 1 pacote/rolo serve 12 pessoas.
                    double qtd = Math.Ceiling(totalPessoas / 12.0) * fatorMargem;
                    AdicionarItemCompra(resultado, nomeExtra, CategoriaItem.Outros, qtd, "pacote", qtd * precoMedioExtra);
                }
            }

            // Molhos e Temperos (card #59, 2026-09-21) -- categorias novas, seleção individual
            // igual Petiscos/Bebidas/Itens Extras.
            foreach (var molho in config.Molhos)
            {
                string nomeMolho = molho.ToString();
                double precoMedioMolho = ObterPrecoMedio(nomeMolho);

                if (nomeMolho == "Vinagrete")
                {
                    // Reposicionado de Petisco (fase 2, card #59) -- mantém a MESMA regra
                    // genérica de petisco a granel por kg que já usava lá (não tinha caso
                    // especial, caía no "else" -- ver ConsumoPetiscoPorPessoa).
                    double qtd = totalPessoas * ConsumoPetiscoPorPessoa * fatorMargem;
                    double valor = qtd * precoMedioMolho;
                    AdicionarItemCompra(resultado, nomeMolho, CategoriaItem.Molho, qtd, "kg", valor);
                }
                else if (nomeMolho == "Maionese")
                {
                    // Reposicionado de Petisco (fase 2, card #59) -- mantém a MESMA regra que já
                    // tinha lá: 1 pote (500g) serve 10 pessoas.
                    double qtd = Math.Ceiling(totalPessoas / 10.0) * fatorMargem;
                    double valor = qtd * precoMedioMolho;
                    AdicionarItemCompra(resultado, nomeMolho, CategoriaItem.Molho, qtd, "pote", valor);
                }
                else
                {
                    // Demais molhos (Barbecue, Chimichurri, de Alho, de Pimenta, Ketchup,
                    // Mostarda, Maionese Verde) -- condimento líquido/pastoso em garrafa
                    // (280-400g), consumido em pouca quantidade -- 1 garrafa serve 12 pessoas.
                    double qtd = Math.Ceiling(totalPessoas / PessoasPorGarrafaMolho) * fatorMargem;
                    double valor = qtd * precoMedioMolho;
                    AdicionarItemCompra(resultado, nomeMolho, CategoriaItem.Molho, qtd, "garrafa", valor);
                }
            }

            foreach (var tempero in config.Temperos)
            {
                string nomeTempero = tempero.ToString();
                double precoMedioTempero = ObterPrecoMedio(nomeTempero);

                // Sem nenhum corte de carne selecionado, não tem o que temperar -- evita mostrar
                // uma linha "0kg"/"0 pote" na lista de compras.
                if (resultado.TotalCarneKg <= 0) continue;

                if (nomeTempero == "SalGrosso")
                {
                    // Escala por CARNE REALMENTE SELECIONADA (resultado.TotalCarneKg, já populado
                    // pelos cortes processados acima), não por pessoa nem pelo orçamento teórico
                    // -- tempero vai direto na carne, ver comentário de KgSalGrossoPorKgCarne.
                    // ~15g de sal por kg de carne, comprado em pacotes de 1kg (não existe fracionado).
                    double qtd = Math.Ceiling(resultado.TotalCarneKg * KgSalGrossoPorKgCarne) * fatorMargem;
                    double valor = qtd * precoMedioTempero;
                    AdicionarItemCompra(resultado, nomeTempero, CategoriaItem.Tempero, qtd, "kg", valor);
                }
                else if (nomeTempero == "AlhoPicado")
                {
                    // Mesma lógica do Sal Grosso acima (escala por carne real) -- vendido por
                    // peso, ~20g de alho por kg de carne.
                    double qtd = Math.Ceiling(resultado.TotalCarneKg * KgAlhoPicadoPorKgCarne) * fatorMargem;
                    double valor = qtd * precoMedioTempero;
                    AdicionarItemCompra(resultado, nomeTempero, CategoriaItem.Tempero, qtd, "kg", valor);
                }
                else if (nomeTempero == "Limao")
                {
                    // Mesma lógica do Sal Grosso acima -- vendido por peso (kg), espremido na
                    // carne, ~30g por kg de carne (~1 limão a cada 3kg de carne).
                    double qtd = Math.Ceiling(resultado.TotalCarneKg * KgLimaoPorKgCarne) * fatorMargem;
                    double valor = qtd * precoMedioTempero;
                    AdicionarItemCompra(resultado, nomeTempero, CategoriaItem.Tempero, qtd, "kg", valor);
                }
                else if (TemperosDeGuarnicaoPequena.Contains(nomeTempero))
                {
                    // Pimenta do Reino, Pimenta Biquinho, Alho Frito, Páprica, Alecrim, Orégano,
                    // Cominho, Tempero Pronto pra Carne, Molho Inglês -- todos usados bem
                    // esparsamente (pote/pacote/garrafa pequena), mesma regra: 1 unidade rende
                    // pra ~25kg de carne. Ver UnidadeTemperoPequeno pra unidade de cada.
                    double qtd = Math.Ceiling(resultado.TotalCarneKg / KgCarnePorUnidadeTemperoPequeno) * fatorMargem;
                    double valor = qtd * precoMedioTempero;
                    AdicionarItemCompra(resultado, nomeTempero, CategoriaItem.Tempero, qtd, UnidadeTemperoPequeno[nomeTempero], valor);
                }
            }

            // Divide o custo total só entre as pessoas que pagam (não todos os convidados).
            resultado.CalcularDivisaoPorPagante(convidados);

            return resultado;
        }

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
                // Fallback em caso de falha na consulta ao banco, para não quebrar a calculadora.
                _precosCache = new Dictionary<string, double>(PrecosMediosFallback);
            }
        }

        private double CalcularPesoTotal(Convidados c)
        {
            return ((c.Homens * ConsumoHomem) +
                    (c.AdultosSemAlcool * ConsumoAdultoSemAlcool) +
                    (c.Mulheres * ConsumoMulher) +
                    (c.Criancas * ConsumoCrianca));
        }

        private void AdicionarItemCompra(Resultado resultado, string nome, CategoriaItem categoria, double quantidade, string unidade, double valorAproximado)
        {
            resultado.ListaDeCompras.Add(new ItemCompra
            {
                NomeEvento = resultado.NomeEvento,
                Nome = ObterNomeExibicao(nome),
                Categoria = categoria,
                Quantidade = quantidade,
                UnidadeMedida = unidade,
                ValorAproximado = valorAproximado,
                Comprado = false
            });
        }

        private string ObterNomeExibicao(string nomeEnum)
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

        // Prioridade: cache (banco/fallback já carregado) → fallback hardcoded direto.
        private double ObterPrecoMedio(string nomeItem)
        {
            if (_precosCache != null && _precosCache.TryGetValue(nomeItem, out double precoCache))
                return precoCache;

            return PrecosMediosFallback.TryGetValue(nomeItem, out double precoFallback)
                ? precoFallback
                : PrecoPadrao;
        }
    }
}