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
        /// <summary>Registra um novo feedback ou atualiza o feedback existente do usuário, salvando a versão anterior no histórico.</summary>
        Task AdicionarOuAtualizar(string usuarioId, string nomeUsuario, string emailUsuario, int estrelas, string? mensagem);

        /// <summary>Retorna o feedback atual do usuário (se houver).</summary>
        Task<Feedback?> ObterPorUsuarioId(string usuarioId);

        /// <summary>Retorna um feedback pelo Id (sem carregar a lista inteira). Retorna null se não encontrado.</summary>
        Task<Feedback?> ObterPorId(Guid id);

        /// <summary>Retorna o histórico de edições/versões de um determinado feedback.</summary>
        Task<IEnumerable<FeedbackHistorico>> ObterHistorico(Guid feedbackId);

        /// <summary>Retorna todos os feedbacks, mais recentes primeiro.</summary>
        Task<IEnumerable<Feedback>> ObterTodos();

        /// <summary>Remove um feedback (ex: spam ou entrada de teste). Retorna false se não encontrado.</summary>
        Task<bool> Remover(Guid id);

        /// <summary>Remove nome/e-mail dos feedbacks de um usuário que excluiu a conta, mantendo nota e mensagem.</summary>
        Task AnonimizarPorUsuarioId(string usuarioId);
    }
}
