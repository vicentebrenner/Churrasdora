using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IFeedbackRepository
    {
        /// <summary>Registra ou atualiza o feedback do usuário, salvando a versão anterior no histórico.</summary>
        Task AdicionarOuAtualizar(string usuarioId, string nomeUsuario, string emailUsuario, int estrelas, string? mensagem);

        Task<Feedback?> ObterPorUsuarioId(string usuarioId);

        /// <summary>Busca direta por Id (sem carregar a lista inteira). Retorna null se não encontrado.</summary>
        Task<Feedback?> ObterPorId(Guid id);

        Task<IEnumerable<FeedbackHistorico>> ObterHistorico(Guid feedbackId);

        /// <summary>Retorna todos os feedbacks, mais recentes primeiro.</summary>
        Task<IEnumerable<Feedback>> ObterTodos();

        /// <summary>Remove um feedback. Retorna false se não encontrado.</summary>
        Task<bool> Remover(Guid id);

        /// <summary>Passa o feedback de quem avaliou sem conta para o usuário que acabou de entrar. Retorna false se não houver.</summary>
        Task<bool> VincularAUsuario(string usuarioIdAtual, string novoUsuarioId, string nomeUsuario, string emailUsuario);

        /// <summary>Remove nome/e-mail dos feedbacks de um usuário que excluiu a conta, mantendo nota e mensagem.</summary>
        Task AnonimizarPorUsuarioId(string usuarioId);
    }
}
