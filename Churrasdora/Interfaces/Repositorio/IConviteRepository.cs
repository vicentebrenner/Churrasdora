using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Enums;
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
        public string? PrazoConvite { get; set; }
        public string? HorarioEvento { get; set; }
        public int? DuracaoHoras { get; set; }
        public string? LocalEvento { get; set; }
        public double? Latitude { get; set; }
        public double? Longitude { get; set; }
        public bool? DividirConta { get; set; }
        public OpcoesConvite Opcoes { get; set; } = OpcoesConvite.Padrao;
    }

    public class ItemConta
    {
        public int Categoria { get; set; }
        public string Nome { get; set; } = string.Empty;
        public double ValorAproximado { get; set; }
        public bool BebidaAlcoolica { get; set; }
    }

    /// <summary>Dados que a página pública precisa para calcular o valor estimado de um convidado (sem nomes de ninguém).</summary>
    public class ContaPublica
    {
        public bool? DividirConta { get; set; }
        public bool CobrarCriancas { get; set; }
        public bool PixPublico { get; set; }
        public string? Chave { get; set; }
        public string Recebedor { get; set; } = string.Empty;
        public int Homens { get; set; }
        public int Mulheres { get; set; }
        public int Criancas { get; set; }
        public int NaoBebemAlcool { get; set; }
        public int NaoComemCarne { get; set; }
        public List<ItemConta> Itens { get; set; } = new List<ItemConta>();
        public List<ConvidadoNomeado> Nomeados { get; set; } = new List<ConvidadoNomeado>();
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

        /// <summary>Token e opções do link numa consulta só (a tela do dono carrega os dois juntos).</summary>
        Task<(bool Existe, string? Token, OpcoesConvite Opcoes, string? Prazo, string? DataEvento)> ObterConviteAsync(Guid resultadoId, string userId);

        /// <summary>O que o link mostra ao convidado; Existe = false se o churrasco não existe ou não é do usuário.</summary>
        Task<bool> DefinirPrazoAsync(Guid resultadoId, string userId, string? prazo);

        Task<(bool Existe, OpcoesConvite Opcoes)> ObterOpcoesAsync(Guid resultadoId, string userId);

        Task<bool> DefinirOpcoesAsync(Guid resultadoId, string userId, OpcoesConvite opcoes);

        Task<EventoPublico?> ObterEventoPorTokenAsync(string token);

        Task<List<ConvidadoPendente>> ListarPendentesAsync(Guid resultadoId);

        Task<List<ConvidadoPendente>> ListarTodosSemRastreioAsync(Guid resultadoId);

        Task<ConvidadoPendente?> ObterAsync(Guid id, Guid resultadoId);
        Task<bool> TentarTratarAsync(ConvidadoPendente pendente, StatusConvidadoPendente status);
        Task<bool> TentarConferirPagamentoAsync(ConvidadoPendente resposta, bool recebido);

        Task<ConvidadoPendente?> ObterPendentePorNomeAsync(Guid resultadoId, string nome);

        Task<bool> AdicionarSeHouverEspacoAsync(ConvidadoPendente nova, int limiteTotal, int limitePendentes);

        Task<int> ContarAsync(Guid resultadoId);

        Task<int> ContarPendentesAsync(Guid resultadoId);

        Task<List<ItemDoChurrasco>> ListarItensAsync(Guid resultadoId);

        Task<ContaPublica?> ObterContaPublicaAsync(Guid resultadoId);

        /// <summary>Respostas (pendentes ou aprovadas) em que o convidado avisou que pagou e o dono ainda não conferiu.</summary>
        Task<List<ConvidadoPendente>> ListarPagamentosParaConferirAsync(Guid resultadoId);

        /// <summary>Chaves "categoria|nome" que alguém já vai levar (convidados da lista e respostas pendentes), sem contar a própria pessoa.</summary>
        Task<HashSet<string>> ListarChavesLevadasAsync(Guid resultadoId, Guid? excetoPendente, Guid? excetoNomeado);

        Task AdicionarAsync(IEnumerable<ConvidadoPendente> pendentes);

        /// <summary>Apaga as respostas recusadas (ao trocar ou desativar o link), para spam recusado não encher o limite.</summary>
        Task<int> RemoverRecusadasAsync(Guid resultadoId);

        Task SalvarAsync();
    }
}
