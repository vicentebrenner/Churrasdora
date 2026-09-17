namespace Churrasdora.Business.Models
{
    public class Convidados : Base
    {
        public int Homens { get; set; } = 0;
        public int Mulheres { get; set; } = 0;

        // Antes era "Idosos" (card #19) -- não é mais sobre idade, e sim sobre não beber álcool.
        // Serve pra excluir essas pessoas da parte alcoólica (cerveja) do cálculo de bebida
        // (card #13), mantendo o consumo de carne própria (ver ConsumoAdultoSemAlcool em
        // CalculadoraService.cs).
        public int AdultosSemAlcool { get; set; } = 0;
        public int Criancas { get; set; } = 0;

        public int CalcularTotalPessoas()
        {
            return Homens + Mulheres + AdultosSemAlcool + Criancas;
        }

        public int CalcularTotalPagantes()
        {
            return Homens + Mulheres + AdultosSemAlcool;
        }
    }
}
