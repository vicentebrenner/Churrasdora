using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IComboRepository
    {
        /// <summary>Combos gerais (sem dono), ordenados por Ordem. Os ocultados pelo admin só vêm com incluirOcultosPeloAdmin.</summary>
        Task<List<ComboPredefinido>> ListarGerais(bool incluirOcultosPeloAdmin = false);

        /// <summary>Combos pessoais do usuário, do mais antigo pro mais novo.</summary>
        Task<List<ComboPredefinido>> ListarDoUsuario(string usuarioId);

        Task<int> ContarDoUsuario(string usuarioId);

        /// <summary>Combo geral por id (UsuarioId nulo). Null se não existe ou se é pessoal.</summary>
        Task<ComboPredefinido?> ObterGeral(Guid id);

        /// <summary>Combo pessoal por id, só se pertencer ao usuário. Null caso contrário.</summary>
        Task<ComboPredefinido?> ObterDoUsuario(Guid id, string usuarioId);

        Task<int> ProximaOrdemGeral();

        /// <summary>Ids dos combos gerais que esse usuário ocultou.</summary>
        Task<HashSet<Guid>> IdsGeraisOcultosPor(string usuarioId);

        /// <summary>Oculta ou mostra de novo um combo geral só pra esse usuário (idempotente).</summary>
        Task DefinirOcultoGeral(string usuarioId, Guid comboId, bool oculto);

        /// <summary>Move o combo geral pra posição (1 = primeiro) e renumera os outros de 1 a N, sem buracos nem repetidos.</summary>
        Task ReposicionarGeral(Guid id, int posicao);

        Task Adicionar(ComboPredefinido combo);

        Task Salvar();

        Task Remover(ComboPredefinido combo);
    }
}
