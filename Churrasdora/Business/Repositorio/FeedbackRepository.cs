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
    /// <summary>
    /// Repositório EF Core para o feedback dos usuários.
    /// </summary>
    public class FeedbackRepository : IFeedbackRepository
    {
        private readonly ApplicationDbContext _context;

        public FeedbackRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        /// <inheritdoc/>
        public async Task Adicionar(string usuarioId, string nomeUsuario, string emailUsuario, int estrelas, string? mensagem)
        {
            await _context.Feedbacks.AddAsync(new Feedback
            {
                UsuarioId = usuarioId,
                NomeUsuario = nomeUsuario,
                EmailUsuario = emailUsuario,
                Estrelas = estrelas,
                Mensagem = mensagem
            });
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

        /// <inheritdoc/>
        public async Task<bool> JaEnviouHoje(string usuarioId)
        {
            if (string.IsNullOrEmpty(usuarioId)) return false;

            var inicioHojeUtc = DateTime.UtcNow.Date;
            var fimHojeUtc = inicioHojeUtc.AddDays(1);

            return await _context.Feedbacks.AnyAsync(f =>
                f.UsuarioId == usuarioId &&
                f.DataCriacao >= inicioHojeUtc &&
                f.DataCriacao < fimHojeUtc);
        }
    }
}
