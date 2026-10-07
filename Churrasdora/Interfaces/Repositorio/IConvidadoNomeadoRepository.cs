using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IConvidadoNomeadoRepository
    {
        /// <summary>Chaves "categoria|nome" dos itens do churrasco; null se o churrasco não existe ou não é do usuário.</summary>
        Task<HashSet<string>?> ObterChavesDosItensAsync(Guid resultadoId, string userId);

        Task<List<ConvidadoNomeado>> ListarAsync(Guid resultadoId);

        Task<List<ConvidadoNomeado>> ListarSemRastreioAsync(Guid resultadoId);

        Task<int> ContarAsync(Guid resultadoId);

        Task<ConvidadoNomeado?> ObterAsync(Guid id, Guid resultadoId);

        Task AdicionarAsync(IEnumerable<ConvidadoNomeado> convidados);

        Task SalvarAsync();

        Task RemoverAsync(ConvidadoNomeado convidado);

        Task<int> RemoverTodosAsync(Guid resultadoId);
    }
}
