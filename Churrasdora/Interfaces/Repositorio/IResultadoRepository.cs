using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IResultadoRepository
    {
        Task AdicionarResultadoAsync(Resultado resultado);
        Task<Resultado?> ObterResultadoComDetalhesAsync(Guid id, string userId);
        Task<IEnumerable<Resultado>> ObterResultadosPorUsuarioIdAsync(string userId);
        Task RemoverResultadoAsync(Resultado resultado);

        Task<IEnumerable<Resultado>> ObterTodosOsResultadosComDetalhesAsync();
        Task<int> ContarChurrascosPorUsuarioIdAsync(string userId);
        Task RemoverResultadosPorUsuarioIdAsync(string userId);

        /// <summary>Sem filtro de usuário — caller precisa checar posse antes de expor o resultado.</summary>
        Task<Resultado?> ObterResultadoPorIdAsync(Guid id);

        Task<bool> CheckDatabaseConnectionAsync();

        /// <summary>
        /// Marca/desmarca um item da lista de compras (checklist do mercado, card #25). Retorna
        /// false se o item não existe ou não pertence a um Resultado desse usuário — o join com
        /// Resultado.UsuarioId é feito na própria query, sem carregar o item antes.
        /// </summary>
        Task<bool> AtualizarItemCompradoAsync(Guid itemId, string userId, bool comprado);

        /// <summary>Remove definitivamente um item da lista de compras (checklist, card #25).</summary>
        Task<bool> RemoverItemCompraAsync(Guid itemId, string userId);

        /// <summary>
        /// Ajusta o preço de um item da lista de compras SÓ NESSE churrasco (card #22) -- não
        /// mexe no preço de referência global do sistema. Retorna false se o item não existe ou
        /// não pertence a um Resultado desse usuário.
        /// </summary>
        Task<bool> AjustarPrecoItemAsync(Guid itemId, string userId, double novoValor);
    }
}
