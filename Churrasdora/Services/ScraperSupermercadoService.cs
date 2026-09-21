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

        // Mapeamento: NomeProduto (chave do sistema) → (termo de busca, categoria, vendidoPorKg).
        //
        // vendidoPorKg = true pros itens que o CalculadoraService trata como preço POR KG (cortes de
        // carne a granel, Linguiça, Coraçãozinho, Salsichão, SalGrosso, BatataAssada) —
        // nesses, ExtrairPrecosDaRespostaVtex tenta achar um peso de pacote no NOME do produto (ex:
        // "2,5kg") e divide o preço por esse peso antes de somar na amostra, porque a VTEX mistura
        // produto vendido a granel de verdade (Price já é por kg) com pacote fechado multi-kg (Price
        // é do pacote INTEIRO — visto ao vivo: "Linguiça Paio Aurora 2,5kg" tem measurementUnit=PCT e
        // Price=86,90 pro pacote todo, não por kg). Sem isso, um pacote de 2,5kg custando R$86,90
        // entra na média como se R$86,90 fosse o preço de 1kg.
        //
        // vendidoPorKg = false pros itens que o CalculadoraService trata como preço por PACOTE/UNIDADE
        // fechada (Arroz, Carvão, QueijoCoalho, PaoDeAlho, Farofa, Maionese, AbacaxiAssado) — aqui
        // NUNCA normalizar por peso, o cálculo já multiplica "número de pacotes" × precoMedio
        // esperando o preço do pacote inteiro; dividir por peso quebraria isso silenciosamente.
        private static readonly Dictionary<string, (string TermoBusca, string Categoria, bool VendidoPorKg)> ProdutosParaBuscar = new()
        {
            ["Picanha"]     = ("picanha bovina kg", "Bovino", true),
            ["Costela"]     = ("costela bovina kg", "Bovino", true),
            ["Fraldinha"]   = ("fraldinha bovina kg", "Bovino", true),
            ["Alcatra"]     = ("alcatra bovina kg", "Bovino", true),
            // "contra file bovino kg" (com espaço) casava majoritariamente com Filé Mignon
            // (R$129-169/kg, produto bem mais caro) e até peixe/frango — a palavra "file" sozinha
            // pesa mais que "contra" pra VTEX. "contrafile" (junto, sem espaço) trava no produto
            // certo (testado: 10/10 resultados genuínos em Contrafilé no Zaffari).
            ["ContraFile"]  = ("contrafile bovino kg", "Bovino", true),
            ["Maminha"]     = ("maminha bovina kg", "Bovino", true),
            ["Entrecot"]    = ("entrecot bovino kg", "Bovino", true),
            ["Chuleta"]     = ("chuleta bovina kg", "Bovino", true),
            ["Cupim"]       = ("cupim bovino kg", "Bovino", true),
            ["FileMignon"]  = ("file mignon bovino kg", "Bovino", true),
            ["Vazio"]       = ("vazio bovino kg", "Bovino", true),
            ["Matambre"]    = ("matambre bovino kg", "Bovino", true),
            ["CoxaoMole"]   = ("coxao mole bovino kg", "Bovino", true),
            // Sem "bovino": testado ao vivo que o Atacadão vende como "Carne Bovina Coxão Duro"
            // (concorda com "carne", não com "coxão") — exigir "bovino" no nome zerava o único
            // resultado bom. "coxao duro kg" sozinho ainda pega "Jerked Beef ... Coxão Duro"
            // (carne seca, produto errado) — coberto pela exclusão "jerked" abaixo.
            ["CoxaoDuro"]   = ("coxao duro kg", "Bovino", true),
            ["Patinho"]     = ("patinho bovino kg", "Bovino", true),
            // Cortes "argentinos" que viraram comuns nas churrascarias -- testado ao vivo em
            // 2026-09-18: "bife ancho" sozinho também casa com "Bife de Ancho SUÍNO" (existe de
            // verdade), por isso "bovino" obrigatório no termo pra travar só na versão bovina.
            ["BifeAncho"]   = ("bife ancho bovino kg", "Bovino", true),
            ["BifeChorizo"] = ("bife chorizo bovino kg", "Bovino", true),
            // Novos itens (card #51), testados ao vivo em 2026-09-18. "Lagarto" e "Miolo de
            // Paleta" NÃO entram aqui de propósito -- testados exaustivamente (várias variações
            // de termo) e nenhuma fonte tem produto real com esses nomes; ficam só com preço
            // manual em PrecosFallback (sem entrada no dicionário, o scraper nunca tenta e o
            // preço nunca é sobrescrito).
            ["Peixinho"] = ("peixinho bovino kg", "Bovino", true),
            ["LinguaBovina"] = ("lingua bovina kg", "Bovino", true),

            // Cordeiro (2026-09-21) -- categoria nova, clássico gaúcho que faltava. Testados ao
            // vivo: só Zaffari (e Muffato pra Paleta) têm produto real -- Atacadão rotula TODOS os
            // cortes de cordeiro com a frase "Preço por quilo na peça", que já está na lista de
            // exclusão global (protege outro item, ver comentário de "PeitoComOsso" em
            // PrecosFallback.cs) -- preferi não reabrir essa lista compartilhada sem revalidar tudo
            // que já funciona, então Atacadão fica de fora só pra Cordeiro (mesma decisão já
            // tomada antes pro Peito com Osso). Amostra menor (1-2 fontes) é aceitável, mesmo
            // padrão já usado pra outros itens nichados. Cabrito testado e descartado (zero
            // produto em qualquer fonte) -- ver comentário em Business/Enums/CorteCordeiro.cs.
            ["CostelaDeCordeiro"] = ("costela de cordeiro", "Cordeiro", true),
            ["PernilDeCordeiro"]  = ("pernil de cordeiro", "Cordeiro", true),
            ["PaletaDeCordeiro"]  = ("paleta de cordeiro", "Cordeiro", true),
            // Carré é o corte mais nobre (tipo "francês", com osso exposto) -- preço bem mais alto
            // que os outros 3 cortes de propósito, não é contaminação de linha premium.
            ["CarreDeCordeiro"]   = ("carre de cordeiro", "Cordeiro", true),

            ["Costelinha"]      = ("costelinha suina kg", "Suino", true),
            ["Lombo"]           = ("lombo suino kg", "Suino", true),
            ["PicanhaSuina"]    = ("picanha suina kg", "Suino", true),
            // "file mignon suino kg" casava com "Presunto de Filé Mignon Suíno Fatiado" (presunto
            // fatiado de charcutaria, 180g, produto bem diferente) e Filé Mignon BOVINO (mais caro).
            // "filezinho suino" é o nome real do produto vendido nessas redes — testado limpo
            // (6/6 no Zaffari, todos genuínos, R$24-40/kg).
            ["FileMignonSuino"] = ("filezinho suino", "Suino", true),
            ["Pernil"]          = ("pernil suino kg", "Suino", true),
            ["Barriga"]         = ("barriga suina kg", "Suino", true),
            ["CopaLombo"]       = ("copa lombo suino kg", "Suino", true),
            ["BistecaSuina"]    = ("bisteca suina kg", "Suino", true),
            ["Panceta"]         = ("panceta suina kg", "Suino", true),
            ["JoelhoSuino"]     = ("joelho suino kg", "Suino", true),
            // SuaSuina, Toucinho, Leitao, PapadaSuina: testados ao vivo em 2026-09-18, nenhuma
            // das 3 fontes tem produto real com preço disponível pra nenhum desses -- só preço
            // manual em PrecosFallback, sem entrada aqui.

            ["Coxa"]         = ("coxa frango kg", "Frango", true),
            ["Sobrecoxa"]    = ("sobrecoxa frango kg", "Frango", true),
            ["Peito"]        = ("peito frango kg", "Frango", true),
            ["Tulipa"]       = ("tulipa frango kg", "Frango", true),
            ["Asa"]          = ("asa de frango kg", "Frango", true),
            ["CoxinhaDaAsa"] = ("coxinha da asa frango kg", "Frango", true),
            ["FileDePeito"]  = ("file de peito de frango kg", "Frango", true),
            ["FrangoInteiro"] = ("frango inteiro kg", "Frango", true),
            // Sassami removido da tela (ajuste de ingredientes, 2026-09-21) -- sem entrada aqui, ver
            // comentário em PrecosFallback.cs.
            ["FrangoPassarinho"] = ("frango a passarinho kg", "Frango", true),
            // "Filé de Coxa" sozinho quase não existe como produto -- o mercado real vende
            // "Filé de Coxa e Sobrecoxa" combinado (testado ao vivo em 2026-09-18, 9/9 resultados
            // nas 2 fontes eram esse produto combinado). Aceito o termo mesmo assim porque o
            // preço reflete bem a categoria "coxa de frango desossada", mesma lógica de aceitar
            // imprecisão de pacote já documentada nos itens anteriores.
            ["FileDeCoxa"] = ("file de coxa de frango kg", "Frango", true),
            ["MeioDaAsa"]  = ("meio da asa de frango kg", "Frango", true),
            // PontaDaAsa e PeitoComOsso: sem entrada aqui, ver comentário em PrecosFallback.cs
            // (motivo diferente pra cada um -- "Ponta da Asa" não existe separado, "Peito com
            // Osso" esbarra na exclusão "preço por quilo" já usada por outros itens).

            ["Coracaozinho"] = ("coracao frango kg", "Petisco", true),
            ["Linguica"]     = ("linguica churrasco kg", "Petisco", true),
            ["Salsichao"]    = ("salsichao kg", "Petisco", true),
            ["QueijoCoalho"] = ("queijo coalho kg", "Petisco", false),
            ["PaoDeAlho"]    = ("pao de alho pacote", "Petisco", false),
            ["Farofa"]       = ("farofa pronta pacote", "Petisco", false),
            // Card #59 fase 2 (2026-09-21): categoria mudou de "Petisco" pra "Molho" (deixou de
            // ser exibido em Petisco, ver Business/Enums/Molho.cs) -- termo de busca/chave iguais.
            ["Maionese"]     = ("maionese pote", "Molho", false),
            // Vinagrete: removido daqui em 2026-09-21 (achado do dono) -- "vinagrete pronto" e
            // variações testadas ao vivo retornam ZERO produtos reais nas 3 fontes. O que existe
            // no mercado com esse nome é TEMPERO SECO pra fazer vinagrete em casa ("Tempero para
            // Vinagrete", "Tempero Kitano Vinagrete"), não o prato pronto -- mesmo problema
            // estrutural da "Maionese de Batata" (card #59 fase 2, cancelada por esse motivo).
            // Fica só com preço manual em PrecosFallback.cs, igual Lagarto/Toucinho/Peito com Osso.
            // Card #59 (2026-09-21): categoria mudou de "Petisco" pra "Tempero" (deixou de ser
            // exibido em Petisco, ver Business/Enums/Tempero.cs) -- termo de busca/chave iguais.
            ["SalGrosso"]    = ("sal grosso kg", "Tempero", true),
            ["BatataAssada"] = ("batata kg", "Petisco", true),
            ["AbacaxiAssado"] = ("abacaxi unidade", "Petisco", false),
            // Linguiça dividida por tipo (card #33) — "Linguica" genérica acima continua existindo
            // pra quem não quer especificar. Testado ao vivo: "linguica suina artesanal kg" zerava
            // (nenhum produto de verdade usa a palavra "artesanal"), trocado por "linguica suina kg".
            ["LinguicaCalabresa"] = ("linguica calabresa kg", "Petisco", true),
            ["LinguicaToscana"]   = ("linguica toscana kg", "Petisco", true),
            ["LinguicaSuina"]     = ("linguica suina kg", "Petisco", true),
            ["LinguicaCuiabana"]  = ("linguica cuiabana kg", "Petisco", true),
            ["PaoDeQueijo"]       = ("pao de queijo kg", "Petisco", true),
            // "milho assado" não é como o produto é vendido no mercado (mesma lógica de
            // "BatataAssada"/"AbacaxiAssado" acima: o scraper busca o ingrediente cru, não o prato
            // pronto). "milho verde espiga" (testado) só existe em 1 das 3 fontes — "milho verde kg"
            // sozinho traz mais amostra (latas/congelados), aceitável pelo mesmo padrão dos outros.
            ["MilhoAssado"] = ("milho verde kg", "Petisco", true),
            ["Torresmo"]    = ("torresmo", "Petisco", true),
            // "mandioca kg" sozinho casava farinha/goma/mistura de bolo de mandioca (produto bem
            // diferente) — "congelada" filtra isso nas 3 fontes (testado), com o efeito colateral de
            // perder alguma amostra legítima vendida fresca sem essa palavra (aceitável).
            ["Mandioca"] = ("mandioca congelada kg", "Petisco", true),
            ["Provolone"] = ("queijo provolone kg", "Petisco", true),
            // Vendida em pacote congelado fechado (mistura tamanhos de 300g a 1kg entre lojas --
            // resíduo aceitável, mesmo padrão de imprecisão já documentado pra outros pacotes).
            ["Coxinha"] = ("coxinha de frango congelada", "Petisco", false),
            // Novos petiscos (card #51), testados ao vivo em 2026-09-18:
            // "banana prata kg" segue o mesmo padrão de BatataAssada/AbacaxiAssado (busca a fruta
            // crua, não o prato pronto) -- resultado limpo, o filtro de palavra-chave já exclui
            // sozinho a poluição de iogurte de banana que aparecia na busca bruta.
            ["BananaAssada"] = ("banana prata kg", "Petisco", true),
            ["Kibe"] = ("kibe congelado", "Petisco", false),
            // "bolinho de aipim" sem "congelado" de propósito -- testado ao vivo que a Zaffari
            // não usa essa palavra no nome do produto (chama só "Bolinho de Aipim Zaffari"),
            // então exigir "congelado" no termo zerava o único resultado bom.
            ["BolinhoDeAipim"] = ("bolinho de aipim", "Petisco", true),
            // "conserva" no termo filtra a linguiça/geleia com pimenta biquinho que poluíam a
            // busca sem essa palavra (testado ao vivo) -- fica só o pote de conserva de verdade.
            // Card #59 fase 2 (2026-09-21): categoria mudou de "Petisco" pra "Tempero" (deixaram
            // de ser exibidos em Petisco, ver Business/Enums/Tempero.cs) -- termo/chave iguais.
            ["PimentaBiquinho"] = ("pimenta biquinho conserva", "Tempero", false),
            ["AlhoFrito"] = ("alho frito", "Tempero", false),
            // Novos petiscos (card #59), testados ao vivo em 2026-09-21. "aneis de cebola congelado"
            // e "polenta palito congelada" já exigem a palavra-chave certa (ObterPalavrasChave) pra
            // não misturar salgadinho/chips de sabor parecido -- confirmado sem essa poluição nas
            // 3 fontes. "bacon fatiado kg" mistura pacote fatiado (normaliza certo pelo peso no
            // nome) com peça inteira por kg -- os dois são bacon de verdade, aceitável (mesmo
            // espírito de resíduo aceitável já documentado nos itens acima).
            ["Bacon"] = ("bacon fatiado kg", "Petisco", true),
            ["BatataFrita"] = ("batata frita congelada kg", "Petisco", true),
            ["AneisDeCebola"] = ("aneis de cebola congelado", "Petisco", true),
            ["PolentaFrita"] = ("polenta palito congelada", "Petisco", true),
            // Fase 2 (card #59), testados ao vivo em 2026-09-21. "cebola roxa kg" trava só na
            // cebola crua de verdade (sem "roxa" no termo, misturava com Anéis de Cebola
            // congelados e até queijo temperado com cebola) -- resíduo de 1 amostra "em conserva"
            // bem cara vira outlier e é descartado pelo filtro de mediana/IQR, sem precisar de
            // exclusão manual. "croquete de carne" só tem 2 produtos reais no mercado (linha
            // gourmet Berna), sem alternativa mais barata em nenhuma das 3 fontes -- aceito mesmo
            // assim (produto real existe, preço reflete a realidade desse nicho).
            ["CebolaAssada"] = ("cebola roxa kg", "Petisco", true),
            ["PimentaoAssado"] = ("pimentao kg", "Petisco", true),
            ["Croquete"] = ("croquete de carne", "Petisco", false),
            // BolinhoDeQueijo: testado exaustivamente ao vivo (várias variações de termo) -- todo
            // produto encontrado com esse nome exato está com estoque zerado (Price=0) nas 3
            // fontes -- fica só com preço manual em PrecosFallback.cs, sem entrada aqui.
            // BolinhoDeBacalhau removido da tela (ajuste de ingredientes, 2026-09-21) -- sem entrada
            // aqui, ver comentário em PrecosFallback.cs.
            // "5kg" (não "kg" solto) de propósito: arroz nunca é vendido a granel, só em pacotes
            // fechados. "arroz kg" casava tanto pacotes de 1kg (~R$4) quanto de 5kg (~R$19, preço
            // do pacote INTEIRO, não por kg) e até ração de cachorro — a média saía sem sentido
            // (~R$19,50 tratado como se fosse preço por kg). "arroz 5kg" trava no tamanho de pacote
            // mais comum, com preço consistente entre as fontes (~R$17-20/pacote).
            ["Arroz"]        = ("arroz 5kg", "Petisco", false),
            // Preço à parte pro pacote pequeno, usado pra churrascos menores (evita recomendar um
            // pacote de 5kg pra 3 pessoas). "arroz 3kg" não é um tamanho real vendido no mercado
            // (testado: só casa ração de gato) — 1kg é o tamanho pequeno de verdade. "arroz 1kg"
            // sozinho casava ração de cachorro ("Frango e Arroz 1kg", ~R$35 - 7x o preço real);
            // "arroz branco 1kg" evita a maior parte disso (ainda casa algum pacote de 5kg por
            // relevância nas 3 fontes, resíduo aceitável perto do problema que resolveu).
            ["Arroz1kg"]     = ("arroz branco 1kg", "Petisco", false),

            // "carvao churrasco Xkg" casava com "Churrasqueira" (grelha, R$150-300) por causa da
            // palavra "churrasco" — inflava a média pra ~R$99 num saco que custa ~R$20-24 de
            // verdade (visto em produção). "carvao vegetal Xkg" evita esse casamento errado.
            ["Carvão"] = ("carvao vegetal 5kg", "Outros", false),
            // Mesma ideia do arroz: pacote pequeno pra churrascos menores. Diferente do arroz,
            // carvão de 3kg é um tamanho real e comum (testado, preços consistentes ~R$20-24).
            ["Carvao3kg"] = ("carvao vegetal 3kg", "Outros", false),

            // Bebidas (card #13) -- categoria própria (Bebida). Cada termo pina um tamanho de
            // embalagem específico, mesmo padrão do arroz/carvão acima. Testado ao vivo em
            // 2026-09-17 contra as 3 fontes: preços vieram plausíveis de cara (Cerveja ~R$5,59/
            // lata, Água ~R$1,69/garrafa, Refrigerante ~R$6,20/2L, Suco ~R$7,90/1L) -- sem sinal
            // de ter casado produto de tamanho errado. Se algum dia vier preço estranho, ajustar
            // o termo igual já foi feito pros itens acima (ver histórico de fixes no CLAUDE.md).
            // Chave "Agua" sem acento de propósito -- tem que bater com Bebida.Agua.ToString().
            ["Cerveja"] = ("cerveja lata 350ml", "Bebida", false),
            ["Agua"] = ("agua mineral 500ml", "Bebida", false),
            // "2l"/"1l" (junto, sem espaço) de propósito -- mesmo padrão de "5kg"/"3kg" acima:
            // produto real geralmente escreve o tamanho junto ("Refrigerante Cola 2L"), então um
            // termo "2 litros" separado por espaço arriscava não bater com o nome real do produto.
            ["Refrigerante"] = ("refrigerante 2l", "Bebida", false),
            ["Suco"] = ("suco 1l", "Bebida", false),
            // Bebidas extras (testado ao vivo em 2026-09-18, resultados limpos nas 2 fontes
            // conferidas): Vinho e Água de Coco.
            ["Vinho"] = ("vinho tinto seco 750ml", "Bebida", false),
            ["AguaDeCoco"] = ("agua de coco 1l", "Bebida", false),
            // Isotônico e Energético (card #51) -- testado ao vivo em 2026-09-18, resultados
            // limpos nas 2 fontes conferidas, sem pegar produto de categoria errada.
            ["Isotonico"] = ("isotonico 500ml", "Bebida", false),
            ["Energetico"] = ("energetico 250ml", "Bebida", false),
            // Card #53 (2026-09-18, achado do dono): garrafas de 2L de energético (Baly, Elev...)
            // e galão de água de 5L, bem mais em conta por litro -- testado ao vivo, resultados
            // limpos. "2l"/"5l" junto (sem espaço) de propósito, mesmo padrão já usado pro
            // Refrigerante/Arroz/Carvão acima -- perde a amostra da Zaffari que escreve "2 Litros"
            // com espaço, mas Atacadão/Muffato já dão amostra suficiente sozinhos.
            ["Energetico2L"] = ("energetico 2l", "Bebida", false),
            ["AguaGalao"] = ("agua mineral 5l", "Bebida", false),

            // Fase 2 (card #59), testadas ao vivo em 2026-09-21. "cerveja sem alcool lata": o
            // filtro de palavra-chave obrigatória (ObterPalavrasChave) já exige "sem" E "alcool"
            // no nome, o que sozinho já derruba cerveja comum (Heineken, Skol, Michelob Ultra
            // etc) que aparecia misturada na busca bruta -- sem precisar de exclusão manual.
            ["CervejaSemAlcool"] = ("cerveja sem alcool lata", "Bebida", false),
            // "ice tea" sozinho traz amostra boa mas mistura tamanhos bem diferentes (450ml e
            // 1,5L) sem normalizar (vendidoPorKg=false) -- travando em "1,5l" pega só o formato
            // grande, evitando misturar os dois tamanhos na mesma média.
            ["ChaGelado"] = ("ice tea 1,5l", "Bebida", false),
            // "Ice" (Skol Beats/Smirnoff Ice) -- termo de busca usa o nome da marca dominante
            // (Smirnoff Ice) mesmo o item aparecendo genérico "Ice" na tela, mesmo padrão já usado
            // pro Vinho (busca "vinho tinto seco", exibe só "Vinho").
            ["Ice"] = ("smirnoff ice", "Bebida", false),
            // Água com Gás -- NUNCA usar termo/lógica de galão aqui (ver Business/Enums/Bebida.cs
            // e CalculadoraService.cs) -- confirmado ao vivo que não existe formato galão de água
            // com gás em nenhuma das 3 fontes (toda água "com gás" encontrada é garrafa pequena;
            // os únicos resultados em formato galão/5L são todos "SEM gás").
            ["AguaComGas"] = ("agua mineral com gas", "Bebida", false),

            // Itens Extras (card #51) -- categoria própria (Outros), igual Carvão/Bebidas. Cada
            // termo pina um formato/tamanho específico, mesmo padrão usado acima.
            ["Gelo"] = ("gelo em cubo 5kg", "Outros", false),
            ["CopoDescartavel"] = ("copo descartavel 200ml pacote", "Outros", false),
            ["PratoDescartavel"] = ("prato descartavel pacote", "Outros", false),
            ["Guardanapo"] = ("guardanapo pacote", "Outros", false),
            // "papel aluminio rolo" só dá amostra limpa na Zaffari (Atacadão chama o produto de
            // "Folha de Alumínio", nome diferente -- testado ao vivo, aceitável ter 1 fonte só,
            // mesmo padrão já usado pra outros itens nichados).
            ["PapelAluminio"] = ("papel aluminio rolo", "Outros", false),
            // "espeto de bambu churrasco" (sem "descartavel") -- testado ao vivo que os produtos
            // reais não usam essa palavra no nome; "churrasco" no termo já filtra os espetos de
            // metal reutilizáveis (que não têm "bambu" no nome).
            ["PalitoDeChurrasco"] = ("espeto de bambu churrasco", "Outros", false),
            // Fase 2 (card #59), testadas ao vivo em 2026-09-21. "alcool gel acendedor" (não só
            // "alcool gel") de propósito -- sem "acendedor" no termo, misturava álcool em gel
            // higienizador de mãos e desinfetante (mesmo produto genérico, uso bem diferente).
            ["Alcool"] = ("alcool gel acendedor", "Outros", false),
            // "FosforoIsqueiro" busca só fósforo (mais barato/universal que isqueiro de marca) --
            // item combinado na tela, mas só precisa de 1 termo de busca pro preço.
            ["FosforoIsqueiro"] = ("fosforo", "Outros", false),
            ["SacoDeLixo"] = ("saco de lixo", "Outros", false),
            // "porta" foi adicionado à lista de exclusão global (PalavrasExcluidas) por causa
            // desse item -- "toalha de papel" sozinho trazia um PORTA-papel-toalha (acessório,
            // não o consumível) misturado com os rolos de verdade.
            ["ToalhaDePapel"] = ("toalha de papel", "Outros", false),

            // Molhos e Temperos (card #59) -- categorias novas, testadas ao vivo em 2026-09-21.
            // "molho barbecue"/"molho chimichurri": alguns resultados são carne pronta COM molho
            // (ex: "Lombo Suíno com Molho Barbecue", "Costela com Molho Barbecue") em vez da
            // garrafa de molho em si -- só 1-2 amostras entre 10+, o filtro de outlier (IQR/
            // mediana) já descarta sozinho, sem precisar de exclusão extra (testado: valores
            // ~R$40-75 ficam fora do IQR quando a maioria das amostras é ~R$15-33).
            ["MolhoBarbecue"] = ("molho barbecue", "Molho", false),
            ["MolhoChimichurri"] = ("molho chimichurri", "Molho", false),
            ["PimentaDoReino"] = ("pimenta do reino", "Tempero", false),

            // Fase 2 (card #59), testados ao vivo em 2026-09-21.
            ["MolhoDeAlho"] = ("molho de alho", "Molho", false),
            ["MolhoDePimenta"] = ("molho de pimenta", "Molho", false),
            ["Ketchup"] = ("ketchup", "Molho", false),
            ["Mostarda"] = ("mostarda", "Molho", false),
            ["MaioneseVerde"] = ("maionese verde", "Molho", false),
            ["Paprica"] = ("paprica", "Tempero", false),
            // "alecrim tempero" (não "alecrim" sozinho) de propósito -- testado ao vivo que
            // "alecrim" puro traz majoritariamente sabonete/incenso/perfume com esse aroma (é um
            // cheiro popular em produtos de limpeza/higiene no Brasil), não o tempero em si. Exigir
            // "tempero" no nome filtra isso (só 2 amostras reais sobram, mas limpas).
            ["Alecrim"] = ("alecrim tempero", "Tempero", false),
            ["Oregano"] = ("oregano", "Tempero", false),
            // Cominho removido da tela (ajuste de ingredientes, 2026-09-21) -- sem entrada aqui, ver
            // comentário em PrecosFallback.cs.
            ["AlhoPicado"] = ("alho picado", "Tempero", true),
            ["TemperoProntoParaCarne"] = ("tempero pronto para carne", "Tempero", false),
            ["MolhoIngles"] = ("molho ingles", "Tempero", false),
            // "limao taiti kg" (não "limao" sozinho) de propósito -- testado ao vivo que "limao"
            // puro traz majoritariamente produto de limpeza, suco, refrigerante, iogurte e até
            // espremedor de limão (utensílio) -- exigir "taiti" no nome trava só no fruto cru.
            ["Limao"] = ("limao taiti kg", "Tempero", true),

            // Ajuste de ingredientes (2026-09-21), testados ao vivo contra Zaffari/Atacadão/Muffato.
            ["TemperoVerde"] = ("tempero verde", "Tempero", false),
            // "sal de parrilla": "parrilla" era palavra da lista de exclusão GLOBAL (protegia Sal
            // Grosso de misturar com essa linha) -- removida daqui pra baixo em PalavrasExcluidas,
            // já que bloquearia esse item buscar a si mesmo. Testado ao vivo que Sal Grosso continua
            // protegido sozinho (nenhum produto de parrilla tem "grosso" no nome) -- mesmo padrão já
            // usado antes pro "provolone"/"molho".
            ["SalDeParrilla"] = ("sal de parrilla", "Tempero", false),
            // "azeite de oliva": amostra com variação de preço grande (linhas importadas premium
            // convivem com garrafas nacionais baratas) -- aceito, é a realidade do mercado pra esse
            // produto, não contaminação de produto errado. Filtro de mediana/IQR reduz o impacto.
            ["AzeiteDeOliva"] = ("azeite de oliva", "Tempero", false),
            // "mostarda mel" (sem o "e") -- termo mais limpo, pega tanto "Mostarda com Mel" quanto
            // "Mostarda e Mel" (nomes reais variam entre as marcas). Resíduo pequeno (1 chips sabor
            // mostarda-mel, sem "salgadinho" no nome pra já cair na exclusão global) aceito -- é
            // minoria da amostra e mais barato que o produto real, o filtro de mediana/IQR descarta.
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

        // Palavras genéricas (unidade/finalidade) removidas do termo de busca pra sobrar só a
        // palavra-chave central do produto — ver ObterPalavrasChave logo abaixo. NÃO inclui a espécie
        // (bovino/bovina/suino/suina/frango) de propósito: testado ao vivo que "Picanha" tem versão
        // bovina E suína com nomes reais parecidos — removendo a espécie da exigência, "picanha suina
        // kg" passava a aceitar "Picanha Bovina a Vácuo" (R$82/kg) no Super Muffato, quase dobrando o
        // preço calculado. Mantendo a espécie como obrigatória, esse cruzamento fica bloqueado.
        private static readonly HashSet<string> PalavrasGenericasBusca = new()
        {
            "kg", "g", "unidade", "pacote", "pote",
            "pronto", "pronta", "churrasco", "vegetal", "branco", "de", "da", "do", "5kg", "3kg", "1kg",
        };

        // Tira acentos comuns do português — os termos de busca já são escritos sem acento no
        // código, mas os nomes reais dos produtos na loja vêm acentuados ("Filé", "Coração").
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

        // Reduz o termo de busca à(s) palavra(s) que realmente identificam o produto (ex: "cupim
        // bovino kg" → ["cupim"]), removendo qualificadores genéricos. Usado como um filtro de
        // EXIGÊNCIA (produto tem que conter todas essas palavras), complementar ao PalavrasExcluidas
        // (que é um filtro de EXCLUSÃO) — pega casos que a lista de exclusão não previu, como uma
        // fonte devolvendo um "cardápio genérico" de produtos não relacionados quando a busca não
        // acha nada específico (visto ao vivo: Super Muffato devolvia o MESMO combo de Contra Filé/
        // Rabo/Patinho/Fígado/Coxão Mole tanto pra "cupim bovino kg" quanto pra "matambre bovino kg"
        // — nenhum dos dois resultados era o corte pedido).
        private static string[] ObterPalavrasChave(string termoBusca)
        {
            return termoBusca
                .Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Where(p => !PalavrasGenericasBusca.Contains(p.ToLowerInvariant()))
                .Select(p => p.ToLowerInvariant())
                .ToArray();
        }

        // Achado ao vivo em 2026-09-21 (card #59): palavra-chave que COMEÇA COM DÍGITO (ex: "5l",
        // "1,5l", "350ml") é vulnerável a duas inconsistências de formatação do nome real do
        // produto, que um Contains() simples não distingue:
        //
        // 1) FALSO POSITIVO -- o número pode vir "colado" dentro de um número MAIOR sem espaço.
        //    Achado real: termo "agua mineral 5l" (AguaGalao, card #53) casava com "Água Mineral
        //    Nestlé Pureza Vital Com gás 1,5L" (a keyword "5l" é um substring de "1,5L") -- o
        //    preço de uma garrafinha de 1,5L (R$3,19) ficava salvo como se fosse o preço do
        //    galão de 5L, subestimando bastante o orçamento de água pra churrasco grande.
        // 2) FALSO NEGATIVO -- o nome pode ter um ESPAÇO onde o termo de busca não tem. Achado
        //    junto: termo "ice tea 1,5l" (ChaGelado) NÃO casava com "Chá Ice Tea Limão Leão 1,5
        //    Litro" (escrito por extenso, com espaço entre "5" e "Litro") -- perdia amostra
        //    legítima só por causa da formatação.
        //
        // Corrige os dois: remove o espaço entre dígito e letra do nome do produto antes de
        // comparar (resolve o falso negativo), e exige que o dígito da palavra-chave não venha
        // logo depois de outro dígito/vírgula/ponto no nome (não pode ser parte de um número
        // maior -- resolve o falso positivo). Palavras que NÃO começam com dígito (a imensa
        // maioria, ex: "picanha", "sal", "grosso") continuam com Contains simples, sem mudança de
        // comportamento -- essa lógica só entra em jogo pros ~9 termos numéricos do sistema.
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

        // Palavras que sinalizam um produto de categoria/unidade diferente da pretendida, vistas
        // poluindo buscas de verdade (ft= da VTEX é por relevância, não por frase exata — ex:
        // "sal grosso kg" também retornava "Salame..." e "Sal Rosa do Himalaia"). Genéricas o
        // bastante pra não arriscar excluir um match legítimo de outro item.
        private static readonly string[] PalavrasExcluidas = new[]
        {
            "ração",          // ex: "Ração para Cães...Arroz 1kg" poluindo busca de arroz
            "churrasqueira",  // grelha/equipamento, não o carvão em si
            "salame",         // embutido diferente, poluía busca de sal grosso
            "himalaia",       // sal gourmet, poluía busca de sal grosso comum
            "preço por quilo", // sinaliza produto vendido por kg na peça, não pacote fechado
            // Adicionadas testando os itens novos do card #33:
            "jerked",         // carne seca, poluía busca de Coxão Duro
            "charque",        // idem, carne seca
            "salgadinho",     // chips com sabor de torresmo, não torresmo de verdade
            "farinha",        // poluía busca de mandioca (farinha de mandioca) e milho
            "amido",          // amido de milho poluindo busca de milho
            "goma",           // goma de mandioca (polvilho) poluindo busca de mandioca
            "bolo",           // mistura pra bolo de milho/mandioca/pão de queijo
            "pizza",          // "pizza de pão de queijo" poluindo busca de pão de queijo
            "bebida",         // "bebida láctea sabor milho" poluindo busca de milho
            // Achadas validando os preços dos itens novos do card #51 (2026-09-18): "bife ancho
            // bovino kg" e "bife chorizo bovino kg" tem poucas amostras no total (só a Zaffari
            // devolve produto de verdade), então 1 item de linha premium/importada sozinho já
            // dobra ou triplica a média/mediana -- visto ao vivo: "Bife de Ancho Bovino Wagyu
            // Congelado Guidara" R$239,80 e "Bife Ancho Bovino Angus Congelado Las Piedras"
            // R$199,90 ao lado do produto normal (Bassi, R$78,80) inflavam o preço salvo pra
            // R$172,83/kg. "guidara" e "las piedras" são marcas de linha importada/boutique
            // específicas (não descrição genérica de corte), seguro excluir sem arriscar cortes
            // normais de outras buscas. "wagyu" também global -- é sempre um marcador de linha
            // ultra-premium, nunca o produto "padrão" que a calculadora deveria precificar.
            // Não excluí "angus" sozinho (testado: aparece também em produtos de preço normal,
            // ex: "Costela Bovina Selecionada Resfriada Angus" R$59,90 -- excluir teria descartado
            // amostra legítima em outras buscas).
            "wagyu",
            "guidara",
            "las piedras",
            // Achadas fazendo a auditoria geral de preços do card #51 (2026-09-18), comparando
            // com médias de mercado (pesquisa Procon/sites de preço): Maminha, Vazio e Coxão Mole
            // vinham 40-90% acima da mediana nacional por causa de linhas de origem/marca
            // importada específicas misturadas com o corte normal -- mesmo padrão do Wagyu/Las
            // Piedras acima, produtos de verdade mas não o que a calculadora deveria precificar
            // pra um churrasco comum. Ex: "Vazio Bovino Uruguaio" R$94,80 e "Maminha Bovina
            // Resfriada Hereford" R$99,90 ao lado do produto normal (R$65-80). "gran selezione"
            // e "estâncias" são nomes de linha boutique específicos (não descrição genérica).
            // Não excluí "angus" (mesmo motivo de antes: aparece também em preço normal) nem
            // "novilho" (isso é normal/mainstream, não é marcador de premium).
            "uruguai",
            "hereford",
            "gran selezione",
            "estâncias",
            // "Strogonoff"/"Brochete" são pratos prontos ou espetinhos montados, não o corte cru
            // pra assar -- poluíam a busca de Coxão Mole (visto ao vivo: "Coxão Mole Bovino
            // Brochete" e "...para Strogonoff" custando mais que o corte em peça).
            "strogonoff",
            "brochete",
            // Achadas testando os itens novos do card #59 fase 2 (2026-09-21):
            "snack",     // ex: "Snack de Arroz Kalassi Páprica" poluindo busca de Páprica/Orégano
            "amendoim",  // ex: "Amendoim Crocante Yoki Molho de Pimenta" poluindo busca de Molho de Pimenta
            "porta",     // ex: "Porta Papel Toalha Bambu" (acessório) poluindo busca de Toalha de Papel
        };

        // Removido daqui em 2026-09-18 (card #51): "provolone" estava nessa lista pra proteger a
        // busca de QueijoCoalho de poluição, mas isso também bloqueava o item Provolone NOVO
        // buscar a si mesmo (a palavra exigida do próprio termo de busca batia na exclusão
        // global, então o preço nunca era atualizado -- ficava preso no valor de fallback).
        // Testado ao vivo que o filtro de palavra-chave obrigatória (ObterPalavrasChave, ver
        // abaixo) já protege QueijoCoalho sozinho (exige "queijo" E "coalho" no nome, um produto
        // de Provolone não tem "coalho") -- a exclusão explícita virou redundante depois que esse
        // filtro foi adicionado (card #30), só continuava aqui por inércia.
        //
        // Mesmo motivo pra remover "molho" em 2026-09-21 (card #59): protegia a busca de
        // Maionese de um "Molho X" aparecer misturado, mas isso bloquearia por completo os itens
        // NOVOS de Molho (MolhoBarbecue/MolhoChimichurri) buscarem a si mesmos. Testado ao vivo:
        // "maionese pote" ainda não traz nenhum "Molho Barbecue" com a exclusão removida, porque
        // o filtro de palavra-chave obrigatória já exige "maionese" no nome (um produto de molho
        // não tem essa palavra) -- mesma proteção do Provolone acima.
        //
        // Mesmo motivo pra remover "parrilla" em 2026-09-21 (ajuste de ingredientes): protegia a
        // busca de Sal Grosso de uma linha "Sal de Parrilla" aparecer misturada, mas bloquearia por
        // completo o item NOVO SalDeParrilla buscar a si mesmo. Testado ao vivo: "sal grosso" não
        // traz nenhum produto de parrilla com a exclusão removida, porque o filtro de palavra-chave
        // obrigatória já exige "grosso" no nome (nenhum produto de parrilla tem essa palavra) --
        // mesma proteção do Provolone/Molho acima.

        // Acha um peso de pacote no NOME do produto (ex: "2,5kg", "500g") pra normalizar o preço dos
        // itens vendidoPorKg=true. Pega a ÚLTIMA ocorrência (peso de pacote costuma vir no final do
        // nome em português: "Linguiça Paio Aurora 2,5kg"), com "kg" testado antes de "g" na
        // alternativa pra não cortar o "kg" em "kg" pela metade quando os dois cabem na posição.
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

        /// <summary>
        /// Extrai preços do JSON padrão VTEX (múltiplas lojas usam o mesmo formato).
        ///
        /// palavrasChave (ver ObterPalavrasChave) exige que o nome do produto contenha TODAS as
        /// palavras centrais do termo de busca — descarta o produto senão. Pega casos que a lista de
        /// exclusão (PalavrasExcluidas) não cobre, como uma fonte devolvendo produtos genéricos sem
        /// relação nenhuma com a busca em vez de lista vazia.
        ///
        /// vendidoPorKg controla se o preço bruto passa por normalização de peso antes de entrar na
        /// amostra — ver comentário de ProdutosParaBuscar. Quando true e o nome do produto tem um
        /// peso de pacote (ex: "2,5kg"), divide o preço por esse peso: a VTEX mistura, na mesma
        /// busca, item vendido a granel (Price já por kg) com pacote fechado multi-kg (Price é do
        /// pacote inteiro) — sem isso, um pacote de 2,5kg vira "preço de 1kg" na média.
        /// </summary>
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
                        var nomeLower = nomeProduto.ToLowerInvariant();
                        if (PalavrasExcluidas.Any(p => nomeLower.Contains(p)))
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
