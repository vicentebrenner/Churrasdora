using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface ILogAuditoriaRepository
    {
        Task Adicionar(LogAuditoria log);

        /// <summary>Retorna todos os logs, mais recentes primeiro.</summary>
        Task<IEnumerable<LogAuditoria>> ObterTodos();
    }
}
