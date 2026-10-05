using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IComboRepository
    {
        /// <summary>Combos gerais (sem dono), ordenados por Ordem.</summary>
        Task<List<ComboPredefinido>> ListarGerais();

        /// <summary>Combos pessoais do usuário, do mais antigo pro mais novo.</summary>
        Task<List<ComboPredefinido>> ListarDoUsuario(string usuarioId);

        Task<int> ContarDoUsuario(string usuarioId);

        /// <summary>Combo geral por id (UsuarioId nulo). Null se não existe ou se é pessoal.</summary>
        Task<ComboPredefinido?> ObterGeral(Guid id);

        /// <summary>Combo pessoal por id, só se pertencer ao usuário. Null caso contrário.</summary>
        Task<ComboPredefinido?> ObterDoUsuario(Guid id, string usuarioId);

        Task<int> ProximaOrdemGeral();

        Task Adicionar(ComboPredefinido combo);

        Task Salvar();

        Task Remover(ComboPredefinido combo);
    }
}
