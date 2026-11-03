using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IResultadoRepository
    {
        Task AdicionarResultadoAsync(Resultado resultado);
        Task<Resultado?> ObterResultadoComDetalhesAsync(Guid id, string userId);
        Task<IEnumerable<Resultado>> ObterResultadosPorUsuarioIdAsync(string userId);
        Task RemoverResultadoAsync(Resultado resultado);
        Task<T> ExecutarEmTransacaoAsync<T>(Func<Task<T>> operacao);
        Task<bool> AtualizarDivisaoAsync(Guid id, string userId, bool? dividirConta, bool cobrarCriancas);

        /// <summary>
        /// Página de churrascos pra AdminController.ListarTodosChurrascos (card #58) -- filtra e
        /// pagina no banco (Skip/Take), não carrega tudo pra memória antes. usuarioId/status
        /// (status: "futuro"/"passado", comparando DataEvento como string "yyyy-MM-dd" contra
        /// hoje) são opcionais, aplicados como Where antes do Count/Skip/Take.
        /// </summary>
        Task<(List<Resultado> Itens, int TotalCount)> ObterResultadosPaginadosAsync(int pagina, int tamanhoPagina, string? usuarioId, string? status);

        /// <summary>
        /// Igual a ObterResultadosPaginadosAsync, mas sem paginação/filtro e sem os Includes que
        /// o Dashboard nunca lê (Usuario, Configuracao) -- GetDashboard só soma agregados a partir
        /// de Convidados e ListaDeCompras (confirmado lendo Models/Resultado.cs: TotalCarneKg e
        /// ValorTotal só dependem de ListaDeCompras).
        /// </summary>
        Task<IEnumerable<Resultado>> ObterResultadosParaDashboardAsync();
        Task<int> ContarChurrascosPorUsuarioIdAsync(string userId);

        /// <summary>
        /// Conta os churrascos de vários usuários de uma vez (1 query com GROUP BY), evitando
        /// repetir ContarChurrascosPorUsuarioIdAsync dentro de um loop por usuário -- usado por
        /// AdminController.ListarUsuarios, que precisa da contagem de TODOS os usuários listados.
        /// Usuário sem nenhum churrasco simplesmente não aparece como chave no dicionário.
        /// </summary>
        Task<Dictionary<string, int>> ContarChurrascosPorUsuarioIdsAsync(IEnumerable<string> userIds);
        Task RemoverResultadosPorUsuarioIdAsync(string userId);

        /// <summary>Sem filtro de usuário — caller precisa checar posse antes de expor o resultado.</summary>
        Task<Resultado?> ObterResultadoPorIdAsync(Guid id);

        Task<bool> CheckDatabaseConnectionAsync();

        /// <summary>
        /// Marca/desmarca um item da lista de compras (checklist do mercado, card #25). Retorna
        /// false se o item não existe ou não pertence a um Resultado desse usuário — o join com
        /// Resultado.UsuarioId é feito na própria query, sem carregar o item antes.
        /// </summary>
        Task<bool> AtualizarItemCompradoAsync(Guid itemId, string userId, bool comprado);
        Task<(bool Existe, string? Erro)> AtualizarComoFoiAsync(Guid itemId, string userId, double? sobra, bool faltou);
        Task<Dictionary<string, Churrasdora.Business.Services.AjusteHistorico>> ObterAjusteHistoricoAsync(string userId, Guid? excluirId = null);

        /// <summary>Guarda a chave Pix do churrasco (nulo = usa a padrão da conta). False = churrasco não encontrado ou de outro usuário.</summary>
        Task<bool> AtualizarChavePixAsync(Guid id, string userId, string? chave);

        /// <summary>Chave Pix que está no churrasco; Existe = false se o churrasco não é do usuário.</summary>
        Task<(bool Existe, string? Chave)> ObterChaveEfetivaAsync(Guid id, string userId);

        Task<bool> AtualizarPixPublicoAsync(Guid id, string userId, bool ativo);

        /// <summary>Mensagem de exportação editada pelo dono (e o texto original de quando ele editou). Existe = false se o churrasco não é do usuário.</summary>
        Task<(bool Existe, string? Texto, string? Base)> ObterTextoEventoAsync(Guid id, string userId);

        /// <summary>Guarda (ou apaga, com nulos) a mensagem editada. False = churrasco não encontrado ou de outro usuário.</summary>
        Task<bool> AtualizarTextoEventoAsync(Guid id, string userId, string? texto, string? textoBase);

        /// <summary>Remove definitivamente um item da lista de compras (checklist, card #25).</summary>
        Task<bool> RemoverItemCompraAsync(Guid itemId, string userId);

        /// <summary>Adiciona uma despesa avulsa (card #26). (null, null) = churrasco não encontrado ou de outro usuário; (null, erro) = limite de despesas.</summary>
        Task<(ItemCompra? Item, string? Erro)> AdicionarItemAvulsoAsync(Guid resultadoId, string userId, string nome, double valor);

        /// <summary>
        /// Ajusta o preço de um item da lista de compras SÓ NESSE churrasco (card #22) -- não
        /// mexe no preço de referência global do sistema. Retorna false se o item não existe ou
        /// não pertence a um Resultado desse usuário.
        /// </summary>
        Task<bool> AjustarPrecoItemAsync(Guid itemId, string userId, double novoValor);

        /// <summary>Muda a quantidade do item e o valor acompanha pelo preço unitário. (null, null) = item não encontrado ou de outro usuário; (null, erro) = quantidade inválida.</summary>
        Task<(ItemCompra? Item, string? Erro)> AjustarQuantidadeItemAsync(Guid itemId, string userId, double novaQuantidade);

        /// <summary>Volta quantidade e valor do item pro que o sistema calculou. (null, null) = não encontrado; (null, erro) = item sem valores originais salvos.</summary>
        Task<(ItemCompra? Item, string? Erro)> RedefinirItemAsync(Guid itemId, string userId);

        /// <summary>
        /// Redefine o total de carne de UMA categoria (bovina/frango/suína/cordeiro) de um churrasco
        /// (card #62), dividindo igualmente entre os itens dessa categoria que ainda estão na lista
        /// e recalculando o valor de cada um pelo preço por kg que ele já tinha. Retorna false se
        /// não houver itens dessa categoria nesse churrasco do usuário.
        /// </summary>
        Task<bool> AjustarPesoCategoriaAsync(Guid resultadoId, string userId, CategoriaItem categoria, double pesoKg);
    }
}
