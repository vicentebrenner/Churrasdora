using System.Collections.Generic;

namespace Churrasdora.Business.Services
{
    /// <summary>
    /// Fonte única dos preços médios "de fábrica" (fallback), usados por duas coisas:
    /// 1) CalculadoraService, quando a tabela PrecoProdutos está vazia (scraper nunca rodou).
    /// 2) Program.cs, para popular a tabela PrecoProdutos no primeiro start (assim o Super Admin
    ///    já vê e pode editar esses valores manualmente pelo painel, mesmo com o scraper fora do ar).
    /// </summary>
    public static class PrecosFallback
    {
        public static readonly IReadOnlyList<(string Nome, string Categoria, decimal Valor)> Itens = new (string, string, decimal)[]
        {
            // Cortes Bovinos
            ("Picanha",     "Bovino", 85.00m),
            ("Costela",     "Bovino", 35.00m),
            ("Fraldinha",   "Bovino", 55.00m),
            ("Alcatra",     "Bovino", 58.00m),
            ("ContraFile",  "Bovino", 52.00m),
            ("Maminha",     "Bovino", 48.00m),
            ("Vazio",       "Bovino", 62.00m),
            ("Entrecot",    "Bovino", 65.00m),
            ("Chuleta",     "Bovino", 42.00m),
            ("Cupim",       "Bovino", 40.00m),
            ("FileMignon",  "Bovino", 95.00m),
            ("Matambre",    "Bovino", 38.00m),
            ("CoxaoMole",   "Bovino", 32.00m),
            ("CoxaoDuro",   "Bovino", 30.00m),
            ("Patinho",     "Bovino", 30.00m),
            ("BifeAncho",   "Bovino", 75.00m),
            ("BifeChorizo", "Bovino", 65.00m),
            ("Peixinho",    "Bovino", 73.00m),
            ("LinguaBovina","Bovino", 35.00m),
            // Sem preço de scraper (busca não achou produto real com esse nome em nenhuma
            // fonte, testado ao vivo em 2026-09-18 -- "Lagarto" não existe como item cadastrado
            // nas lojas verificadas). Preço estimado manualmente -- ajustar se não bater com a
            // realidade.
            ("Lagarto",       "Bovino", 45.00m),

            // Cordeiro (2026-09-21) -- categoria nova, testada ao vivo (ver ScraperSupermercadoService.cs).
            ("CostelaDeCordeiro", "Cordeiro", 55.00m),
            ("PernilDeCordeiro",  "Cordeiro", 65.00m),
            ("PaletaDeCordeiro",  "Cordeiro", 72.00m),
            ("CarreDeCordeiro",   "Cordeiro", 140.00m), // corte mais nobre, preço bem mais alto de propósito

            // Cortes Suínos
            ("Costelinha",      "Suino", 32.00m),
            ("Lombo",           "Suino", 28.00m),
            ("Pernil",          "Suino", 22.00m),
            ("Barriga",         "Suino", 35.00m),
            ("PicanhaSuina",    "Suino", 38.00m),
            ("CopaLombo",       "Suino", 26.00m),
            ("FileMignonSuino", "Suino", 34.00m),
            ("BistecaSuina",    "Suino", 20.00m),
            ("Panceta",         "Suino", 28.00m),
            ("JoelhoSuino",     "Suino", 18.00m),
            // Sem preço de scraper (mesma situação do Lagarto acima -- testado ao vivo em
            // 2026-09-18, nenhuma das 3 fontes tem "Toucinho" cadastrado com preço real
            // disponível). Preço estimado manualmente.
            // PapadaSuina removida da tela (ajuste de ingredientes, 2026-09-21) -- enum mantido
            // (nunca remover/reordenar), só some do OrdemExibicaoSuino em app.js. Fallback removido
            // por não ser mais lido por nenhum churrasco novo.
            ("Toucinho",    "Suino", 22.00m),
            // Leitão também sem preço de scraper (não encontrado). Preço estimado por kg --
            // igual Frango Inteiro, é vendido/comprado como animal inteiro, não fração de peso
            // (ver conversão pra "unidade" no CalculadoraService).
            ("Leitao", "Suino", 35.00m),

            // Cortes de Frango
            ("Coxa",         "Frango", 14.00m),
            ("Sobrecoxa",    "Frango", 16.00m),
            ("Asa",          "Frango", 18.00m),
            ("Peito",        "Frango", 22.00m),
            ("Tulipa",       "Frango", 24.00m),
            ("CoxinhaDaAsa", "Frango", 19.00m),
            ("FileDePeito",  "Frango", 23.00m),
            ("FrangoInteiro", "Frango", 12.00m),
            // Sassami removido da tela (ajuste de ingredientes, 2026-09-21) -- enum mantido (nunca
            // remover/reordenar), só some do OrdemExibicaoFrango em app.js.
            ("FrangoPassarinho", "Frango", 14.00m),
            ("FileDeCoxa", "Frango", 17.00m),
            ("MeioDaAsa",  "Frango", 28.00m),
            // Sem preço de scraper: "Peito com Osso" existe de verdade (Atacadão tem, R$12,90) mas
            // o nome real do produto contém literalmente a frase "Preço por quilo", que já está na
            // lista de exclusão do scraper (PalavrasExcluidas) por outro motivo -- mexer nessa
            // lista compartilhada só por causa de 1 item novo arriscava afetar buscas antigas,
            // então preferi deixar preço manual aqui a reabrir esse filtro sem revalidar tudo que
            // já funciona.
            ("PeitoComOsso", "Frango", 13.00m),

            // Petiscos e Outros
            ("PaoDeAlho",     "Petisco", 15.00m),
            ("Coracaozinho",  "Petisco", 42.00m),
            ("Salsichao",     "Petisco", 22.00m),
            ("Linguica",      "Petisco", 25.00m),
            ("Farofa",        "Petisco", 10.00m),
            ("Pao",           "Petisco", 8.00m),
            ("QueijoCoalho",  "Petisco", 35.00m),
            // Card #59 fase 2 (2026-09-21): Maionese e Vinagrete passaram a ser exibidos/vendidos
            // via categoria Molho (não mais Petisco) -- chave continua a mesma.
            ("Maionese",      "Molho", 15.00m),
            // Vinagrete sem preço de scraper (achado do dono, 2026-09-21): "vinagrete pronto" e
            // variações testadas ao vivo não acham produto real em nenhuma das 3 fontes -- o que
            // existe é tempero seco pra fazer em casa, não o prato pronto (mesmo problema
            // estrutural da "Maionese de Batata" cancelada). Preço manual, mesmo padrão de
            // Lagarto/Toucinho -- sem entrada em ScraperSupermercadoService.cs.
            ("Vinagrete",     "Molho", 12.00m),
            ("BatataAssada",  "Petisco", 10.00m),
            ("AbacaxiAssado", "Petisco", 10.00m),
            // Card #59 (2026-09-21): passou a ser exibido/vendido via categoria Tempero (não mais
            // Petisco) -- chave/preço continuam os mesmos, só a Categoria mudou (ver Tempero.cs).
            ("SalGrosso",     "Tempero", 5.00m),
            ("Arroz",         "Petisco", 19.00m), // preço de 1 PACOTE de 5kg, não por kg (ver CalculadoraService)
            ("Arroz1kg",      "Petisco", 4.50m),   // preço de 1 pacote de 1kg (churrascos pequenos)
            ("LinguicaCalabresa", "Petisco", 20.00m),
            ("LinguicaToscana",   "Petisco", 22.00m),
            ("LinguicaSuina",     "Petisco", 24.00m),
            ("LinguicaCuiabana",  "Petisco", 26.00m),
            ("PaoDeQueijo",       "Petisco", 28.00m),
            ("MilhoAssado",       "Petisco", 8.00m),
            ("Torresmo",          "Petisco", 35.00m),
            ("Mandioca",          "Petisco", 7.00m),
            ("Provolone",         "Petisco", 45.00m),
            ("Coxinha",           "Petisco", 18.00m), // preço de 1 pacote congelado, não por kg
            ("BananaAssada",      "Petisco", 9.00m),   // preço por kg (banana prata/nanica crua)
            ("Kibe",              "Petisco", 22.00m),  // preço de 1 pacote congelado
            ("BolinhoDeAipim",    "Petisco", 41.90m),  // preço por kg
            // Card #59 fase 2 (2026-09-21): passaram a ser exibidos/vendidos via categoria
            // Tempero (não mais Petisco) -- chave/preço continuam os mesmos.
            ("PimentaBiquinho",   "Tempero", 15.00m),  // preço de 1 pote em conserva
            ("AlhoFrito",         "Tempero", 9.00m),   // preço de 1 pacote pequeno
            // Card #59 (2026-09-21) -- testados ao vivo contra Zaffari/Atacadão/Muffato antes de
            // decidir esses valores (ver ScraperSupermercadoService.cs pros termos de busca).
            ("Bacon",         "Petisco", 45.00m),       // preço por kg (mistura fatiado/peça)
            ("BatataFrita",   "Petisco", 14.00m),       // preço por kg (pacote congelado pré-frita)
            ("AneisDeCebola", "Petisco", 24.00m),       // preço por kg (empanado congelado)
            ("PolentaFrita",  "Petisco", 12.00m),       // preço por kg (palito congelado)
            // Card #59 fase 2 (2026-09-21) -- testados ao vivo. BolinhoDeQueijo sem produto real
            // encontrado em nenhuma das 3 fontes -- preço manual, sem entrada no scraper.
            ("CebolaAssada",      "Petisco", 9.00m),    // preço por kg (cebola roxa crua)
            ("PimentaoAssado",    "Petisco", 15.00m),   // preço por kg (pimentão cru)
            ("Croquete",          "Petisco", 41.00m),   // preço de 1 pacote congelado (380g)
            ("BolinhoDeQueijo",   "Petisco", 20.00m),   // preço estimado manualmente -- sem produto real encontrado
            // BolinhoDeBacalhau removido da tela (ajuste de ingredientes, 2026-09-21) -- enum
            // mantido (nunca remover/reordenar), só some do OrdemExibicaoPetisco em app.js.
            // MaioneseDeBatata (2026-09-21) -- mesmo caso do Vinagrete: prato específico sem
            // produto único vendido no mercado (testado ao vivo, só existe lata de salada de atum
            // ou maionese pura) -- preço estimado manualmente, sem entrada no scraper.
            ("MaioneseDeBatata", "Petisco", 18.00m),    // preço por kg (salada pronta, estimado)

            // Outros (não é um "corte" por kg, é um preço por saco de 5kg)
            ("Carvão", "Outros", 25.00m),
            ("Carvao3kg", "Outros", 21.00m), // preço de 1 saco de 3kg (churrascos pequenos)

            // Bebidas (card #13) -- categoria própria (Bebida), preço por unidade de compra real
            // (lata/garrafa), não por ml. Chave "Agua" sem acento de propósito -- tem que bater
            // com Bebida.Agua.ToString() (enum C# não aceita acento no nome do membro).
            ("Cerveja", "Bebida", 3.50m),      // preço de 1 lata de 350ml
            ("Agua", "Bebida", 2.50m),         // preço de 1 garrafa de 500ml
            ("Refrigerante", "Bebida", 9.00m), // preço de 1 garrafa de 2L
            ("Suco", "Bebida", 8.00m),         // preço de 1 garrafa de 1L
            ("Vinho", "Bebida", 25.00m),       // preço de 1 garrafa de 750ml
            ("AguaDeCoco", "Bebida", 6.00m),   // preço de 1 garrafa de 1L
            ("Isotonico", "Bebida", 5.00m),    // preço de 1 garrafa de 500ml
            ("Energetico", "Bebida", 6.50m),   // preço de 1 lata de 250ml
            // Card #53 (2026-09-18): formatos grandes mais em conta por litro, pra churrasco
            // grande. Chaves internas separadas (não são valor de enum, mesmo padrão de
            // Arroz1kg/Carvao3kg) -- o item continua se chamando "Energetico"/"Agua" na tela,
            // só muda o preço/unidade usados conforme a quantidade necessária.
            ("Energetico2L", "Bebida", 10.00m), // preço de 1 garrafa de 2L
            ("AguaGalao", "Bebida", 12.00m),    // preço de 1 galão de 5L
            // Card #59 fase 2 (2026-09-21) -- testadas ao vivo. Água com Gás fica só em garrafa
            // pequena (sem formato galão, ver comentário em Bebida.cs).
            ("CervejaSemAlcool", "Bebida", 4.80m), // preço de 1 lata de 350ml
            ("ChaGelado",        "Bebida", 8.00m), // preço de 1 garrafa de 1,5L
            ("Ice",              "Bebida", 7.00m), // preço de 1 lata de 269ml
            ("AguaComGas",       "Bebida", 2.30m), // preço de 1 garrafa de 500ml

            // Itens Extras (card #51) -- categoria própria (Outros), seleção individual igual
            // Petiscos/Bebidas. Carvão continua separado (calculado automaticamente via
            // CalcularCarvao, não faz parte dessa lista).
            ("Gelo", "Outros", 13.00m),                 // preço de 1 saco de 5kg
            ("CopoDescartavel", "Outros", 8.00m),       // preço de 1 pacote (~50un)
            ("PratoDescartavel", "Outros", 13.00m),     // preço de 1 pacote (~10un)
            ("Guardanapo", "Outros", 2.50m),            // preço de 1 pacote (~50un)
            ("PapelAluminio", "Outros", 10.00m),        // preço de 1 rolo
            ("PalitoDeChurrasco", "Outros", 8.00m),     // preço de 1 pacote (~50un, bambu)
            // Card #59 fase 2 (2026-09-21), testados ao vivo.
            ("Alcool", "Outros", 13.00m),          // preço de 1 frasco de álcool gel acendedor
            ("FosforoIsqueiro", "Outros", 6.00m),  // preço de 1 caixa de fósforo
            ("SacoDeLixo", "Outros", 15.00m),      // preço de 1 pacote
            ("ToalhaDePapel", "Outros", 15.00m),   // preço de 1 pacote/rolo

            // Molhos e Temperos (card #59, 2026-09-21) -- categorias novas, testadas ao vivo
            // contra Zaffari/Atacadão/Muffato antes de decidir esses valores. SalGrosso/Maionese/
            // Vinagrete/PimentaBiquinho/AlhoFrito já estão listados acima (mesma chave de sempre,
            // só trocaram de Categoria).
            ("MolhoBarbecue",    "Molho", 18.00m),    // preço de 1 garrafa (280-400g)
            ("MolhoChimichurri", "Molho", 20.00m),    // preço de 1 garrafa (200-310g)
            ("PimentaDoReino",   "Tempero", 11.00m),  // preço de 1 pote pequeno (30-60g)
            // Fase 2 (2026-09-21) -- testados ao vivo.
            ("MolhoDeAlho",    "Molho", 12.00m),    // preço de 1 garrafa (150ml-1L)
            ("MolhoDePimenta", "Molho", 10.00m),    // preço de 1 garrafa (60-330ml)
            ("Ketchup",        "Molho", 13.00m),    // preço de 1 garrafa (200-400g)
            ("Mostarda",       "Molho", 10.00m),    // preço de 1 pote (180-250g)
            ("MaioneseVerde",  "Molho", 12.00m),    // preço de 1 pote (335g)
            ("Paprica",                "Tempero", 10.00m), // preço de 1 pote pequeno (20-60g)
            ("Alecrim",                "Tempero", 6.00m),  // preço de 1 pote pequeno (25g)
            ("Oregano",                "Tempero", 7.00m),  // preço de 1 pote pequeno (10-25g)
            // Cominho removido da tela (ajuste de ingredientes, 2026-09-21) -- enum mantido (nunca
            // remover/reordenar), só some do OrdemExibicaoTempero em app.js.
            ("AlhoPicado",             "Tempero", 9.00m),  // preço por kg (congelado/refrigerado)
            ("TemperoProntoParaCarne", "Tempero", 6.00m),  // preço de 1 pacote (40-60g)
            ("MolhoIngles",            "Tempero", 5.00m),  // preço de 1 garrafa (150ml)
            ("Limao",                  "Tempero", 13.00m), // preço por kg (limão taiti)

            // Ajuste de ingredientes (2026-09-21) -- testados ao vivo contra Zaffari/Atacadão/
            // Muffato antes de decidir esses valores (ver ScraperSupermercadoService.cs pros
            // termos de busca).
            ("TemperoVerde",  "Tempero", 3.50m),  // preço de 1 pacote pequeno (15-49g)
            // "Sal de Parrilla": amostra bem espalhada (R$5-27, linhas de marca variam bastante) --
            // fallback só serve até o primeiro scraping real popular o preço de mercado.
            ("SalDeParrilla", "Tempero", 18.00m), // preço de 1 pacote (300-1000g)
            // "Azeite de Oliva": variação de preço grande de propósito (linhas importadas premium
            // convivem com garrafas nacionais bem mais baratas) -- filtro de mediana/IQR do
            // scraper deve convergir pra faixa comum, não pros extremos.
            ("AzeiteDeOliva", "Tempero", 28.00m), // preço de 1 garrafa (500ml)
            ("MostardaComMel", "Molho", 18.00m),  // preço de 1 pote/garrafa (200-475g)
        };
    }
}
