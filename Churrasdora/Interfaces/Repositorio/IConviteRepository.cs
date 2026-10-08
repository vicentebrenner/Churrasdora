using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    /// <summary>Dados do churrasco que a página pública do convidado pode mostrar (nada além disto).</summary>
    public class EventoPublico
    {
        public Guid ResultadoId { get; set; }
        public string? UsuarioId { get; set; }
        public string NomeEvento { get; set; } = string.Empty;
        public string? DataEvento { get; set; }
        public string? HorarioEvento { get; set; }
        public int? DuracaoHoras { get; set; }
        public string? LocalEvento { get; set; }
    }

    /// <summary>Item da lista de compras do churrasco (sem despesas avulsas), como a página pública do convidado enxerga: sem valores.</summary>
    public class ItemDoChurrasco
    {
        public int Categoria { get; set; }
        public string Nome { get; set; } = string.Empty;
    }

    public interface IConviteRepository
    {
        /// <summary>Token do link; Existe = false se o churrasco não existe ou não é do usuário.</summary>
        Task<(bool Existe, string? Token)> ObterLinkAsync(Guid resultadoId, string userId);

        /// <summary>Guarda (ou, com null, desativa) o token do link; false se o churrasco não é do usuário.</summary>
        Task<bool> DefinirLinkAsync(Guid resultadoId, string userId, string? token);

        Task<EventoPublico?> ObterEventoPorTokenAsync(string token);

        Task<List<ConvidadoPendente>> ListarPendentesAsync(Guid resultadoId);

        Task<List<ConvidadoPendente>> ListarTodosSemRastreioAsync(Guid resultadoId);

        Task<ConvidadoPendente?> ObterAsync(Guid id, Guid resultadoId);

        Task<ConvidadoPendente?> ObterPendentePorNomeAsync(Guid resultadoId, string nome);

        Task<int> ContarAsync(Guid resultadoId);

        Task<int> ContarPendentesAsync(Guid resultadoId);

        Task<List<ItemDoChurrasco>> ListarItensAsync(Guid resultadoId);

        /// <summary>Chaves "categoria|nome" que alguém já vai levar (convidados da lista e respostas pendentes), sem contar a própria pessoa.</summary>
        Task<HashSet<string>> ListarChavesLevadasAsync(Guid resultadoId, Guid? excetoPendente, Guid? excetoNomeado);

        Task AdicionarAsync(IEnumerable<ConvidadoPendente> pendentes);

        /// <summary>Apaga as respostas recusadas (ao trocar ou desativar o link), para spam recusado não encher o limite.</summary>
        Task<int> RemoverRecusadasAsync(Guid resultadoId);

        Task SalvarAsync();
    }
}
