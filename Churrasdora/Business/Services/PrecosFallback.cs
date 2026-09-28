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
            // LinguaBovina sem entrada aqui de propósito (removida da tela, enum mantido).
            // Sem scraper -- preço manual (produto não encontrado).
            ("Lagarto",       "Bovino", 45.00m),
            ("PaletaBovina",  "Bovino", 42.00m),

            ("CostelaDeCordeiro", "Cordeiro", 55.00m),
            ("PernilDeCordeiro",  "Cordeiro", 65.00m),
            ("PaletaDeCordeiro",  "Cordeiro", 72.00m),
            ("CarreDeCordeiro",   "Cordeiro", 140.00m), // corte mais nobre, preço mais alto de propósito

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
            // PapadaSuina e Toucinho sem entrada aqui de propósito (removidas da tela, enum mantido).
            // Sem scraper -- preço manual. Convertido para unidade em CalculadoraService (ver PesoMedioLeitaoKg).
            ("Leitao", "Suino", 35.00m),
            ("PaletaSuina", "Suino", 18.00m),

            ("Coxa",         "Frango", 14.00m),
            ("Sobrecoxa",    "Frango", 16.00m),
            ("Asa",          "Frango", 18.00m),
            ("Peito",        "Frango", 22.00m),
            ("Tulipa",       "Frango", 24.00m), // Sem produto real em nenhuma fonte -- sem scraper, preço manual.
            ("CoxinhaDaAsa", "Frango", 19.00m),
            ("FileDePeito",  "Frango", 23.00m),
            ("FrangoInteiro", "Frango", 12.00m),
            // Sassami sem entrada aqui de propósito (removido da tela, enum mantido).
            ("FrangoPassarinho", "Frango", 14.00m),
            ("FileDeCoxa", "Frango", 17.00m),
            ("MeioDaAsa",  "Frango", 28.00m),
            // Sem scraper -- nome do produto real colide com filtro de exclusão compartilhado
            // (PalavrasExcluidas); preço manual.
            ("PeitoComOsso", "Frango", 13.00m),

            ("PaoDeAlho",     "Petisco", 15.00m),
            ("Coracaozinho",  "Petisco", 42.00m),
            ("Salsichao",     "Petisco", 22.00m),
            ("Linguica",      "Petisco", 25.00m),
            ("Farofa",        "Petisco", 10.00m),
            ("Pao",           "Petisco", 8.00m),
            ("QueijoCoalho",  "Petisco", 35.00m),
            ("Maionese",      "Molho", 15.00m),
            // Sem scraper -- preço manual (não existe produto pronto no mercado).
            ("Vinagrete",     "Molho", 12.00m),
            ("BatataAssada",  "Petisco", 10.00m),
            ("AbacaxiAssado", "Petisco", 10.00m),
            ("SalGrosso",     "Tempero", 5.00m),
            ("Arroz",         "Petisco", 19.00m), // pacote de 5kg, não por kg
            ("Arroz1kg",      "Petisco", 4.50m),  // pacote de 1kg
            ("LinguicaCalabresa", "Petisco", 20.00m),
            ("LinguicaToscana",   "Petisco", 22.00m),
            ("LinguicaSuina",     "Petisco", 24.00m),
            ("LinguicaCuiabana",  "Petisco", 26.00m),
            ("PaoDeQueijo",       "Petisco", 28.00m),
            ("MilhoAssado",       "Petisco", 8.00m),
            ("Torresmo",          "Petisco", 35.00m),
            ("Mandioca",          "Petisco", 7.00m),
            ("Provolone",         "Petisco", 45.00m),
            ("Coxinha",           "Petisco", 18.00m), // pacote congelado, não por kg
            ("BananaAssada",      "Petisco", 9.00m),
            ("Kibe",              "Petisco", 22.00m), // pacote congelado
            ("BolinhoDeAipim",    "Petisco", 41.90m),
            ("PimentaBiquinho",   "Tempero", 15.00m), // pote em conserva
            ("AlhoFrito",         "Tempero", 9.00m),  // pacote pequeno
            ("Bacon",         "Petisco", 45.00m),
            ("BatataFrita",   "Petisco", 14.00m),
            ("AneisDeCebola", "Petisco", 24.00m),
            ("PolentaFrita",  "Petisco", 12.00m),
            ("CebolaAssada",      "Petisco", 9.00m),
            ("PimentaoAssado",    "Petisco", 15.00m),
            ("Croquete",          "Petisco", 41.00m),   // pacote congelado (380g)
            // Sem scraper -- preço manual.
            ("BolinhoDeQueijo",   "Petisco", 20.00m),
            // BolinhoDeBacalhau sem entrada aqui de propósito (removido da tela, enum mantido).
            // Sem scraper -- preço manual (não existe produto único no mercado).
            ("MaioneseDeBatata", "Petisco", 18.00m),

            ("Carvão", "Outros", 25.00m),
            ("Carvao3kg", "Outros", 21.00m), // saco de 3kg

            // Preço por unidade de compra (lata/garrafa), não por ml. Chave "Agua" sem acento --
            // precisa bater com Bebida.Agua.ToString().
            ("Cerveja", "Bebida", 3.50m),
            ("Agua", "Bebida", 2.50m),
            ("Refrigerante", "Bebida", 9.00m),
            ("Suco", "Bebida", 8.00m),
            ("Vinho", "Bebida", 25.00m),
            ("AguaDeCoco", "Bebida", 6.00m),
            ("Isotonico", "Bebida", 5.00m),
            ("Energetico", "Bebida", 6.50m),
            ("Energetico2L", "Bebida", 10.00m),
            ("AguaGalao", "Bebida", 12.00m),
            ("CervejaSemAlcool", "Bebida", 4.80m),
            ("ChaGelado",        "Bebida", 8.00m),
            ("Ice",              "Bebida", 7.00m),
            ("AguaComGas",       "Bebida", 2.30m),
            ("Chopp",            "Bebida", 15.00m),
            ("Beats",            "Bebida", 7.20m),

            ("Gelo", "Outros", 13.00m),                 // saco de 5kg
            ("CopoDescartavel", "Outros", 8.00m),       // pacote (~50un)
            ("PratoDescartavel", "Outros", 13.00m),     // pacote (~10un)
            ("Guardanapo", "Outros", 2.50m),            // pacote (~50un)
            ("PapelAluminio", "Outros", 10.00m),        // rolo
            ("PalitoDeChurrasco", "Outros", 8.00m),     // pacote (~50un)
            ("Alcool", "Outros", 13.00m),          // frasco
            ("FosforoIsqueiro", "Outros", 6.00m),  // caixa
            ("SacoDeLixo", "Outros", 15.00m),      // pacote
            ("ToalhaDePapel", "Outros", 15.00m),   // pacote/rolo
            ("GarfoDescartavel", "Outros", 11.90m), // pacote (~50un)
            ("FacaDescartavel", "Outros", 11.00m),  // pacote (~50un)

            ("MolhoBarbecue",    "Molho", 18.00m),    // garrafa (280-400g)
            ("MolhoChimichurri", "Molho", 20.00m),    // garrafa (200-310g)
            ("PimentaDoReino",   "Tempero", 11.00m),  // pote pequeno (30-60g)
            ("MolhoDeAlho",    "Molho", 12.00m),    // garrafa (150ml-1L)
            ("MolhoDePimenta", "Molho", 10.00m),    // garrafa (60-330ml)
            ("Ketchup",        "Molho", 13.00m),    // garrafa (200-400g)
            ("Mostarda",       "Molho", 10.00m),    // pote (180-250g)
            ("MaioneseVerde",  "Molho", 12.00m),    // pote (335g)
            ("Paprica",                "Tempero", 10.00m), // pote pequeno (20-60g)
            ("Alecrim",                "Tempero", 6.00m),  // pote pequeno (25g)
            ("Oregano",                "Tempero", 7.00m),  // pote pequeno (10-25g)
            // Cominho sem entrada aqui de propósito (removido da tela, enum mantido).
            ("AlhoPicado",             "Tempero", 9.00m),
            ("TemperoProntoParaCarne", "Tempero", 6.00m),  // pacote (40-60g)
            ("MolhoIngles",            "Tempero", 5.00m),  // garrafa (150ml)
            ("Limao",                  "Tempero", 13.00m),

            ("TemperoVerde",  "Tempero", 3.50m),  // pacote pequeno (15-49g)
            ("SalDeParrilla", "Tempero", 18.00m), // pacote (300-1000g)
            ("AzeiteDeOliva", "Tempero", 28.00m), // garrafa (500ml)
            ("MostardaComMel", "Molho", 18.00m),  // pote/garrafa (200-475g)
        };
    }
}
