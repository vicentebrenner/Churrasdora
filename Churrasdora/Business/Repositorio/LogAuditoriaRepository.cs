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
    /// Repositório EF Core para os logs de auditoria do painel admin.
    /// </summary>
    public class LogAuditoriaRepository : ILogAuditoriaRepository
    {
        private readonly ApplicationDbContext _context;

        public LogAuditoriaRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        /// <inheritdoc/>
        public async Task Adicionar(LogAuditoria log)
        {
            await _context.LogsAuditoria.AddAsync(log);
            await _context.SaveChangesAsync();
        }

        /// <inheritdoc/>
        public async Task<IEnumerable<LogAuditoria>> ObterTodos()
        {
            return await _context.LogsAuditoria
                .OrderByDescending(l => l.DataHora)
                .ToListAsync();
        }

        /// <inheritdoc/>
        public async Task<bool> Remover(Guid id)
        {
            var existente = await _context.LogsAuditoria.FindAsync(id);
            if (existente == null) return false;

            _context.LogsAuditoria.Remove(existente);
            await _context.SaveChangesAsync();
            return true;
        }
    }
}
