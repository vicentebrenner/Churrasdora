using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IConfiguracaoRepository
    {
        Task AdicionarConfiguacao(Configuracao configuracao);
        Task<Configuracao> ObterConfiguacao(Guid id);
        Task<IEnumerable<Configuracao>> ObterTodasAsConfiguracoes();
        Task AtualizarConfiguacao(Configuracao configuracao);
        Task DeletarConfiguacao(Guid id);
    }
}
