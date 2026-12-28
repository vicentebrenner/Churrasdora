using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Controllers;

namespace Churrasdora.Business.Services;

public static class RequisicaoChurrascoRegras
{
    private static readonly string DuracaoInvalidaMensagem = $"A duração deve ficar entre {CalculadoraService.DuracaoMinimaHoras} e {CalculadoraService.DuracaoMaximaHoras} horas.";

    private static bool DuracaoValida(int? horas) =>
        horas == null || (horas >= CalculadoraService.DuracaoMinimaHoras && horas <= CalculadoraService.DuracaoMaximaHoras);

    private const int LimiteLocalEvento = 120;
    private static readonly string LocalInvalidoMensagem = $"O local pode ter no máximo {LimiteLocalEvento} caracteres.";

    private static bool LocalValido(string? local) => local == null || local.Length <= LimiteLocalEvento;

    private const int LimiteNomeEvento = 100;
    private const string NomeEventoInvalidoMensagem = "O nome do evento pode ter no máximo 100 caracteres.";
    private const string NomeEventoVazioMensagem = "Informe o nome do churrasco.";
    private const string DataInvalidaMensagem = "Informe a data do evento no formato AAAA-MM-DD.";
    private const string HorarioInvalidoMensagem = "Informe o horário do evento no formato HH:mm.";

    private static bool NomeEventoValido(string nome) => nome.Length <= LimiteNomeEvento;
    private static bool DataEventoValida(string? data) => string.IsNullOrEmpty(data) || DateOnly.TryParseExact(data, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out _);
    private static bool HorarioEventoValido(string? horario) => string.IsNullOrEmpty(horario) || TimeOnly.TryParseExact(horario, "HH:mm", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out _);

    private const string LocalizacaoInvalidaMensagem = "O ponto marcado no mapa é inválido.";

    private static bool LocalizacaoValida(double? latitude, double? longitude) =>
        latitude.HasValue == longitude.HasValue
        && (!latitude.HasValue || (double.IsFinite(latitude.Value) && latitude.Value >= -90 && latitude.Value <= 90
            && double.IsFinite(longitude!.Value) && longitude.Value >= -180 && longitude.Value <= 180));

    private const string NaoComemCarneInvalidoMensagem = "Quem não come carne não pode passar do total de homens, mulheres e crianças do churrasco.";
    private const string NaoBebemAlcoolInvalidoMensagem = "Quem não bebe álcool não pode passar do total de homens e de mulheres do churrasco.";

    private static bool NaoComemCarneValido(Convidados? c) => c == null || c.NaoComemCarneValido();

    private static bool NaoBebemAlcoolValido(Convidados? c) => c == null || c.NaoBebemValido();

    private const int LimitePessoas = 5000;
    private const int LimiteProdutosGenericos = 100;

    private static bool QuantidadesValidas(Convidados? convidados)
    {
        if (convidados == null) return false;
        int[] quantidades = [convidados.Homens, convidados.Mulheres, convidados.Criancas,
            convidados.NaoBebemHomens, convidados.NaoBebemMulheres, convidados.NaoComemCarneHomens,
            convidados.NaoComemCarneMulheres, convidados.NaoComemCarneCriancas,
            convidados.NaoBebemAlcool, convidados.NaoComemCarne];
        var total = (long)convidados.Homens + convidados.Mulheres + convidados.Criancas;
        return quantidades.All(quantidade => quantidade >= 0 && quantidade <= LimitePessoas)
            && total >= 1 && total <= LimitePessoas;
    }

    private static bool OpcoesValidas<T>(List<T>? opcoes) where T : struct, Enum =>
        opcoes != null && opcoes.Count <= Enum.GetValues<T>().Length
        && opcoes.Distinct().Count() == opcoes.Count && opcoes.All(opcao => Enum.IsDefined(opcao));

    private static bool SelecaoValida(Configuracao configuracao) =>
        OpcoesValidas(configuracao.CortesBovinos) && OpcoesValidas(configuracao.CortesSuinos)
        && OpcoesValidas(configuracao.CortesFrango) && OpcoesValidas(configuracao.CortesCordeiro)
        && OpcoesValidas(configuracao.Petiscos) && OpcoesValidas(configuracao.Bebidas)
        && OpcoesValidas(configuracao.ItensExtras) && OpcoesValidas(configuracao.Molhos)
        && OpcoesValidas(configuracao.Temperos);

    public static string? Validar(RequisicaoChurrasco request)
    {
        if (!QuantidadesValidas(request.Convidados))
            return $"As quantidades devem ficar entre 0 e {LimitePessoas}, com um total de 1 a {LimitePessoas} convidados.";
        var configuracao = request.Configuracao;
        if (configuracao == null || !SelecaoValida(configuracao))
            return "Selecione apenas opções disponíveis, sem repetir cortes, petiscos, bebidas, extras, molhos ou temperos.";
        if (configuracao.ProdutosGenericos == null || configuracao.ProdutosGenericos.Count > LimiteProdutosGenericos
            || configuracao.ProdutosGenericos.Contains(Guid.Empty)
            || configuracao.ProdutosGenericos.Distinct().Count() != configuracao.ProdutosGenericos.Count)
            return $"Selecione no máximo {LimiteProdutosGenericos} produtos adicionais, com identificadores válidos e sem repetições.";
        if (!double.IsFinite(configuracao.MargemExtra) || configuracao.MargemExtra < 0 || configuracao.MargemExtra > 100)
            return "A margem de sobra deve ficar entre 0 e 100%.";
        if (!DuracaoValida(request.DuracaoHoras)) return DuracaoInvalidaMensagem;
        if (string.IsNullOrWhiteSpace(request.NomeEvento)) return NomeEventoVazioMensagem;
        if (!NomeEventoValido(request.NomeEvento)) return NomeEventoInvalidoMensagem;
        if (!DataEventoValida(request.DataEvento)) return DataInvalidaMensagem;
        if (!HorarioEventoValido(request.HorarioEvento)) return HorarioInvalidoMensagem;
        if (!LocalValido(request.LocalEvento)) return LocalInvalidoMensagem;
        if (!LocalizacaoValida(request.Latitude, request.Longitude)) return LocalizacaoInvalidaMensagem;
        if (!NaoComemCarneValido(request.Convidados)) return NaoComemCarneInvalidoMensagem;
        if (!NaoBebemAlcoolValido(request.Convidados)) return NaoBebemAlcoolInvalidoMensagem;
        return null;
    }

}
