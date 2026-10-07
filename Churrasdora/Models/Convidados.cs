namespace Churrasdora.Business.Models
{
    public class Convidados : Base
    {
        public int Homens { get; set; } = 0;
        public int Mulheres { get; set; } = 0;

        public int AdultosSemAlcool { get; set; } = 0;
        public int Criancas { get; set; } = 0;
        public int NaoComemCarne { get; set; } = 0;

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
