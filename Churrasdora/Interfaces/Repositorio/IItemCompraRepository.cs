using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IItemCompraRepository
    {
        Task AdicionarItemCompra(ItemCompra itemCompra);
        Task<ItemCompra> ObterItemCompra(Guid id);
        Task<IEnumerable<ItemCompra>> ObterTodosOsItensCompra();
        Task AtualizarItemCompra(ItemCompra itemCompra);
        Task DeletarItemCompra(Guid id);
        Task<IEnumerable<ItemCompra>> ObterItensCompraPorEvento(string nomeEvento);
    }
}
