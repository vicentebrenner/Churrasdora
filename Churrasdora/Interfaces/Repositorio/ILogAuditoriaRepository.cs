using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    /// <summary>
    /// Contrato do repositório de logs de auditoria do painel admin.
    /// </summary>
    public interface ILogAuditoriaRepository
    {
        /// <summary>Registra uma nova entrada de log.</summary>
        Task Adicionar(LogAuditoria log);

        /// <summary>Retorna todos os logs, mais recentes primeiro.</summary>
        Task<IEnumerable<LogAuditoria>> ObterTodos();

        /// <summary>Remove um log (ex: entradas de teste). Retorna false se não encontrado.</summary>
        Task<bool> Remover(Guid id);
    }
}
