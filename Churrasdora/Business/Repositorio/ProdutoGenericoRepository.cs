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
    public class ProdutoGenericoRepository : IProdutoGenericoRepository
    {
        private readonly ApplicationDbContext _context;

        public ProdutoGenericoRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        public Task<List<ProdutoGenerico>> ListarTodos()
        {
            return _context.ProdutosGenericos
                .AsNoTracking()
                .OrderBy(p => p.Ordem).ThenBy(p => p.Nome)
                .ToListAsync();
        }

        public Task<List<ProdutoGenerico>> ListarAtivos()
        {
            return _context.ProdutosGenericos
                .AsNoTracking()
                .Where(p => p.Ativo)
                .OrderBy(p => p.Ordem).ThenBy(p => p.Nome)
                .ToListAsync();
        }

        public Task<List<ProdutoGenerico>> ObterAtivosPorIds(IReadOnlyCollection<Guid> ids)
        {
            var lista = ids.ToList();
            return _context.ProdutosGenericos
                .AsNoTracking()
                .Where(p => p.Ativo && lista.Contains(p.Id))
                .ToListAsync();
        }

        public Task<ProdutoGenerico?> Obter(Guid id)
        {
            return _context.ProdutosGenericos.FirstOrDefaultAsync(p => p.Id == id);
        }

        public async Task<int> ProximaOrdem()
        {
            var maior = await _context.ProdutosGenericos.Select(p => (int?)p.Ordem).MaxAsync();
            return (maior ?? 0) + 1;
        }

        public async Task Adicionar(ProdutoGenerico produto)
        {
            _context.ProdutosGenericos.Add(produto);
            await _context.SaveChangesAsync();
        }

        public Task Salvar()
        {
            return _context.SaveChangesAsync();
        }

        public async Task Remover(ProdutoGenerico produto)
        {
            _context.ProdutosGenericos.Remove(produto);
            await _context.SaveChangesAsync();
        }
    }
}
