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
    }
}
