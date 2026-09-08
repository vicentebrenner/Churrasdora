using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    /// <summary>
    /// Contrato do repositório de preços de produtos.
    /// </summary>
    public interface IPrecoProdutoRepository
    {
        /// <summary>
        /// Retorna o preço mais recente de um produto pelo nome de chave (ex: "Picanha").
        /// Retorna null se não houver registro.
        /// </summary>
        Task<PrecoProduto?> ObterPrecoAtual(string nomeProduto);

        /// <summary>
        /// Persiste ou atualiza uma lista de preços no banco de dados.
        /// Faz upsert: se já existir um registro com o mesmo NomeProduto, atualiza; senão, insere.
        /// </summary>
        Task SalvarOuAtualizar(IEnumerable<PrecoProduto> precos);

        /// <summary>Retorna todos os preços cadastrados.</summary>
        Task<IEnumerable<PrecoProduto>> ObterTodos();

        /// <summary>
        /// Define manualmente o preço de um produto (Super Admin). Marca o registro como
        /// "AjustadoManualmente" para que o scraper não o sobrescreva na próxima execução.
        /// Cria o registro se ele ainda não existir.
        /// </summary>
        Task<PrecoProduto> DefinirPrecoManual(string nomeProduto, string categoria, decimal novoValor);

        /// <summary>
        /// Remove a marcação de ajuste manual de um produto, permitindo que o scraper
        /// volte a atualizar o preço automaticamente na próxima execução.
        /// </summary>
        Task<bool> RestaurarAtualizacaoAutomatica(string nomeProduto);

        /// <summary>
        /// Remove definitivamente o registro de preço de um produto (Super Admin).
        /// Se o produto ainda fizer parte da lista do scraper, um novo registro
        /// será recriado automaticamente na próxima execução.
        /// </summary>
        Task<bool> Remover(string nomeProduto);
    }
}
