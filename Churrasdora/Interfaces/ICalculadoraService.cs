using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces
{
    public interface ICalculadoraService
    {
        Task<Resultado> Calcular(Configuracao config, Convidados convidados, string nomeEvento, int? duracaoHoras = null, int ajusteCalorPercentual = 0,
            IReadOnlyDictionary<string, Churrasdora.Business.Services.AjusteHistorico>? ajusteHistorico = null);
    }
}
