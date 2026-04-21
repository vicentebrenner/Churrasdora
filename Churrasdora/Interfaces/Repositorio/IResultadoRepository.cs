using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IResultadoRepository
    {
        Task AdicionarResultado(Resultado resultado);
        Task<Resultado> ObterResultado(Guid id);
        Task<IEnumerable<Resultado>> ObterTodosOsResultados();
        Task AtualizarResultado(Resultado resultado);
        Task DeletarResultado(Guid id);
        Task<Resultado> ObterResultadoPorEvento(string nomeEvento);
    }
}
