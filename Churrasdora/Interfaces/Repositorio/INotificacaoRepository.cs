using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public record NotificacaoItem(Guid Id, string Tipo, string Titulo, string Texto, string? Destino, DateTime Data, bool Lida);

    public interface INotificacaoRepository
    {
        /// <summary>Avisos pessoais + novidades globais recentes não dispensadas, do mais novo pro mais antigo.</summary>
        Task<List<NotificacaoItem>> ListarDoUsuario(string usuarioId);

        /// <summary>Apaga os pessoais antigos e os que passam do limite por usuário.</summary>
        Task LimparExcedentes(string usuarioId);

        Task Adicionar(Notificacao notificacao);

        /// <summary>Cria o aviso só se o usuário ainda não tem um com essa chave. Devolve se criou.</summary>
        Task<bool> AdicionarSeNaoExiste(Notificacao notificacao);

        /// <summary>Churrascos do usuário com data entre as duas (yyyy-MM-dd, inclusive), só o que o lembrete precisa.</summary>
        Task<List<ChurrascoParaLembrete>> ChurrascosEntre(string usuarioId, string dataInicial, string dataFinal);

        Task RemoverLembretesDoChurrasco(string usuarioId, Guid churrascoId);

        /// <summary>Tira o link dos avisos que apontam pra um churrasco que foi excluído.</summary>
        Task DesvincularChurrasco(string usuarioId, Guid churrascoId);

        Task<bool> MarcarLida(string usuarioId, Guid id);
        Task MarcarTodasLidas(string usuarioId);
        Task<bool> Dispensar(string usuarioId, Guid id);
        Task DispensarTodas(string usuarioId);

        Task<List<Notificacao>> ListarGlobais();

        /// <summary>Quantos usuários leram e quantos removeram cada novidade (só quem já interagiu tem linha).</summary>
        Task<Dictionary<Guid, AlcanceNovidade>> ContarAlcance(IEnumerable<Guid> novidadeIds);

        Task<int> ContarUsuarios();
        Task<Notificacao?> ObterGlobal(Guid id);
        Task Salvar();
        Task RemoverGlobal(Notificacao notificacao);
    }

    public record AlcanceNovidade(int Lidas, int Removidas);

    public record ChurrascoParaLembrete(Guid Id, string NomeEvento, string? DataEvento, string? HorarioEvento, double? Latitude, double? Longitude, int? DuracaoHoras);
}
