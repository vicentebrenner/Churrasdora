using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    /// <summary>
    /// Contrato do repositório de feedback dos usuários (nota + mensagem opcional).
    /// </summary>
    public interface IFeedbackRepository
    {
        /// <summary>Registra um novo feedback.</summary>
        Task Adicionar(string usuarioId, string nomeUsuario, string emailUsuario, int estrelas, string? mensagem);

        /// <summary>Retorna todos os feedbacks, mais recentes primeiro.</summary>
        Task<IEnumerable<Feedback>> ObterTodos();
    }
}
