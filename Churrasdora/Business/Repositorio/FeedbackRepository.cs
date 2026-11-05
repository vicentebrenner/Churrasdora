using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Data;
using Churrasdora.Interfaces.Repositorio;
using Microsoft.EntityFrameworkCore;

namespace Churrasdora.Business.Repositorio
{
    public class FeedbackRepository : IFeedbackRepository
    {
        private readonly ApplicationDbContext _context;

        public FeedbackRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        /// <inheritdoc/>
        public async Task<Feedback?> ObterPorUsuarioId(string usuarioId)
        {
            if (string.IsNullOrEmpty(usuarioId)) return null;
            return await _context.Feedbacks
                .Include(f => f.Historico)
                .FirstOrDefaultAsync(f => f.UsuarioId == usuarioId);
        }

        /// <inheritdoc/>
        public async Task<Feedback?> ObterPorId(Guid id)
        {
            return await _context.Feedbacks.FindAsync(id);
        }

        /// <inheritdoc/>
        public async Task<IEnumerable<FeedbackHistorico>> ObterHistorico(Guid feedbackId)
        {
            return await _context.FeedbacksHistorico
                .Where(h => h.FeedbackId == feedbackId)
                .OrderBy(h => h.NumeroEdicao)
                .ThenBy(h => h.DataRegistro)
                .ToListAsync();
        }

        /// <inheritdoc/>
        public async Task AdicionarOuAtualizar(string usuarioId, string nomeUsuario, string emailUsuario, int estrelas, string? mensagem)
        {
            var existente = await _context.Feedbacks
                .Include(f => f.Historico)
                .FirstOrDefaultAsync(f => f.UsuarioId == usuarioId);

            if (existente == null)
            {
                await _context.Feedbacks.AddAsync(new Feedback
                {
                    UsuarioId = usuarioId,
                    NomeUsuario = nomeUsuario,
                    EmailUsuario = emailUsuario,
                    Estrelas = estrelas,
                    Mensagem = mensagem,
                    FoiEditado = false,
                    DataCriacao = DateTime.UtcNow
                });
            }
            else
            {
                int proximoNumeroEdicao = existente.Historico.Count;

                // Precisa ser FeedbacksHistorico.Add, não Historico.Add -- Guid pré-preenchido +
                // coleção de navegação faz o EF gerar UPDATE em vez de INSERT.
                _context.FeedbacksHistorico.Add(new FeedbackHistorico
                {
                    FeedbackId = existente.Id,
                    Estrelas = existente.Estrelas,
                    Mensagem = existente.Mensagem,
                    NumeroEdicao = proximoNumeroEdicao,
                    DataRegistro = existente.DataAtualizacao ?? existente.DataCriacao
                });

                existente.NomeUsuario = nomeUsuario;
                existente.EmailUsuario = emailUsuario;
                existente.Estrelas = estrelas;
                existente.Mensagem = mensagem;
                existente.FoiEditado = true;
                existente.DataAtualizacao = DateTime.UtcNow;
            }

            await _context.SaveChangesAsync();
        }

        /// <inheritdoc/>
        public async Task<IEnumerable<Feedback>> ObterTodos()
        {
            return await _context.Feedbacks
                .OrderByDescending(f => f.DataCriacao)
                .ToListAsync();
        }

        /// <inheritdoc/>
        public async Task<bool> Remover(Guid id)
        {
            var existente = await _context.Feedbacks.FindAsync(id);
            if (existente == null) return false;

            _context.Feedbacks.Remove(existente);
            await _context.SaveChangesAsync();
            return true;
        }

        /// <inheritdoc/>
        public async Task<bool> VincularAUsuario(string usuarioIdAtual, string novoUsuarioId, string nomeUsuario, string emailUsuario)
        {
            var feedback = await _context.Feedbacks.FirstOrDefaultAsync(f => f.UsuarioId == usuarioIdAtual);
            if (feedback == null) return false;

            feedback.UsuarioId = novoUsuarioId;
            feedback.NomeUsuario = nomeUsuario;
            feedback.EmailUsuario = emailUsuario;
            await _context.SaveChangesAsync();
            return true;
        }

        /// <inheritdoc/>
        public async Task AnonimizarPorUsuarioId(string usuarioId)
        {
            var feedbacks = await _context.Feedbacks
                .Where(f => f.UsuarioId == usuarioId)
                .ToListAsync();

            if (feedbacks.Count == 0) return;

            foreach (var feedback in feedbacks)
            {
                feedback.UsuarioId = string.Empty;
                feedback.NomeUsuario = "Usuário excluído";
                feedback.EmailUsuario = string.Empty;
            }

            await _context.SaveChangesAsync();
        }
    }
}
