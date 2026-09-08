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
    /// Repositório EF Core para preços de produtos.
    /// Faz upsert baseado em NomeProduto (chave de negócio).
    /// </summary>
    public class PrecoProdutoRepository : IPrecoProdutoRepository
    {
        private readonly ApplicationDbContext _context;

        public PrecoProdutoRepository(ApplicationDbContext context)
        {
            _context = context;
        }

        /// <inheritdoc/>
        public async Task<PrecoProduto?> ObterPrecoAtual(string nomeProduto)
        {
            return await _context.PrecosProdutos
                .Where(p => p.NomeProduto == nomeProduto)
                .OrderByDescending(p => p.DataAtualizacao)
                .FirstOrDefaultAsync();
        }

        /// <inheritdoc/>
        public async Task SalvarOuAtualizar(IEnumerable<PrecoProduto> precos)
        {
            foreach (var novoPreco in precos)
            {
                // Busca o registro existente pelo nome do produto (chave de negócio)
                var existente = await _context.PrecosProdutos
                    .FirstOrDefaultAsync(p => p.NomeProduto == novoPreco.NomeProduto);

                if (existente != null)
                {
                    // Preços ajustados manualmente pelo Super Admin não são sobrescritos pelo scraper.
                    if (existente.AjustadoManualmente) continue;

                    // Atualiza os campos do registro existente
                    existente.ValorPorKg = novoPreco.ValorPorKg;
                    existente.Categoria = novoPreco.Categoria;
                    existente.DataAtualizacao = DateTime.UtcNow;
                    _context.PrecosProdutos.Update(existente);
                }
                else
                {
                    // Insere novo registro
                    novoPreco.DataAtualizacao = DateTime.UtcNow;
                    await _context.PrecosProdutos.AddAsync(novoPreco);
                }
            }

            await _context.SaveChangesAsync();
        }

        // Ordem fixa das categorias na tabela (em vez de alfabética), para "Outros" (ex: Carvão)
        // sempre aparecer por último, já que não é um corte de carne por kg como os demais.
        private static readonly Dictionary<string, int> OrdemCategoria = new()
        {
            ["Bovino"] = 0,
            ["Suino"] = 1,
            ["Frango"] = 2,
            ["Petisco"] = 3,
            ["Outros"] = 4
        };

        /// <inheritdoc/>
        public async Task<IEnumerable<PrecoProduto>> ObterTodos()
        {
            var todos = await _context.PrecosProdutos.ToListAsync();

            return todos
                .OrderBy(p => OrdemCategoria.TryGetValue(p.Categoria, out var ordem) ? ordem : 99)
                .ThenBy(p => p.NomeProduto)
                .ToList();
        }

        /// <inheritdoc/>
        public async Task<PrecoProduto> DefinirPrecoManual(string nomeProduto, string categoria, decimal novoValor)
        {
            var existente = await _context.PrecosProdutos
                .FirstOrDefaultAsync(p => p.NomeProduto == nomeProduto);

            if (existente != null)
            {
                existente.ValorPorKg = novoValor;
                existente.AjustadoManualmente = true;
                existente.DataAtualizacao = DateTime.UtcNow;
                _context.PrecosProdutos.Update(existente);
            }
            else
            {
                existente = new PrecoProduto
                {
                    NomeProduto = nomeProduto,
                    Categoria = categoria,
                    ValorPorKg = novoValor,
                    AjustadoManualmente = true,
                    DataAtualizacao = DateTime.UtcNow
                };
                await _context.PrecosProdutos.AddAsync(existente);
            }

            await _context.SaveChangesAsync();
            return existente;
        }

        /// <inheritdoc/>
        public async Task<bool> RestaurarAtualizacaoAutomatica(string nomeProduto)
        {
            var existente = await _context.PrecosProdutos
                .FirstOrDefaultAsync(p => p.NomeProduto == nomeProduto);

            if (existente == null) return false;

            existente.AjustadoManualmente = false;
            await _context.SaveChangesAsync();
            return true;
        }

        /// <inheritdoc/>
        public async Task<bool> Remover(string nomeProduto)
        {
            var existente = await _context.PrecosProdutos
                .FirstOrDefaultAsync(p => p.NomeProduto == nomeProduto);

            if (existente == null) return false;

            _context.PrecosProdutos.Remove(existente);
            await _context.SaveChangesAsync();
            return true;
        }
    }
}
