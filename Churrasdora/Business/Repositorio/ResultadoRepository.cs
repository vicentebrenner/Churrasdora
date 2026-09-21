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

        public async Task<IEnumerable<Resultado>> ObterTodosOsResultadosComDetalhesAsync()
        {
            // Configuracao NÃO é incluído de propósito -- nenhum consumidor atual
            // (AdminController.GetDashboard/ListarTodosChurrascos) lê essa navegação; confirmado
            // lendo Models/Resultado.cs (TotalCarneKg/ValorTotal só dependem de ListaDeCompras) e
            // as duas projeções em AdminController.
            return await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.ListaDeCompras)
                .Include(r => r.Usuario)
                .OrderByDescending(r => r.DataCriacao)
                .ToListAsync();
        }

        // Só para AdminController.GetDashboard: soma agregados a partir de Convidados e
        // ListaDeCompras -- não precisa de Usuario (nome/e-mail do dono, usado só na tabela de
        // ListarTodosChurrascos) nem de Configuracao.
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

        // Remoção definitiva de um item da lista de compras (checklist, card #25) -- usada quando
        // a pessoa desiste de comprar algo (viu muito caro no mercado, por exemplo). Resultado.ValorTotal
        // é uma propriedade calculada a partir de ListaDeCompras, então recalcula sozinho sem
        // precisar atualizar nenhum total guardado à parte.
        public async Task<bool> RemoverItemCompraAsync(Guid itemId, string userId)
        {
            var linhasAfetadas = await _context.ItensCompra
                .Where(i => i.Id == itemId && i.Resultado.UsuarioId == userId)
                .ExecuteDeleteAsync();

            return linhasAfetadas > 0;
        }

        // Ajuste de preço por churrasco (card #22) -- só sobrescreve ValorAproximado e marca
        // AjustadoPeloUsuario nesse item específico. Resultado.ValorTotal é calculado a partir de
        // ListaDeCompras (mesmo comentário de RemoverItemCompraAsync acima), então não precisa
        // atualizar nenhum total guardado à parte aqui.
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
