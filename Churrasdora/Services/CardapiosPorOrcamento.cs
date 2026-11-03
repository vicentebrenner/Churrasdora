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
    public static IReadOnlyList<CardapioOrcamento> Faixas() =>
    [
        new("economico", "Econômico", "Cortes acessíveis, linguiça, pão e farofa, com cerveja e refrigerante.", new()
        {
            CortesBovinos = [CorteBovino.CoxaoDuro], CortesSuinos = [CorteSuino.Pernil], CortesFrango = [CorteFrango.Coxa],
            Petiscos = [Petisco.Linguica, Petisco.Pao, Petisco.Farofa], Bebidas = [Bebida.Cerveja, Bebida.Refrigerante],
            ItensExtras = [ItemExtra.Gelo], Molhos = [Molho.Vinagrete], Temperos = [Tempero.SalGrosso]
        }),
        new("tradicional", "Tradicional", "Alcatra, costela, fraldinha, suíno e frango, com pão de alho e queijo coalho.", new()
        {
            CortesBovinos = [CorteBovino.Alcatra, CorteBovino.Costela, CorteBovino.Fraldinha], CortesSuinos = [CorteSuino.Costelinha], CortesFrango = [CorteFrango.Sobrecoxa, CorteFrango.Asa],
            Petiscos = [Petisco.PaoDeAlho, Petisco.QueijoCoalho, Petisco.Farofa, Petisco.LinguicaToscana], Bebidas = [Bebida.Cerveja, Bebida.Refrigerante, Bebida.Agua],
            ItensExtras = [ItemExtra.Gelo, ItemExtra.CopoDescartavel, ItemExtra.Guardanapo], Molhos = [Molho.Vinagrete, Molho.Maionese], Temperos = [Tempero.SalGrosso]
        }),
        new("caprichado", "Caprichado", "Cortes nobres, cordeiro e petiscos variados, com cerveja, vinho e outras bebidas.", new()
        {
            CortesBovinos = [CorteBovino.Picanha, CorteBovino.ContraFile, CorteBovino.FileMignon], CortesSuinos = [CorteSuino.PicanhaSuina], CortesFrango = [CorteFrango.Tulipa], CortesCordeiro = [CorteCordeiro.CostelaDeCordeiro],
            Petiscos = [Petisco.PaoDeAlho, Petisco.QueijoCoalho, Petisco.Provolone, Petisco.Coracaozinho], Bebidas = [Bebida.Cerveja, Bebida.Refrigerante, Bebida.Agua, Bebida.Vinho, Bebida.Suco],
            ItensExtras = [ItemExtra.Gelo, ItemExtra.CopoDescartavel, ItemExtra.PratoDescartavel, ItemExtra.Guardanapo], Molhos = [Molho.Vinagrete, Molho.MolhoChimichurri, Molho.MostardaComMel], Temperos = [Tempero.SalGrosso, Tempero.PimentaDoReino]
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
