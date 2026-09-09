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
    /// Repositório EF Core para dicas de churrasco.
    /// </summary>
    public class DicaRepository : IDicaRepository
    {
        private readonly ApplicationDbContext _context;

        public DicaRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        /// <inheritdoc/>
        public async Task<IEnumerable<DicaChurrasco>> ObterTodas()
        {
            return await _context.DicasChurrasco
                .OrderBy(d => d.DataCriacao)
                .ToListAsync();
        }

        /// <inheritdoc/>
        public async Task<DicaChurrasco> Adicionar(string texto)
        {
            var dica = new DicaChurrasco { Texto = texto };
            await _context.DicasChurrasco.AddAsync(dica);
            await _context.SaveChangesAsync();
            return dica;
        }

        /// <inheritdoc/>
        public async Task<DicaChurrasco?> Editar(Guid id, string texto)
        {
            var existente = await _context.DicasChurrasco.FindAsync(id);
            if (existente == null) return null;

            existente.Texto = texto;
            await _context.SaveChangesAsync();
            return existente;
        }

        /// <inheritdoc/>
        public async Task<bool> Remover(Guid id)
        {
            var existente = await _context.DicasChurrasco.FindAsync(id);
            if (existente == null) return false;

            _context.DicasChurrasco.Remove(existente);
            await _context.SaveChangesAsync();
            return true;
        }
    }
}
