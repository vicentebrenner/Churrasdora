using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    /// <summary>
    /// Contrato do repositório de auditoria de contas autoexcluídas.
    /// </summary>
    public interface IContaExcluidaRepository
    {
        /// <summary>Registra uma exclusão de conta.</summary>
        Task Registrar(string nome, string email);

        /// <summary>Retorna todas as exclusões registradas, mais recentes primeiro.</summary>
        Task<IEnumerable<ContaExcluida>> ObterTodas();

        /// <summary>Remove um registro de auditoria (ex: entradas de teste). Retorna false se não encontrado.</summary>
        Task<bool> Remover(Guid id);
    }
}
