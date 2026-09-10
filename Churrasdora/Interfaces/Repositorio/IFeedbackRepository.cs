using System;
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

        /// <summary>Remove um feedback (ex: spam ou entrada de teste). Retorna false se não encontrado.</summary>
        Task<bool> Remover(Guid id);

        /// <summary>Remove nome/e-mail dos feedbacks de um usuário que excluiu a conta, mantendo nota e mensagem.</summary>
        Task AnonimizarPorUsuarioId(string usuarioId);

        /// <summary>Verifica se o usuário já enviou um feedback no dia de hoje (UTC).</summary>
        Task<bool> JaEnviouHoje(string usuarioId);
    }
}
