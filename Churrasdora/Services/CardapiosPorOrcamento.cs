using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;

namespace Churrasdora.Business.Services;

public record SelecaoCardapio
{
    public List<CorteBovino> CortesBovinos { get; init; } = [];
    public List<CorteSuino> CortesSuinos { get; init; } = [];
    public List<CorteFrango> CortesFrango { get; init; } = [];
    public List<CorteCordeiro> CortesCordeiro { get; init; } = [];
    public List<Petisco> Petiscos { get; init; } = [];
    public List<Bebida> Bebidas { get; init; } = [];
    public List<ItemExtra> ItensExtras { get; init; } = [];
    public List<Molho> Molhos { get; init; } = [];
    public List<Tempero> Temperos { get; init; } = [];

    public Configuracao Configuracao(double margem, bool carvao) => new()
    {
        CortesBovinos = CortesBovinos.ToList(), CortesSuinos = CortesSuinos.ToList(), CortesFrango = CortesFrango.ToList(), CortesCordeiro = CortesCordeiro.ToList(),
        Petiscos = Petiscos.ToList(), Bebidas = Bebidas.ToList(), ItensExtras = ItensExtras.ToList(), Molhos = Molhos.ToList(), Temperos = Temperos.ToList(),
        MargemExtra = margem, CalcularCarvao = carvao
    };
}
public record CardapioOrcamento(string Id, string Nome, string Descricao, SelecaoCardapio Selecao);
public record CalculoReferenciado(Resultado Resultado, IReadOnlyList<string> SemPreco);
public record OpcaoOrcamento(string Id, string Nome, string Descricao, double? Total, double? PorPessoa, bool? CabeNoOrcamento, IReadOnlyList<string> SemPreco, SelecaoCardapio Selecao);

