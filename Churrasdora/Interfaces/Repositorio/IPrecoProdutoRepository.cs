using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IPrecoProdutoRepository
    {
        /// <summary>Retorna o preço mais recente de um produto. Retorna null se não houver registro.</summary>
        Task<PrecoProduto?> ObterPrecoAtual(string nomeProduto);

        /// <summary>Upsert por NomeProduto: atualiza se já existir, senão insere.</summary>
        Task SalvarOuAtualizar(IEnumerable<PrecoProduto> precos);

        Task<IEnumerable<PrecoProduto>> ObterTodos();

        /// <summary>
        /// Define preço manualmente (Super Admin) e marca AjustadoManualmente para o scraper não
        /// sobrescrever. Cria o registro se ele ainda não existir.
        /// </summary>
        Task<PrecoProduto> DefinirPrecoManual(string nomeProduto, string categoria, decimal novoValor);

        /// <summary>Remove a marcação de ajuste manual, permitindo que o scraper volte a atualizar o preço.</summary>
        Task<bool> RestaurarAtualizacaoAutomatica(string nomeProduto);

        /// <summary>
        /// Remove o registro de preço (Super Admin). Se o produto ainda fizer parte da lista do
        /// scraper, será recriado automaticamente na próxima execução.
        /// </summary>
        Task<bool> Remover(string nomeProduto);
    }
}
