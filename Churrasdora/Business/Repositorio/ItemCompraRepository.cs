using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Repositorio
{
    public class ItemCompraRepository : IItemCompraRepository
    {
        private readonly List<ItemCompra> _itensCompra = new List<ItemCompra>();

        public async Task AdicionarItemCompra(ItemCompra itemCompra)
        {
            _itensCompra.Add(itemCompra);
            await Task.CompletedTask;
        }

        public async Task<ItemCompra> ObterItemCompra(Guid id)
        {
            return await Task.FromResult(_itensCompra.FirstOrDefault(i => i.Id == id));
        }

        public async Task<IEnumerable<ItemCompra>> ObterTodosOsItensCompra()
        {
            return await Task.FromResult(_itensCompra.AsEnumerable());
        }

        public async Task AtualizarItemCompra(ItemCompra itemCompra)
        {
            var existente = await ObterItemCompra(itemCompra.Id);
            if (existente != null)
            {
                _itensCompra.Remove(existente);
                _itensCompra.Add(itemCompra);
            }
            await Task.CompletedTask;
        }

        public async Task DeletarItemCompra(Guid id)
        {
            var itemCompra = await ObterItemCompra(id);
            if (itemCompra != null)
            {
                _itensCompra.Remove(itemCompra);
            }
            await Task.CompletedTask;
        }

        public async Task<IEnumerable<ItemCompra>> ObterItensCompraPorEvento(string nomeEvento)
        {
            return await Task.FromResult(_itensCompra.Where(i => i.NomeEvento == nomeEvento).AsEnumerable());
        }
    }
}
