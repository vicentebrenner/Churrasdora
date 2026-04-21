using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IConvidadosRepository
    {
        Task AdicionarConvidados(Convidados convidados);
        Task<Convidados> ObterConvidados(Guid id);
        Task<IEnumerable<Convidados>> ObterTodosOsConvidados();
        Task AtualizarConvidados(Convidados convidados);
        Task DeletarConvidados(Guid id);
    }
}
