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
    /// Repositório EF Core para a auditoria de contas autoexcluídas.
    /// </summary>
    public class ContaExcluidaRepository : IContaExcluidaRepository
    {
        private readonly ApplicationDbContext _context;

        public ContaExcluidaRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        /// <inheritdoc/>
        public async Task Registrar(string nome, string email)
        {
            await _context.ContasExcluidas.AddAsync(new ContaExcluida { Nome = nome, Email = email });
            await _context.SaveChangesAsync();
        }

        /// <inheritdoc/>
        public async Task<IEnumerable<ContaExcluida>> ObterTodas()
        {
            return await _context.ContasExcluidas
                .OrderByDescending(c => c.DataExclusao)
                .ToListAsync();
        }
    }
}
