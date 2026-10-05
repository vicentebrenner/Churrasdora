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
    public class ComboRepository : IComboRepository
    {
        private readonly ApplicationDbContext _context;

        public ComboRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        public Task<List<ComboPredefinido>> ListarGerais(bool incluirOcultosPeloAdmin = false)
        {
            return _context.CombosPredefinidos
                .AsNoTracking()
                .Where(c => c.UsuarioId == null && (incluirOcultosPeloAdmin || !c.Oculto))
                .OrderBy(c => c.Ordem).ThenBy(c => c.DataCriacao)
                .ToListAsync();
        }

        public Task<List<ComboPredefinido>> ListarDoUsuario(string usuarioId)
        {
            return _context.CombosPredefinidos
                .AsNoTracking()
                .Where(c => c.UsuarioId == usuarioId)
                .OrderBy(c => c.DataCriacao)
                .ToListAsync();
        }

        public Task<int> ContarDoUsuario(string usuarioId)
        {
            return _context.CombosPredefinidos.CountAsync(c => c.UsuarioId == usuarioId);
        }

        public Task<ComboPredefinido?> ObterGeral(Guid id)
        {
            return _context.CombosPredefinidos.FirstOrDefaultAsync(c => c.Id == id && c.UsuarioId == null);
        }

        public Task<ComboPredefinido?> ObterDoUsuario(Guid id, string usuarioId)
        {
            return _context.CombosPredefinidos.FirstOrDefaultAsync(c => c.Id == id && c.UsuarioId == usuarioId);
        }

        public async Task<int> ProximaOrdemGeral()
        {
            var maior = await _context.CombosPredefinidos
                .Where(c => c.UsuarioId == null)
                .Select(c => (int?)c.Ordem)
                .MaxAsync();
            return (maior ?? 0) + 1;
        }

        public async Task<HashSet<Guid>> IdsGeraisOcultosPor(string usuarioId)
        {
            var ids = await _context.CombosOcultosUsuario
                .AsNoTracking()
                .Where(o => o.UsuarioId == usuarioId)
                .Select(o => o.ComboId)
                .ToListAsync();
            return ids.ToHashSet();
        }

        public async Task DefinirOcultoGeral(string usuarioId, Guid comboId, bool oculto)
        {
            var existente = await _context.CombosOcultosUsuario.FindAsync(usuarioId, comboId);
            if (oculto && existente == null)
            {
                _context.CombosOcultosUsuario.Add(new ComboOcultoUsuario { UsuarioId = usuarioId, ComboId = comboId });
            }
            else if (!oculto && existente != null)
            {
                _context.CombosOcultosUsuario.Remove(existente);
            }
            await _context.SaveChangesAsync();
        }

        public async Task ReposicionarGeral(Guid id, int posicao)
        {
            var gerais = await _context.CombosPredefinidos
                .Where(c => c.UsuarioId == null)
                .OrderBy(c => c.Ordem).ThenBy(c => c.DataCriacao)
                .ToListAsync();

            var alvo = gerais.FirstOrDefault(c => c.Id == id);
            if (alvo == null) return;

            gerais.Remove(alvo);
            gerais.Insert(Math.Clamp(posicao - 1, 0, gerais.Count), alvo);
            for (var i = 0; i < gerais.Count; i++)
            {
                gerais[i].Ordem = i + 1;
            }
            await _context.SaveChangesAsync();
        }

        public async Task Adicionar(ComboPredefinido combo)
        {
            _context.CombosPredefinidos.Add(combo);
            await _context.SaveChangesAsync();
        }

        public Task Salvar()
        {
            return _context.SaveChangesAsync();
        }

        public async Task Remover(ComboPredefinido combo)
        {
            _context.CombosPredefinidos.Remove(combo);
            await _context.SaveChangesAsync();
        }
    }
}
