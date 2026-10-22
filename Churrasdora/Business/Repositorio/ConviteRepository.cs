using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Data;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Repositorio
{
    public class ConviteRepository : IConviteRepository
    {
        private readonly ApplicationDbContext _context;

        public ConviteRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<(bool Existe, string? Token)> ObterLinkAsync(Guid resultadoId, string userId)
        {
            var resultado = await _context.Resultados
                .AsNoTracking()
                .Where(r => r.Id == resultadoId && r.UsuarioId == userId)
                .Select(r => new { r.LinkConvidadoToken })
                .FirstOrDefaultAsync();
            return resultado == null ? (false, null) : (true, resultado.LinkConvidadoToken);
        }

        public async Task<bool> DefinirLinkAsync(Guid resultadoId, string userId, string? token)
        {
            var linhas = await _context.Resultados
                .Where(r => r.Id == resultadoId && r.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.LinkConvidadoToken, token));
            return linhas > 0;
        }

        public async Task<(bool Existe, string? Token, OpcoesConvite Opcoes, string? Prazo, string? DataEvento)> ObterConviteAsync(Guid resultadoId, string userId)
        {
            var resultado = await _context.Resultados
                .AsNoTracking()
                .Where(r => r.Id == resultadoId && r.UsuarioId == userId)
                .Select(r => new { r.LinkConvidadoToken, r.ConviteOpcoes, r.PrazoConvite, r.DataEvento })
                .FirstOrDefaultAsync();
            return resultado == null ? (false, null, OpcoesConvite.Padrao, null, null) : (true, resultado.LinkConvidadoToken, resultado.ConviteOpcoes, resultado.PrazoConvite, resultado.DataEvento);
        }

        public async Task<bool> DefinirPrazoAsync(Guid resultadoId, string userId, string? prazo)
        {
            return await _context.Resultados
                .Where(r => r.Id == resultadoId && r.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.PrazoConvite, prazo)) > 0;
        }

        public async Task<(bool Existe, OpcoesConvite Opcoes)> ObterOpcoesAsync(Guid resultadoId, string userId)
        {
            var resultado = await _context.Resultados
                .AsNoTracking()
                .Where(r => r.Id == resultadoId && r.UsuarioId == userId)
                .Select(r => new { r.ConviteOpcoes })
                .FirstOrDefaultAsync();
            return resultado == null ? (false, OpcoesConvite.Padrao) : (true, resultado.ConviteOpcoes);
        }

        public async Task<bool> DefinirOpcoesAsync(Guid resultadoId, string userId, OpcoesConvite opcoes)
        {
            var linhas = await _context.Resultados
                .Where(r => r.Id == resultadoId && r.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.ConviteOpcoes, opcoes));
            return linhas > 0;
        }

        public Task<EventoPublico?> ObterEventoPorTokenAsync(string token) =>
            _context.Resultados
                .AsNoTracking()
                .Where(r => r.LinkConvidadoToken == token)
                .Select(r => new EventoPublico
                {
                    ResultadoId = r.Id,
                    UsuarioId = r.UsuarioId,
                    NomeEvento = r.NomeEvento,
                    DataEvento = r.DataEvento,
                    PrazoConvite = r.PrazoConvite,
                    HorarioEvento = r.HorarioEvento,
                    DuracaoHoras = r.DuracaoHoras,
                    LocalEvento = r.LocalEvento,
                    Latitude = r.Latitude,
                    Longitude = r.Longitude,
                    DividirConta = r.DividirConta,
                    Opcoes = r.ConviteOpcoes
                })
                .FirstOrDefaultAsync();

        public Task<List<ConvidadoPendente>> ListarPendentesAsync(Guid resultadoId) =>
            _context.ConvidadosPendentes
                .AsNoTracking()
                .Where(p => p.ResultadoId == resultadoId && p.Status == StatusConvidadoPendente.Pendente)
                .OrderBy(p => p.DataCriacao)
                .ToListAsync();

        public Task<List<ConvidadoPendente>> ListarTodosSemRastreioAsync(Guid resultadoId) =>
            _context.ConvidadosPendentes
                .AsNoTracking()
                .Where(p => p.ResultadoId == resultadoId)
                .ToListAsync();

        public async Task<bool> TentarTratarAsync(ConvidadoPendente pendente, StatusConvidadoPendente status)
        {
            var alteradas = await _context.ConvidadosPendentes
                .Where(p => p.Id == pendente.Id && p.ResultadoId == pendente.ResultadoId
                    && p.Status == StatusConvidadoPendente.Pendente)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, status));
            if (alteradas != 1) return false;
            await _context.Entry(pendente).ReloadAsync();
            return true;
        }

        public async Task<bool> TentarConferirPagamentoAsync(ConvidadoPendente resposta, bool recebido)
        {
            var status = recebido ? StatusPagamentoConvidado.Confirmado : StatusPagamentoConvidado.Negado;
            var alteradas = await _context.ConvidadosPendentes
                .Where(p => p.Id == resposta.Id && p.ResultadoId == resposta.ResultadoId
                    && p.Status != StatusConvidadoPendente.Recusado
                    && p.PagamentoStatus == StatusPagamentoConvidado.Informado)
                .ExecuteUpdateAsync(s => s.SetProperty(p => p.PagamentoStatus, status));
            if (alteradas != 1) return false;
            await _context.Entry(resposta).ReloadAsync();
            return true;
        }

        public Task<ConvidadoPendente?> ObterAsync(Guid id, Guid resultadoId) =>
            _context.ConvidadosPendentes.FirstOrDefaultAsync(p => p.Id == id && p.ResultadoId == resultadoId);

        public Task<ConvidadoPendente?> ObterPendentePorNomeAsync(Guid resultadoId, string nome)
        {
            var minusculo = nome.ToLower();
            return _context.ConvidadosPendentes.FirstOrDefaultAsync(p =>
                p.ResultadoId == resultadoId
                && p.Status == StatusConvidadoPendente.Pendente
                && p.Nome.ToLower() == minusculo);
        }

        public async Task<bool> AdicionarSeHouverEspacoAsync(ConvidadoPendente nova, int limiteTotal, int limitePendentes)
        {
            await using var transacao = await _context.Database.BeginTransactionAsync();
            try
            {
                var chave = nova.ResultadoId.ToString();
                await _context.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({chave}, 0))");
                if (await ContarAsync(nova.ResultadoId) >= limiteTotal
                    || await ContarPendentesAsync(nova.ResultadoId) >= limitePendentes)
                {
                    await transacao.RollbackAsync();
                    return false;
                }
                _context.ConvidadosPendentes.Add(nova);
                await _context.SaveChangesAsync();
                await transacao.CommitAsync();
                return true;
            }
            catch
            {
                _context.ChangeTracker.Clear();
                throw;
            }
        }

        public Task<int> ContarAsync(Guid resultadoId) =>
            _context.ConvidadosPendentes.CountAsync(p => p.ResultadoId == resultadoId);

        public Task<int> ContarPendentesAsync(Guid resultadoId) =>
            _context.ConvidadosPendentes.CountAsync(p => p.ResultadoId == resultadoId && p.Status == StatusConvidadoPendente.Pendente);

        public Task<List<ItemDoChurrasco>> ListarItensAsync(Guid resultadoId) =>
            _context.ItensCompra
                .AsNoTracking()
                .Where(i => i.ResultadoId == resultadoId && !i.Avulso)
                .Select(i => new ItemDoChurrasco { Categoria = (int)i.Categoria, Nome = i.Nome })
                .ToListAsync();

        public async Task<ContaPublica?> ObterContaPublicaAsync(Guid resultadoId)
        {
            var r = await _context.Resultados
                .AsNoTracking()
                .Where(x => x.Id == resultadoId)
                .Select(x => new
                {
                    x.DividirConta,
                    x.CobrarCriancas,
                    x.PixPublico,
                    x.ChavePix,
                    Recebedor = x.Usuario!.Nome,
                    x.Convidados.Homens,
                    x.Convidados.Mulheres,
                    x.Convidados.Criancas,
                    x.Convidados.NaoBebemAlcool,
                    x.Convidados.NaoComemCarne
                })
                .FirstOrDefaultAsync();
            if (r == null) return null;

            var itens = await _context.ItensCompra
                .AsNoTracking()
                .Where(i => i.ResultadoId == resultadoId)
                .Select(i => new ItemConta { Categoria = (int)i.Categoria, Nome = i.Nome, ValorAproximado = i.ValorAproximado, BebidaAlcoolica = i.BebidaAlcoolica })
                .ToListAsync();
            var nomeados = await _context.ConvidadosNomeados
                .AsNoTracking()
                .Where(c => c.ResultadoId == resultadoId)
                .ToListAsync();

            return new ContaPublica
            {
                DividirConta = r.DividirConta,
                CobrarCriancas = r.CobrarCriancas,
                PixPublico = r.PixPublico,
                Chave = r.ChavePix,
                Recebedor = r.Recebedor ?? string.Empty,
                Homens = r.Homens,
                Mulheres = r.Mulheres,
                Criancas = r.Criancas,
                NaoBebemAlcool = r.NaoBebemAlcool,
                NaoComemCarne = r.NaoComemCarne,
                Itens = itens,
                Nomeados = nomeados
            };
        }

        public Task<List<ConvidadoPendente>> ListarPagamentosParaConferirAsync(Guid resultadoId) =>
            _context.ConvidadosPendentes
                .AsNoTracking()
                .Where(p => p.ResultadoId == resultadoId
                    && p.Status != StatusConvidadoPendente.Recusado
                    && p.PagamentoStatus == StatusPagamentoConvidado.Informado)
                .OrderBy(p => p.DataCriacao)
                .ToListAsync();

        public async Task<HashSet<string>> ListarChavesLevadasAsync(Guid resultadoId, Guid? excetoPendente, Guid? excetoNomeado)
        {
            var nomeados = await _context.ConvidadosNomeados
                .AsNoTracking()
                .Where(c => c.ResultadoId == resultadoId && c.Id != excetoNomeado)
                .Select(c => c.Leva)
                .ToListAsync();
            var pendentes = await _context.ConvidadosPendentes
                .AsNoTracking()
                .Where(p => p.ResultadoId == resultadoId && p.Status == StatusConvidadoPendente.Pendente && p.Id != excetoPendente)
                .Select(p => p.Leva)
                .ToListAsync();
            return nomeados.Concat(pendentes).SelectMany(leva => leva).ToHashSet();
        }

        public async Task AdicionarAsync(IEnumerable<ConvidadoPendente> pendentes)
        {
            _context.ConvidadosPendentes.AddRange(pendentes);
            await _context.SaveChangesAsync();
        }

        public Task<int> RemoverRecusadasAsync(Guid resultadoId) =>
            _context.ConvidadosPendentes
                .Where(p => p.ResultadoId == resultadoId && p.Status == StatusConvidadoPendente.Recusado)
                .ExecuteDeleteAsync();

        public Task SalvarAsync() => _context.SaveChangesAsync();
    }
}
