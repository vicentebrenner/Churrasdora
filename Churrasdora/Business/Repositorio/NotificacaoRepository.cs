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
    public class NotificacaoRepository : INotificacaoRepository
    {
        public const int LimitePorUsuario = 50;
        public const int DiasDeRetencao = 30;
        private const int LimiteNovidadesNoPainel = 20;

        private readonly ApplicationDbContext _context;

        public NotificacaoRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<List<NotificacaoItem>> ListarDoUsuario(string usuarioId)
        {
            var agora = DateTime.UtcNow;
            var desde = agora.AddDays(-DiasDeRetencao);

            var pessoais = await _context.Notificacoes
                .AsNoTracking()
                .Where(n => n.UsuarioId == usuarioId && !n.Dispensada && n.DataCriacao >= desde)
                .ToListAsync();

            // DataCriacao de uma novidade é o momento da publicação: no futuro, ela está agendada e ninguém vê ainda.
            var globais = await _context.Notificacoes
                .AsNoTracking()
                .Where(n => n.UsuarioId == null && n.DataCriacao >= desde && n.DataCriacao <= agora)
                .OrderByDescending(n => n.DataCriacao)
                .Take(LimiteNovidadesNoPainel)
                .ToListAsync();

            var estados = await _context.NotificacoesUsuario
                .AsNoTracking()
                .Where(e => e.UsuarioId == usuarioId)
                .ToDictionaryAsync(e => e.NotificacaoId);

            var itens = pessoais.Select(n => new NotificacaoItem(n.Id, n.Tipo, n.Titulo, n.Texto, n.Destino, n.DataCriacao, n.LidaEm != null));

            itens = itens.Concat(globais
                .Where(n => !(estados.TryGetValue(n.Id, out var e) && e.Dispensada))
                .Select(n => new NotificacaoItem(n.Id, n.Tipo, n.Titulo, n.Texto, n.Destino, n.DataCriacao,
                    estados.TryGetValue(n.Id, out var e) && e.LidaEm != null)));

            return itens.OrderByDescending(i => i.Data).ToList();
        }

        public async Task LimparExcedentes(string usuarioId)
        {
            var limite = DateTime.UtcNow.AddDays(-DiasDeRetencao);
            await _context.Notificacoes
                .Where(n => n.UsuarioId == usuarioId && n.DataCriacao < limite)
                .ExecuteDeleteAsync();

            var excedentes = await _context.Notificacoes
                .Where(n => n.UsuarioId == usuarioId)
                .OrderByDescending(n => n.DataCriacao)
                .Skip(LimitePorUsuario)
                .Select(n => n.Id)
                .ToListAsync();

            if (excedentes.Count > 0)
            {
                await _context.Notificacoes.Where(n => excedentes.Contains(n.Id)).ExecuteDeleteAsync();
            }
        }

        public async Task Adicionar(Notificacao notificacao)
        {
            _context.Notificacoes.Add(notificacao);
            await _context.SaveChangesAsync();
        }

        public async Task<bool> AdicionarSeNaoExiste(Notificacao notificacao)
        {
            if (notificacao.Chave != null
                && await _context.Notificacoes.AnyAsync(n => n.UsuarioId == notificacao.UsuarioId && n.Chave == notificacao.Chave))
            {
                return false;
            }

            _context.Notificacoes.Add(notificacao);
            try
            {
                await _context.SaveChangesAsync();
                return true;
            }
            catch (DbUpdateException)
            {
                _context.Entry(notificacao).State = EntityState.Detached;
                return false;
            }
        }

        public Task<List<ChurrascoParaLembrete>> ChurrascosEntre(string usuarioId, string dataInicial, string dataFinal)
        {
            return _context.Resultados
                .AsNoTracking()
                .Where(r => r.UsuarioId == usuarioId
                    && r.DataEvento != null
                    && r.DataEvento.CompareTo(dataInicial) >= 0
                    && r.DataEvento.CompareTo(dataFinal) <= 0)
                .Select(r => new ChurrascoParaLembrete(r.Id, r.NomeEvento, r.DataEvento, r.HorarioEvento, r.Latitude, r.Longitude, r.DuracaoHoras))
                .ToListAsync();
        }

        public Task RemoverLembretesDoChurrasco(string usuarioId, Guid churrascoId)
        {
            var destino = $"churrasco:{churrascoId}";
            return _context.Notificacoes
                .Where(n => n.UsuarioId == usuarioId && n.Tipo == TipoNotificacao.Lembrete && n.Destino == destino)
                .ExecuteDeleteAsync();
        }

        public Task DesvincularChurrasco(string usuarioId, Guid churrascoId)
        {
            var destino = $"churrasco:{churrascoId}";
            var destinoConvidados = $"convidados:{churrascoId}";
            return _context.Notificacoes
                .Where(n => n.UsuarioId == usuarioId && (n.Destino == destino || n.Destino == destinoConvidados))
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.Destino, (string?)null));
        }

        public async Task<bool> MarcarLida(string usuarioId, Guid id)
        {
            var agora = DateTime.UtcNow;

            var pessoal = await _context.Notificacoes
                .FirstOrDefaultAsync(n => n.Id == id && n.UsuarioId == usuarioId && !n.Dispensada);
            if (pessoal != null)
            {
                pessoal.LidaEm ??= agora;
                await _context.SaveChangesAsync();
                return true;
            }

            if (!await _context.Notificacoes.AnyAsync(n => n.Id == id && n.UsuarioId == null && n.DataCriacao <= agora)) return false;

            var estado = await ObterOuCriarEstado(usuarioId, id);
            estado.LidaEm ??= agora;
            await _context.SaveChangesAsync();
            return true;
        }

        public async Task MarcarTodasLidas(string usuarioId)
        {
            var agora = (DateTime?)DateTime.UtcNow;
            await _context.Notificacoes
                .Where(n => n.UsuarioId == usuarioId && n.LidaEm == null)
                .ExecuteUpdateAsync(s => s.SetProperty(n => n.LidaEm, agora));

            foreach (var id in await IdsGlobaisRecentes())
            {
                var estado = await ObterOuCriarEstado(usuarioId, id);
                estado.LidaEm ??= agora;
            }
            await _context.SaveChangesAsync();
        }

        public async Task<bool> Dispensar(string usuarioId, Guid id)
        {
            var agora = DateTime.UtcNow;

            var pessoal = await _context.Notificacoes
                .FirstOrDefaultAsync(n => n.Id == id && n.UsuarioId == usuarioId);
            if (pessoal != null)
            {
                pessoal.Dispensada = true;
                pessoal.LidaEm ??= agora;
                await _context.SaveChangesAsync();
                return true;
            }

            if (!await _context.Notificacoes.AnyAsync(n => n.Id == id && n.UsuarioId == null && n.DataCriacao <= agora)) return false;

            var estado = await ObterOuCriarEstado(usuarioId, id);
            estado.Dispensada = true;
            estado.LidaEm ??= agora;
            await _context.SaveChangesAsync();
            return true;
        }

        public async Task DispensarTodas(string usuarioId)
        {
            var agora = (DateTime?)DateTime.UtcNow;
            await _context.Notificacoes
                .Where(n => n.UsuarioId == usuarioId && !n.Dispensada)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(n => n.Dispensada, true)
                    .SetProperty(n => n.LidaEm, n => n.LidaEm ?? agora));

            foreach (var id in await IdsGlobaisRecentes())
            {
                var estado = await ObterOuCriarEstado(usuarioId, id);
                estado.Dispensada = true;
                estado.LidaEm ??= agora;
            }
            await _context.SaveChangesAsync();
        }

        public Task<List<Notificacao>> ListarGlobais()
        {
            return _context.Notificacoes
                .AsNoTracking()
                .Where(n => n.UsuarioId == null)
                .OrderByDescending(n => n.DataCriacao)
                .ToListAsync();
        }

        public async Task<Dictionary<Guid, AlcanceNovidade>> ContarAlcance(IEnumerable<Guid> novidadeIds)
        {
            var ids = novidadeIds.ToList();
            var linhas = await _context.NotificacoesUsuario
                .AsNoTracking()
                .Where(e => ids.Contains(e.NotificacaoId))
                .GroupBy(e => e.NotificacaoId)
                .Select(g => new
                {
                    Id = g.Key,
                    Lidas = g.Count(e => e.LidaEm != null),
                    Removidas = g.Count(e => e.Dispensada)
                })
                .ToListAsync();

            return linhas.ToDictionary(l => l.Id, l => new AlcanceNovidade(l.Lidas, l.Removidas));
        }

        public Task<int> ContarUsuarios()
        {
            return _context.Users.CountAsync();
        }

        public Task<Notificacao?> ObterGlobal(Guid id)
        {
            return _context.Notificacoes.FirstOrDefaultAsync(n => n.Id == id && n.UsuarioId == null);
        }

        public Task Salvar()
        {
            return _context.SaveChangesAsync();
        }

        public async Task RemoverGlobal(Notificacao notificacao)
        {
            _context.Notificacoes.Remove(notificacao);
            await _context.SaveChangesAsync();
        }

        private Task<List<Guid>> IdsGlobaisRecentes()
        {
            var agora = DateTime.UtcNow;
            var desde = agora.AddDays(-DiasDeRetencao);
            return _context.Notificacoes
                .Where(n => n.UsuarioId == null && n.DataCriacao >= desde && n.DataCriacao <= agora)
                .Select(n => n.Id)
                .ToListAsync();
        }

        private async Task<NotificacaoUsuario> ObterOuCriarEstado(string usuarioId, Guid notificacaoId)
        {
            var estado = await _context.NotificacoesUsuario.FindAsync(usuarioId, notificacaoId);
            if (estado == null)
            {
                estado = new NotificacaoUsuario { UsuarioId = usuarioId, NotificacaoId = notificacaoId };
                _context.NotificacoesUsuario.Add(estado);
            }
            return estado;
        }
    }
}
