using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IDicaRepository
    {
        /// <summary>Retorna todas as dicas cadastradas, ordenadas por data de criação.</summary>
        Task<IEnumerable<DicaChurrasco>> ObterTodas();

        Task<DicaChurrasco> Adicionar(string texto);

        /// <summary>Edita o texto de uma dica existente. Retorna null se não encontrada.</summary>
        Task<DicaChurrasco?> Editar(Guid id, string texto);

        /// <summary>Remove uma dica. Retorna false se não encontrada.</summary>
        Task<bool> Remover(Guid id);
    }
}
