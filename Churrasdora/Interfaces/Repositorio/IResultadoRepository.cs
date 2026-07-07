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
        
        // Métodos do Admin
        Task<IEnumerable<Resultado>> ObterTodosOsResultadosComDetalhesAsync();
        Task<int> ContarChurrascosPorUsuarioIdAsync(string userId);
        Task RemoverResultadosPorUsuarioIdAsync(string userId);
        Task<Resultado?> ObterResultadoPorIdAsync(Guid id); // Sem filtro de usuário
        
        // Monitoramento
        Task<bool> CheckDatabaseConnectionAsync();
    }
}
