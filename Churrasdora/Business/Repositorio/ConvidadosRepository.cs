using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Churrasdora.Business.Models;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Business.Repositorio
{
    public class ConvidadosRepository : IConvidadosRepository
    {
        private readonly List<Convidados> _convidados = new List<Convidados>();

        public async Task AdicionarConvidados(Convidados convidados)
        {
            _convidados.Add(convidados);
            await Task.CompletedTask;
        }

        public async Task<Convidados> ObterConvidados(Guid id)
        {
            return await Task.FromResult(_convidados.FirstOrDefault(c => c.Id == id));
        }

        public async Task<IEnumerable<Convidados>> ObterTodosOsConvidados()
        {
            return await Task.FromResult(_convidados.AsEnumerable());
        }

        public async Task AtualizarConvidados(Convidados convidados)
        {
            var existente = await ObterConvidados(convidados.Id);
            if (existente != null)
            {
                _convidados.Remove(existente);
                _convidados.Add(convidados);
            }
            await Task.CompletedTask;
        }

        public async Task DeletarConvidados(Guid id)
        {
            var convidados = await ObterConvidados(id);
            if (convidados != null)
            {
                _convidados.Remove(convidados);
            }
            await Task.CompletedTask;
        }
    }
}
