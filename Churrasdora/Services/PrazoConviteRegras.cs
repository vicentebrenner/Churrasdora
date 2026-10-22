using System.Globalization;

namespace Churrasdora.Business.Services
{
    public static class PrazoConviteRegras
    {
        public const string MensagemEncerrado = "As respostas deste convite foram encerradas pelo anfitrião.";
        private static DateOnly Hoje(DateTimeOffset? agora) => DateOnly.FromDateTime((agora ?? DateTimeOffset.UtcNow).ToOffset(TimeSpan.FromHours(-3)).DateTime);
        private static bool Ler(string? texto, out DateOnly data) => DateOnly.TryParseExact(texto, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out data);

        public static bool Encerrado(string? prazo, DateTimeOffset? agora = null) => Ler(prazo, out var data) && Hoje(agora) > data;

        public static string? Validar(string? prazo, string? dataEvento, DateTimeOffset? agora = null)
        {
            if (prazo == null) return null;
            if (!Ler(prazo, out var data)) return "Informe uma data válida no formato AAAA-MM-DD.";
            if (data < Hoje(agora)) return "O prazo não pode ser anterior a hoje.";
            if (Ler(dataEvento, out var evento) && data > evento) return "O prazo não pode ser depois da data do churrasco.";
            return null;
        }
    }
}
