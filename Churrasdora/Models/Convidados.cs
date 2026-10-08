namespace Churrasdora.Business.Models
{
    public class Convidados : Base
    {
        public int Homens { get; set; } = 0;
        public int Mulheres { get; set; } = 0;
        public int Criancas { get; set; } = 0;
        public int NaoBebemHomens { get; set; } = 0;
        public int NaoBebemMulheres { get; set; } = 0;
        public int NaoComemCarneHomens { get; set; } = 0;
        public int NaoComemCarneMulheres { get; set; } = 0;
        public int NaoComemCarneCriancas { get; set; } = 0;

        // Totais gravados a partir dos números por tipo; o cálculo e a divisão usam só os totais.
        public int NaoBebemAlcool { get; set; } = 0;
        public int NaoComemCarne { get; set; } = 0;

        public bool NaoBebemValido() =>
            NaoBebemHomens >= 0 && NaoBebemHomens <= Homens &&
            NaoBebemMulheres >= 0 && NaoBebemMulheres <= Mulheres;

        public bool NaoComemCarneValido() =>
            NaoComemCarneHomens >= 0 && NaoComemCarneHomens <= Homens &&
            NaoComemCarneMulheres >= 0 && NaoComemCarneMulheres <= Mulheres &&
            NaoComemCarneCriancas >= 0 && NaoComemCarneCriancas <= Criancas;

        public void SincronizarTotais()
        {
            NaoBebemAlcool = NaoBebemHomens + NaoBebemMulheres;
            NaoComemCarne = NaoComemCarneHomens + NaoComemCarneMulheres + NaoComemCarneCriancas;
        }

        public int CalcularTotalPessoas()
        {
            return Homens + Mulheres + Criancas;
        }

        public int CalcularTotalPagantes()
        {
            return Homens + Mulheres;
        }

        public int CalcularBebedores()
        {
            return Math.Max(0, Homens + Mulheres - NaoBebemAlcool);
        }
    }
}
