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

        /// <inheritdoc/>
        public async Task<IEnumerable<PrecoProduto>> ObterTodos()
        {
            return await _context.PrecosProdutos
                .OrderBy(p => p.Categoria)
                .ThenBy(p => p.NomeProduto)
                .ToListAsync();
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
    }
}
