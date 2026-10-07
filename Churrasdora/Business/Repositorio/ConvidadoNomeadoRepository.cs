using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Data;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Repositorio
{
    public class ConvidadoNomeadoRepository : IConvidadoNomeadoRepository
    {
        private readonly ApplicationDbContext _context;

        public ConvidadoNomeadoRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<HashSet<string>?> ObterChavesDosItensAsync(Guid resultadoId, string userId)
        {
            var existe = await _context.Resultados.AnyAsync(r => r.Id == resultadoId && r.UsuarioId == userId);
            if (!existe) return null;

            var itens = await _context.ItensCompra
                .AsNoTracking()
                .Where(i => i.ResultadoId == resultadoId)
                .Select(i => new { i.Categoria, i.Nome })
                .ToListAsync();

            return itens.Select(i => $"{(int)i.Categoria}|{i.Nome}").ToHashSet();
        }

        public Task<List<ConvidadoNomeado>> ListarAsync(Guid resultadoId) =>
            _context.ConvidadosNomeados
                .Where(c => c.ResultadoId == resultadoId)
                .OrderBy(c => c.DataCriacao).ThenBy(c => c.Nome)
                .ToListAsync();

        public Task<List<ConvidadoNomeado>> ListarSemRastreioAsync(Guid resultadoId) =>
            _context.ConvidadosNomeados
                .AsNoTracking()
                .Where(c => c.ResultadoId == resultadoId)
                .ToListAsync();

        public Task<int> ContarAsync(Guid resultadoId) =>
            _context.ConvidadosNomeados.CountAsync(c => c.ResultadoId == resultadoId);

        public Task<ConvidadoNomeado?> ObterAsync(Guid id, Guid resultadoId) =>
            _context.ConvidadosNomeados.FirstOrDefaultAsync(c => c.Id == id && c.ResultadoId == resultadoId);

        public async Task AdicionarAsync(IEnumerable<ConvidadoNomeado> convidados)
        {
            _context.ConvidadosNomeados.AddRange(convidados);
            await _context.SaveChangesAsync();
        }

        public Task SalvarAsync() => _context.SaveChangesAsync();

        public async Task RemoverAsync(ConvidadoNomeado convidado)
        {
            _context.ConvidadosNomeados.Remove(convidado);
            await _context.SaveChangesAsync();
        }

        public Task<int> RemoverTodosAsync(Guid resultadoId) =>
            _context.ConvidadosNomeados.Where(c => c.ResultadoId == resultadoId).ExecuteDeleteAsync();
    }
}
