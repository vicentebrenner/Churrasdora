using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IContaExcluidaRepository
    {
        Task Registrar(string nome, string email);

        /// <summary>Retorna todas as exclusões registradas, mais recentes primeiro.</summary>
        Task<IEnumerable<ContaExcluida>> ObterTodas();

        /// <summary>Remove um registro de auditoria. Retorna false se não encontrado.</summary>
        Task<bool> Remover(Guid id);
    }
}
