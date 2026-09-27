using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;
using Churrasdora.Data;

namespace Churrasdora.Business.Repositorio
{
    public class ResultadoRepository : IResultadoRepository
    {
        private readonly ApplicationDbContext _context;

        public ResultadoRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task AdicionarResultadoAsync(Resultado resultado)
        {
            _context.Resultados.Add(resultado);
            await _context.SaveChangesAsync();
        }

        public async Task<Resultado?> ObterResultadoComDetalhesAsync(Guid id, string userId)
        {
            return await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras)
                .FirstOrDefaultAsync(r => r.Id == id && r.UsuarioId == userId);
        }

        public async Task<IEnumerable<Resultado>> ObterResultadosPorUsuarioIdAsync(string userId)
        {
            return await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras)
                .Where(r => r.UsuarioId == userId)
                .OrderByDescending(r => r.DataCriacao)
                .ToListAsync();
        }

        public async Task RemoverResultadoAsync(Resultado resultado)
        {
            _context.Resultados.Remove(resultado);
            await _context.SaveChangesAsync();
        }

        public async Task<(List<Resultado> Itens, int TotalCount)> ObterResultadosPaginadosAsync(int pagina, int tamanhoPagina, string? usuarioId, string? status)
        {
            var query = _context.Resultados.AsQueryable();

            if (!string.IsNullOrEmpty(usuarioId))
                query = query.Where(r => r.UsuarioId == usuarioId);

            if (status == "futuro" || status == "passado")
            {
                var hoje = DateTime.UtcNow.ToString("yyyy-MM-dd");
                query = status == "futuro"
                    ? query.Where(r => r.DataEvento != null && r.DataEvento.CompareTo(hoje) >= 0)
                    : query.Where(r => r.DataEvento != null && r.DataEvento.CompareTo(hoje) < 0);
            }

            var totalCount = await query.CountAsync();

            // Configuracao não é incluído de propósito -- nenhum consumidor lê essa navegação aqui.
            var itens = await query
                .Include(r => r.Convidados)
                .Include(r => r.ListaDeCompras)
                .Include(r => r.Usuario)
                .OrderByDescending(r => r.DataCriacao)
                .Skip((pagina - 1) * tamanhoPagina)
                .Take(tamanhoPagina)
                .ToListAsync();

            return (itens, totalCount);
        }

        // Só para o Dashboard -- não precisa de Usuario nem Configuracao.
        public async Task<IEnumerable<Resultado>> ObterResultadosParaDashboardAsync()
        {
            return await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.ListaDeCompras)
                .OrderByDescending(r => r.DataCriacao)
                .ToListAsync();
        }

        public async Task<int> ContarChurrascosPorUsuarioIdAsync(string userId)
        {
            return await _context.Resultados.CountAsync(r => r.UsuarioId == userId);
        }

        public async Task<Dictionary<string, int>> ContarChurrascosPorUsuarioIdsAsync(IEnumerable<string> userIds)
        {
            var ids = userIds.ToList();

            return await _context.Resultados
                .Where(r => ids.Contains(r.UsuarioId))
                .GroupBy(r => r.UsuarioId)
                .Select(g => new { g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.Key!, x => x.Count);
        }

        public async Task RemoverResultadosPorUsuarioIdAsync(string userId)
        {
            var resultados = await _context.Resultados
                .Where(r => r.UsuarioId == userId)
                .ToListAsync();
                
            if (resultados.Any())
            {
                _context.Resultados.RemoveRange(resultados);
                await _context.SaveChangesAsync();
            }
        }

        public async Task<Resultado?> ObterResultadoPorIdAsync(Guid id)
        {
            return await _context.Resultados.FirstOrDefaultAsync(r => r.Id == id);
        }

        public async Task<bool> CheckDatabaseConnectionAsync()
        {
            return await _context.Database.CanConnectAsync();
        }

        public async Task<bool> AtualizarItemCompradoAsync(Guid itemId, string userId, bool comprado)
        {
            var linhasAfetadas = await _context.ItensCompra
                .Where(i => i.Id == itemId && i.Resultado.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(i => i.Comprado, comprado));

            return linhasAfetadas > 0;
        }

        // Resultado.ValorTotal é calculado a partir de ListaDeCompras -- não precisa atualizar
        // nenhum total guardado à parte.
        public async Task<bool> RemoverItemCompraAsync(Guid itemId, string userId)
        {
            var linhasAfetadas = await _context.ItensCompra
                .Where(i => i.Id == itemId && i.Resultado.UsuarioId == userId)
                .ExecuteDeleteAsync();

            return linhasAfetadas > 0;
        }

        // Só sobrescreve ValorAproximado/AjustadoPeloUsuario -- ValorTotal recalcula sozinho a
        // partir de ListaDeCompras.
        public async Task<bool> AjustarPrecoItemAsync(Guid itemId, string userId, double novoValor)
        {
            var linhasAfetadas = await _context.ItensCompra
                .Where(i => i.Id == itemId && i.Resultado.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.ValorAproximado, novoValor)
                    .SetProperty(i => i.AjustadoPeloUsuario, true));

            return linhasAfetadas > 0;
        }
    }
}
