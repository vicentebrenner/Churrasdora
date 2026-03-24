using Churrasdora.Business.Enums;
using Churrasdora.Business.Modelos;
using Churrasdora.Business.Servicos;
using System.Globalization;

Thread.CurrentThread.CurrentCulture = new CultureInfo("pt-BR");

Console.WriteLine("CHURRASDORA TESTE\n");

var convidados = new Convidados
{
    Homens = 5,
    Mulheres = 3,
    Idosos = 2,
    Criancas = 2
};

var config = new Configuracao
{
    CalcularCarvao = true,
    CortesBovinos = new List<CorteBovino> { CorteBovino.Picanha, CorteBovino.Vazio },
    CortesFrango = new List<CorteFrango> { CorteFrango.CoxinhaDaAsa },
    Petiscos = new List<Petisco> { Petisco.PaoDeAlho, Petisco.Linguica, Petisco.Coracaozinho }
};

var calculadora = new CalculadoraService();
string meuEvento = "Churrasco dos Guri";
Resultado resultadoFinal = calculadora.Calcular(config, convidados, meuEvento);

Console.WriteLine($"Evento: {resultadoFinal.NomeEvento}");
Console.WriteLine($"Data: {resultadoFinal.DataCriacao:dd/MM/yyyy HH:mm}");
Console.WriteLine(new string('-', 40));

Console.WriteLine($"Total de Carne: {resultadoFinal.TotalCarneKg:F2} kg");
Console.WriteLine($"Sacos de Carvão (5kg): {resultadoFinal.SacosCarvao}");
Console.WriteLine(new string('-', 40));

Console.WriteLine("LISTA DE COMPRAS:");
var itensAgrupados = resultadoFinal.ObterItensAgrupados();

foreach (var grupo in itensAgrupados)
{
    Console.WriteLine($"\n[ {grupo.Key} ]");
    foreach (var item in grupo)
    {
        string status = item.Comprado ? "[X]" : "[ ]";
        Console.WriteLine($"{status} {item.Nome}: {item.Quantidade:F2} {item.UnidadeMedida} - Est. {item.ValorAproximado:C2}");
    }
}

Console.WriteLine("\n" + new string('-', 40));
Console.WriteLine($"VALOR TOTAL ESTIMADO: {resultadoFinal.ValorTotal:C2}");
Console.WriteLine($"VALOR POR PAGANTE ({convidados.CalcularTotalPagantes()} pessoas): {resultadoFinal.ValorPorPagante:C2}");
Console.WriteLine(new string('-', 40));

Console.WriteLine("\nTeste finalizado. Pressione qualquer tecla para sair...");
Console.ReadKey();