public static class CardapiosPorOrcamento
{
    // Escada de cardápios do mais barato ao mais caro. A tela escolhe quais mostrar conforme o orçamento da pessoa
    // (ver opcoesDoOrcamento em wwwroot/src/wizard.js). Os preços por pessoa de referência (16 convidados, 5 h):
    // 17, 38, 52, 68, 82, 100, 121 e 151 reais. O que muda de um degrau para o outro é a qualidade dos cortes,
    // a quantidade de petiscos e as bebidas: a carne por pessoa é a mesma em todos.
    public static IReadOnlyList<CardapioOrcamento> Faixas() =>
    [
        new("nivel-1", "Nível 1", "Frango, salsichão e pão, com água.", new()
        {
            CortesFrango = [CorteFrango.Coxa], Petiscos = [Petisco.Salsichao, Petisco.Pao], Bebidas = [Bebida.Agua]
        }),
        new("nivel-2", "Nível 2", "Coxão duro, salsichão, pão e farofa, com refrigerante.", new()
        {
            CortesBovinos = [CorteBovino.CoxaoDuro], Petiscos = [Petisco.Salsichao, Petisco.Pao, Petisco.Farofa], Bebidas = [Bebida.Refrigerante],
            ItensExtras = [ItemExtra.Gelo], Temperos = [Tempero.SalGrosso]
        }),
        new("nivel-3", "Nível 3", "Coxão duro, patinho, pernil e frango, com linguiça, pão e farofa.", new()
        {
            CortesBovinos = [CorteBovino.CoxaoDuro, CorteBovino.Patinho], CortesSuinos = [CorteSuino.Pernil], CortesFrango = [CorteFrango.Coxa],
            Petiscos = [Petisco.Linguica, Petisco.Pao, Petisco.Farofa], Bebidas = [Bebida.Refrigerante, Bebida.Agua],
            ItensExtras = [ItemExtra.Gelo], Molhos = [Molho.Vinagrete], Temperos = [Tempero.SalGrosso]
        }),
        new("nivel-4", "Nível 4", "Cortes acessíveis, linguiça, pão e farofa, com cerveja e refrigerante.", new()
        {
            CortesBovinos = [CorteBovino.CoxaoDuro, CorteBovino.Patinho], CortesSuinos = [CorteSuino.Pernil], CortesFrango = [CorteFrango.Coxa],
            Petiscos = [Petisco.Linguica, Petisco.Pao, Petisco.Farofa], Bebidas = [Bebida.Cerveja, Bebida.Refrigerante],
            ItensExtras = [ItemExtra.Gelo], Molhos = [Molho.Vinagrete], Temperos = [Tempero.SalGrosso]
        }),
        new("nivel-5", "Nível 5", "Picanha, alcatra, fraldinha, costelinha e frango, com pão de alho e queijo coalho.", new()
        {
            CortesBovinos = [CorteBovino.Picanha, CorteBovino.Alcatra, CorteBovino.Fraldinha], CortesSuinos = [CorteSuino.Costelinha],
            CortesFrango = [CorteFrango.Sobrecoxa, CorteFrango.Asa],
            Petiscos = [Petisco.PaoDeAlho, Petisco.QueijoCoalho, Petisco.Farofa, Petisco.LinguicaToscana], Bebidas = [Bebida.Cerveja, Bebida.Refrigerante, Bebida.Agua],
            ItensExtras = [ItemExtra.Gelo, ItemExtra.CopoDescartavel, ItemExtra.Guardanapo], Molhos = [Molho.Vinagrete, Molho.Maionese], Temperos = [Tempero.SalGrosso]
        }),
        new("nivel-6", "Nível 6", "Picanha, maminha, alcatra e picanha suína, com provolone e linguiça toscana.", new()
        {
            CortesBovinos = [CorteBovino.Picanha, CorteBovino.Maminha, CorteBovino.Alcatra], CortesSuinos = [CorteSuino.Costelinha, CorteSuino.PicanhaSuina],
            CortesFrango = [CorteFrango.Sobrecoxa, CorteFrango.Tulipa],
            Petiscos = [Petisco.PaoDeAlho, Petisco.QueijoCoalho, Petisco.Provolone, Petisco.LinguicaToscana], Bebidas = [Bebida.Cerveja, Bebida.Refrigerante, Bebida.Agua],
            ItensExtras = [ItemExtra.Gelo, ItemExtra.CopoDescartavel, ItemExtra.Guardanapo], Molhos = [Molho.Vinagrete, Molho.MolhoChimichurri],
            Temperos = [Tempero.SalGrosso, Tempero.PimentaDoReino]
        }),
        new("nivel-7", "Nível 7", "Cortes nobres, cordeiro e petiscos variados, com cerveja, vinho e outras bebidas.", new()
        {
            CortesBovinos = [CorteBovino.Picanha, CorteBovino.ContraFile, CorteBovino.FileMignon], CortesSuinos = [CorteSuino.PicanhaSuina], CortesFrango = [CorteFrango.Tulipa], CortesCordeiro = [CorteCordeiro.CostelaDeCordeiro],
            Petiscos = [Petisco.PaoDeAlho, Petisco.QueijoCoalho, Petisco.Provolone, Petisco.Coracaozinho], Bebidas = [Bebida.Cerveja, Bebida.Refrigerante, Bebida.Agua, Bebida.Vinho, Bebida.Suco],
            ItensExtras = [ItemExtra.Gelo, ItemExtra.CopoDescartavel, ItemExtra.PratoDescartavel, ItemExtra.Guardanapo], Molhos = [Molho.Vinagrete, Molho.MolhoChimichurri, Molho.MostardaComMel], Temperos = [Tempero.SalGrosso, Tempero.PimentaDoReino]
        }),
        new("nivel-8", "Nível 8", "O mais completo: filé mignon, ancho, cordeiro, chope, vinho e petiscos variados.", new()
        {
            CortesBovinos = [CorteBovino.Picanha, CorteBovino.FileMignon, CorteBovino.BifeAncho, CorteBovino.Entrecot, CorteBovino.Chuleta, CorteBovino.ContraFile, CorteBovino.Maminha],
            CortesSuinos = [CorteSuino.PicanhaSuina, CorteSuino.Costelinha, CorteSuino.FileMignonSuino, CorteSuino.Lombo],
            CortesFrango = [CorteFrango.Tulipa, CorteFrango.FileDePeito, CorteFrango.Peito],
            CortesCordeiro = [CorteCordeiro.CostelaDeCordeiro, CorteCordeiro.CarreDeCordeiro, CorteCordeiro.PernilDeCordeiro, CorteCordeiro.PaletaDeCordeiro],
            Petiscos = [Petisco.PaoDeAlho, Petisco.QueijoCoalho, Petisco.Provolone, Petisco.Coracaozinho, Petisco.BatataAssada, Petisco.AbacaxiAssado, Petisco.LinguicaToscana, Petisco.Torresmo, Petisco.PaoDeQueijo],
            Bebidas = [Bebida.Cerveja, Bebida.Vinho, Bebida.Suco, Bebida.Agua, Bebida.Refrigerante, Bebida.Chopp, Bebida.AguaDeCoco],
            ItensExtras = [ItemExtra.Gelo, ItemExtra.CopoDescartavel, ItemExtra.PratoDescartavel, ItemExtra.Guardanapo],
            Molhos = [Molho.Vinagrete, Molho.MolhoChimichurri, Molho.MostardaComMel, Molho.MolhoBarbecue], Temperos = [Tempero.SalGrosso, Tempero.PimentaDoReino]
        })
    ];

    public static string? Validar(double? orcamento) => orcamento.HasValue && (!double.IsFinite(orcamento.Value) || orcamento < 0)
        ? "Informe um orçamento por pessoa válido, a partir de R$ 0,00." : null;

    public static OpcaoOrcamento Apresentar(CardapioOrcamento cardapio, CalculoReferenciado calculo, int pessoas, double? orcamento)
    {
        double? total = calculo.SemPreco.Count == 0 ? calculo.Resultado.ValorTotal : null;
        double? porPessoa = total.HasValue ? Math.Round(total.Value / pessoas, 2, MidpointRounding.AwayFromZero) : null;
        bool? cabe = porPessoa.HasValue && orcamento.HasValue ? porPessoa.Value <= orcamento.Value : null;
        return new(cardapio.Id, cardapio.Nome, cardapio.Descricao, total, porPessoa, cabe, calculo.SemPreco, cardapio.Selecao);
    }

    public static string NomeDaReferencia(string nome) => CalculadoraService.ObterNomeExibicao(nome switch
    {
        "AguaGalao" => "Agua", "Arroz1kg" => "Arroz", "Carvao3kg" => "Carvão", _ => nome
    });
}
