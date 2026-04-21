using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Repositorio
{
    public class ConfiguracaoRepository : IConfiguracaoRepository
    {
        private readonly List<Configuracao> _configuracoes = new List<Configuracao>();

        public async Task AdicionarConfiguacao(Configuracao configuracao)
        {
            _configuracoes.Add(configuracao);
            await Task.CompletedTask;
        }

        public async Task<Configuracao> ObterConfiguacao(Guid id)
        {
            return await Task.FromResult(_configuracoes.FirstOrDefault(c => c.Id == id));
        }

        public async Task<IEnumerable<Configuracao>> ObterTodasAsConfiguracoes()
        {
            return await Task.FromResult(_configuracoes.AsEnumerable());
        }

        public async Task AtualizarConfiguacao(Configuracao configuracao)
        {
            var existente = await ObterConfiguacao(configuracao.Id);
            if (existente != null)
            {
                _configuracoes.Remove(existente);
                _configuracoes.Add(configuracao);
            }
            await Task.CompletedTask;
        }

        public async Task DeletarConfiguacao(Guid id)
        {
            var configuracao = await ObterConfiguacao(id);
            if (configuracao != null)
            {
                _configuracoes.Remove(configuracao);
            }
            await Task.CompletedTask;
        }
    }
}
