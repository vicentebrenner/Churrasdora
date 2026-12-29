using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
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
            foreach (var item in resultado.ListaDeCompras)
            {
                item.QuantidadeOriginal ??= item.Quantidade;
                item.ValorOriginal ??= item.ValorAproximado;
            }

            _context.Resultados.Add(resultado);
            await _context.SaveChangesAsync();
        }

        public async Task<T> ExecutarEmTransacaoAsync<T>(Func<Task<T>> operacao)
        {
            await using var transacao = await _context.Database.BeginTransactionAsync();
            try
            {
                var resultado = await operacao();
                await transacao.CommitAsync();
                return resultado;
            }
            catch
            {
                try
                {
                    await transacao.RollbackAsync();
                }
                finally
                {
                    _context.ChangeTracker.Clear();
                }
                throw;
            }
        }

        public Task<bool> AdicionarResultadoComLimiteAsync(Resultado resultado) => ExecutarEmTransacaoAsync(async () =>
        {
            await _context.Database.ExecuteSqlInterpolatedAsync($"SELECT pg_advisory_xact_lock(hashtextextended({resultado.UsuarioId!}, 139))");
            if (await ContarChurrascosPorUsuarioIdAsync(resultado.UsuarioId!) >= ProtecaoContaRegras.LimiteChurrascos) return false;
            await AdicionarResultadoAsync(resultado);
            return true;
        });

        public async Task<Resultado?> ObterResultadoComDetalhesAsync(Guid id, string userId)
        {
            var resultado = await _context.Resultados
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras)
                .FirstOrDefaultAsync(r => r.Id == id && r.UsuarioId == userId);
            // Em memória: itens que o contexto já rastreia (ajuste de peso) entram antes dos outros, sem seguir o SQL.
            if (resultado != null) resultado.ListaDeCompras = resultado.ListaDeCompras.OrderBy(i => i.DataCriacao).ThenBy(i => i.Nome).ToList();
            return resultado;
        }

        public async Task<IEnumerable<Resultado>> ObterResultadosPorUsuarioIdAsync(string userId)
        {
            return await _context.Resultados
                .AsNoTracking()
                .Include(r => r.Convidados)
                .Include(r => r.Configuracao)
                .Include(r => r.ListaDeCompras.OrderBy(i => i.DataCriacao).ThenBy(i => i.Nome))
                .Where(r => r.UsuarioId == userId)
                .OrderByDescending(r => r.DataCriacao)
                .ToListAsync();
        }

        public async Task RemoverResultadoAsync(Resultado resultado)
        {
            await _context.Entry(resultado).Reference(r => r.Configuracao).LoadAsync();
            await _context.Entry(resultado).Reference(r => r.Convidados).LoadAsync();
            _context.Resultados.Remove(resultado);
            _context.Configuracoes.Remove(resultado.Configuracao);
            _context.Convidados.Remove(resultado.Convidados);
            await _context.SaveChangesAsync();
        }

        public async Task<bool> AtualizarDivisaoAsync(Guid id, string userId, bool? dividirConta, bool cobrarCriancas, int? pagantesManual)
        {
            var manter = pagantesManual == null;
            int? pagantes = pagantesManual > 0 ? pagantesManual : null;
            var linhas = await _context.Resultados
                .Where(r => r.Id == id && r.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(r => r.DividirConta, dividirConta)
                    .SetProperty(r => r.CobrarCriancas, cobrarCriancas)
                    .SetProperty(r => r.PagantesManual, r => manter ? r.PagantesManual : pagantes));
            return linhas > 0;
        }

        public async Task<bool> AtualizarChavePixAsync(Guid id, string userId, string? chave)
        {
            var linhas = await _context.Resultados
                .Where(r => r.Id == id && r.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.ChavePix, chave));
            return linhas > 0;
        }

        public async Task<(bool Existe, string? Chave)> ObterChaveEfetivaAsync(Guid id, string userId)
        {
            var r = await _context.Resultados
                .AsNoTracking()
                .Where(x => x.Id == id && x.UsuarioId == userId)
                .Select(x => new { x.ChavePix })
                .FirstOrDefaultAsync();
            return r == null ? (false, null) : (true, r.ChavePix);
        }

        public async Task<bool> AtualizarPixPublicoAsync(Guid id, string userId, bool ativo)
        {
            var linhas = await _context.Resultados
                .Where(r => r.Id == id && r.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.PixPublico, ativo));
            return linhas > 0;
        }

        public async Task<(bool Existe, string? Texto, string? Base)> ObterTextoEventoAsync(Guid id, string userId)
        {
            var r = await _context.Resultados
                .AsNoTracking()
                .Where(x => x.Id == id && x.UsuarioId == userId)
                .Select(x => new { x.TextoEventoEditado, x.TextoEventoBase })
                .FirstOrDefaultAsync();
            return r == null ? (false, null, null) : (true, r.TextoEventoEditado, r.TextoEventoBase);
        }

        public async Task<bool> AtualizarTextoEventoAsync(Guid id, string userId, string? texto, string? textoBase)
        {
            var linhas = await _context.Resultados
                .Where(r => r.Id == id && r.UsuarioId == userId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(r => r.TextoEventoEditado, texto)
                    .SetProperty(r => r.TextoEventoBase, textoBase));
            return linhas > 0;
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
                .Include(r => r.ListaDeCompras.OrderBy(i => i.DataCriacao).ThenBy(i => i.Nome))
                .Include(r => r.Usuario)
                .OrderByDescending(r => r.DataCriacao)
                .Skip((pagina - 1) * tamanhoPagina)
                .Take(tamanhoPagina)
                .ToListAsync();

            return (itens, totalCount);
        }

        public async Task<ResumoDashboard> ObterResultadosParaDashboardAsync()
        {
            var hoje = DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(-3)).ToString("yyyy-MM-dd");
            var eventos = await _context.Resultados.AsNoTracking().GroupBy(r => 1).Select(g => new
            {
                Total = g.Count(),
                Futuros = g.Count(r => r.DataEvento != null && string.Compare(r.DataEvento, hoje) >= 0),
                Pessoas = g.Sum(r => r.Convidados.Homens + r.Convidados.Mulheres + r.Convidados.Criancas)
            }).SingleOrDefaultAsync();
            var itens = _context.ItensCompra.AsNoTracking();
            var valor = await itens.SumAsync(i => i.ValorAproximado);
            var carne = await itens.Where(i => i.Categoria == CategoriaItem.CarneBovina || i.Categoria == CategoriaItem.CarneFrango
                    || i.Categoria == CategoriaItem.CarneSuina || i.Categoria == CategoriaItem.CarneCordeiro)
                .SumAsync(i => i.UnidadeMedida == "kg" ? i.Quantidade
                    : i.Nome == "Frango Inteiro" || i.Nome == "FrangoInteiro" ? i.Quantidade * 1.8
                    : i.Nome == "Leitão" || i.Nome == "Leitao" ? i.Quantidade * 7.0 : 0);
            return new ResumoDashboard(eventos?.Total ?? 0, eventos?.Futuros ?? 0, eventos?.Pessoas ?? 0, carne, valor);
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
                .Include(r => r.Configuracao)
                .Include(r => r.Convidados)
                .Where(r => r.UsuarioId == userId)
                .ToListAsync();
                
            if (resultados.Any())
            {
                _context.Resultados.RemoveRange(resultados);
                _context.Configuracoes.RemoveRange(resultados.Select(r => r.Configuracao));
                _context.Convidados.RemoveRange(resultados.Select(r => r.Convidados));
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

        public async Task<(bool Existe, int Atualizados)> AtualizarItensCompradosAsync(Guid resultadoId, string userId, bool comprado, IReadOnlyCollection<Guid> ids)
        {
            if (!await _context.Resultados.AsNoTracking().AnyAsync(r => r.Id == resultadoId && r.UsuarioId == userId)) return (false, 0);
            var atualizados = await _context.ItensCompra
                .Where(i => i.ResultadoId == resultadoId && i.Resultado.UsuarioId == userId && ids.Contains(i.Id))
                .ExecuteUpdateAsync(s => s.SetProperty(i => i.Comprado, comprado)
                    .SetProperty(i => i.QuantidadeComprada, i => comprado ? i.Quantidade : 0));
            return (true, atualizados);
        }

        public async Task<bool> AtualizarItemCompradoAsync(Guid itemId, string userId, bool comprado)
        {
            var itens = _context.ItensCompra.Where(i => i.Id == itemId && i.Resultado.UsuarioId == userId);

            var linhasAfetadas = comprado
                ? await itens.ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.Comprado, true)
                    .SetProperty(i => i.QuantidadeComprada, i => i.Quantidade))
                : await itens.ExecuteUpdateAsync(s => s
                    .SetProperty(i => i.Comprado, false)
                    .SetProperty(i => i.QuantidadeComprada, 0.0));

            return linhasAfetadas > 0;
        }

        // Resultado.ValorTotal é calculado a partir de ListaDeCompras -- não precisa atualizar
        // nenhum total guardado à parte.
        public async Task<Dictionary<string, AjusteHistorico>> ObterAjusteHistoricoAsync(string userId, Guid? excluirId = null)
        {
            var hoje = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(-3)).DateTime);
            var dataHoje = hoje.ToString("yyyy-MM-dd");
            var eventos = await _context.Resultados.AsNoTracking()
                .Where(r => r.UsuarioId == userId && (!excluirId.HasValue || r.Id != excluirId.GetValueOrDefault())
                    && r.DataEvento != null && string.Compare(r.DataEvento, dataHoje) < 0
                    && r.ListaDeCompras.Any(i => !i.Avulso && (i.QuantidadeSobra != null || i.Faltou)))
                .OrderByDescending(r => r.DataEvento).ThenByDescending(r => r.DataCriacao).ThenBy(r => r.Id)
                .Take(5)
                .Select(r => new EventoHistorico(r.DataEvento!, r.DataCriacao, r.ListaDeCompras
                    .Where(i => !i.Avulso && (i.QuantidadeSobra != null || i.Faltou))
                    .Select(i => new ItemHistorico(i.Categoria, i.Quantidade, i.QuantidadeSobra, i.Faltou, i.Avulso)).ToList()))
                .ToListAsync();
            return AjusteHistoricoRegras.Calcular(eventos, hoje);
        }

        public async Task<(bool Existe, string? Erro)> AtualizarComoFoiAsync(Guid itemId, string userId, double? sobra, bool faltou)
        {
            var itens = _context.ItensCompra.Where(i => i.Id == itemId && i.Resultado.UsuarioId == userId);
            var item = await itens.AsNoTracking().Select(i => new { i.Quantidade, i.Avulso }).FirstOrDefaultAsync();
            if (item == null) return (false, null);
            var erro = ComoFoiRegras.Validar(sobra, faltou, item.Quantidade, item.Avulso);
            if (erro != null) return (true, erro);
            var linhas = await itens.Where(i => !i.Avulso && (!sobra.HasValue || i.Quantidade >= sobra.GetValueOrDefault()))
                .ExecuteUpdateAsync(s => s.SetProperty(i => i.QuantidadeSobra, sobra).SetProperty(i => i.Faltou, faltou));
            return (linhas > 0, null);
        }

        public async Task<bool> RemoverItemCompraAsync(Guid itemId, string userId)
        {
            var item = await _context.ItensCompra
                .Include(i => i.Resultado)
                    .ThenInclude(r => r.Configuracao)
                .FirstOrDefaultAsync(i => i.Id == itemId && i.Resultado.UsuarioId == userId);
            if (item == null) return false;

            if (!item.Avulso)
            {
                var config = item.Resultado.Configuracao;
                ChecklistEdicao.DesmarcarNaConfiguracao(config, item);

                var idsProduto = await _context.ProdutosGenericos.Where(p => p.Nome == item.Nome).Select(p => p.Id).ToListAsync();
                if (idsProduto.Count > 0)
                    config.ProdutosGenericos = config.ProdutosGenericos.Where(id => !idsProduto.Contains(id)).ToList();
            }

            _context.ItensCompra.Remove(item);
            await _context.SaveChangesAsync();
            return true;
        }

        public const int LimiteItensAvulsos = 30;

        public async Task<(ItemCompra? Item, string? Erro)> AdicionarItemAvulsoAsync(Guid resultadoId, string userId, string nome, double valor)
        {
            var churrasco = await _context.Resultados
                .Where(r => r.Id == resultadoId && r.UsuarioId == userId)
                .Select(r => new { r.Id, r.NomeEvento })
                .FirstOrDefaultAsync();
            if (churrasco == null) return (null, null);

            var quantos = await _context.ItensCompra.CountAsync(i => i.ResultadoId == resultadoId && i.Avulso);
            if (quantos >= LimiteItensAvulsos)
                return (null, $"O churrasco aceita no máximo {LimiteItensAvulsos} despesas avulsas.");

            var item = new ItemCompra
            {
                NomeEvento = churrasco.NomeEvento,
                ResultadoId = churrasco.Id,
                Nome = nome,
                Categoria = CategoriaItem.Outros,
                Quantidade = 1,
                UnidadeMedida = "unidade",
                ValorAproximado = valor,
                QuantidadeOriginal = 1,
                ValorOriginal = valor,
                Avulso = true
            };
            _context.ItensCompra.Add(item);
            await _context.SaveChangesAsync();
            return (item, null);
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

        private const double LimiteQuantidade = 20000;

        public async Task<(ItemCompra? Item, string? Erro)> AjustarQuantidadeItemAsync(Guid itemId, string userId, double novaQuantidade)
        {
            var item = await _context.ItensCompra
                .FirstOrDefaultAsync(i => i.Id == itemId && i.Resultado.UsuarioId == userId);
            if (item == null) return (null, null);

            if (double.IsNaN(novaQuantidade) || double.IsInfinity(novaQuantidade))
                return (null, "Informe uma quantidade válida.");

            if (item.UnidadeMedida == "kg")
            {
                novaQuantidade = Math.Round(novaQuantidade, 2);
                if (novaQuantidade < 0.1 || novaQuantidade > LimiteQuantidade)
                    return (null, "Informe uma quantidade entre 0,1 kg e 20.000 kg.");
            }
            else
            {
                if (novaQuantidade != Math.Floor(novaQuantidade))
                    return (null, "Use um número inteiro.");
                if (novaQuantidade < 1 || novaQuantidade > LimiteQuantidade)
                    return (null, "Informe uma quantidade entre 1 e 20.000.");
            }

            var quantidadeAnterior = item.Quantidade;
            var valorUnitario = item.Quantidade > 0 ? item.ValorAproximado / item.Quantidade : 0;
            item.Quantidade = novaQuantidade;
            item.ValorAproximado = valorUnitario * novaQuantidade;
            item.QuantidadeAjustadaPeloUsuario = true;
            ReaplicarCompra(item, quantidadeAnterior);

            await _context.SaveChangesAsync();
            return (item, null);
        }

        public async Task<(ItemCompra? Item, string? Erro)> RedefinirItemAsync(Guid itemId, string userId)
        {
            var item = await _context.ItensCompra
                .FirstOrDefaultAsync(i => i.Id == itemId && i.Resultado.UsuarioId == userId);
            if (item == null) return (null, null);

            if (item.QuantidadeOriginal == null || item.ValorOriginal == null)
                return (null, "Esse item não tem os valores originais salvos.");

            var quantidadeAnterior = item.Quantidade;
            item.Quantidade = item.QuantidadeOriginal.Value;
            item.ValorAproximado = item.ValorOriginal.Value;
            item.QuantidadeAjustadaPeloUsuario = false;
            item.AjustadoPeloUsuario = false;
            ReaplicarCompra(item, quantidadeAnterior);

            await _context.SaveChangesAsync();
            return (item, null);
        }

        // A compra já feita vale pro item mesmo depois de mudar a quantidade: se a nova quantidade passa do que
        // foi comprado, o item fica parcial (faltam X); senão continua comprado. QuantidadeComprada nunca é
        // reduzida (diminuir e voltar a aumentar não gera compra nova).
        private static void ReaplicarCompra(ItemCompra item, double quantidadeAnterior)
        {
            double comprada = item.QuantidadeComprada > 0 ? item.QuantidadeComprada : (item.Comprado ? quantidadeAnterior : 0);
            if (comprada <= 0) return;

            item.Comprado = comprada >= item.Quantidade - 1e-6;
            item.QuantidadeComprada = comprada;
        }

        // Mesma divisão igualitária do CalculadoraService.ProcessarCategoria, mas sobre os itens que
        // ainda estão na lista (o usuário pode ter removido cortes). O preço por kg vem do próprio
        // item (valor/quantidade), então um preço que o usuário já ajustou à mão é preservado.
        public async Task<bool> AjustarPesoCategoriaAsync(Guid resultadoId, string userId, CategoriaItem categoria, double pesoKg)
        {
            var itens = await _context.ItensCompra
                .Where(i => i.ResultadoId == resultadoId && i.Resultado.UsuarioId == userId && i.Categoria == categoria)
                .ToListAsync();

            if (itens.Count == 0) return false;

            double fatiaKg = pesoKg / itens.Count;

            foreach (var item in itens)
            {
                var quantidadeAnterior = item.Quantidade;
                var pesoUnidadeKg = Resultado.PesoUnidadeKg(item.Nome);

                if (pesoUnidadeKg.HasValue)
                {
                    double precoPorKg = item.Quantidade > 0 ? item.ValorAproximado / (item.Quantidade * pesoUnidadeKg.Value) : 0;
                    item.Quantidade = Math.Max(1, Math.Ceiling(fatiaKg / pesoUnidadeKg.Value));
                    item.ValorAproximado = item.Quantidade * pesoUnidadeKg.Value * precoPorKg;
                }
                else if (item.UnidadeMedida == "kg")
                {
                    double precoPorKg = item.Quantidade > 0 ? item.ValorAproximado / item.Quantidade : 0;
                    item.Quantidade = Math.Round(fatiaKg, 3);
                    item.ValorAproximado = item.Quantidade * precoPorKg;
                }

                ReaplicarCompra(item, quantidadeAnterior);
            }

            await _context.SaveChangesAsync();
            return true;
        }
    }
}
