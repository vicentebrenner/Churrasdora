using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces
{
    public interface ICalculadoraService
    {
        Resultado Calcular(Configuracao config, Convidados convidados, string nomeEvento);
    }
}