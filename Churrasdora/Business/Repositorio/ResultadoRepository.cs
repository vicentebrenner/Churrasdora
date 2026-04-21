using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Repositorio
{
    public class ResultadoRepository : IResultadoRepository
    {
        private readonly List<Resultado> _resultados = new List<Resultado>();

        public async Task AdicionarResultado(Resultado resultado)
        {
            _resultados.Add(resultado);
            await Task.CompletedTask;
        }

        public async Task<Resultado> ObterResultado(Guid id)
        {
            return await Task.FromResult(_resultados.FirstOrDefault(r => r.Id == id));
        }

        public async Task<IEnumerable<Resultado>> ObterTodosOsResultados()
        {
            return await Task.FromResult(_resultados.AsEnumerable());
        }

        public async Task AtualizarResultado(Resultado resultado)
        {
            var existente = await ObterResultado(resultado.Id);
            if (existente != null)
            {
                _resultados.Remove(existente);
                _resultados.Add(resultado);
            }
            await Task.CompletedTask;
        }

        public async Task DeletarResultado(Guid id)
        {
            var resultado = await ObterResultado(id);
            if (resultado != null)
            {
                _resultados.Remove(resultado);
            }
            await Task.CompletedTask;
        }

        public async Task<Resultado> ObterResultadoPorEvento(string nomeEvento)
        {
            return await Task.FromResult(_resultados.FirstOrDefault(r => r.NomeEvento == nomeEvento));
        }
    }
}
