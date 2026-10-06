using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IProdutoGenericoRepository
    {
        /// <summary>Todos os produtos (ativos e inativos), na ordem de exibição. Uso do admin.</summary>
        Task<List<ProdutoGenerico>> ListarTodos();

        /// <summary>Só os ativos, na ordem de exibição. Uso do formulário do usuário.</summary>
        Task<List<ProdutoGenerico>> ListarAtivos();

        /// <summary>Dos ids informados, só os que existem e estão ativos.</summary>
        Task<List<ProdutoGenerico>> ObterAtivosPorIds(IReadOnlyCollection<Guid> ids);

        Task<ProdutoGenerico?> Obter(Guid id);

        Task<int> ProximaOrdem();

        Task Adicionar(ProdutoGenerico produto);

        Task Salvar();

        Task Remover(ProdutoGenerico produto);
    }
}
