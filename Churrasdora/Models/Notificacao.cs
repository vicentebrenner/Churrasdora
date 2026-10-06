namespace Churrasdora.Business.Models
{
    public static class TipoNotificacao
    {
        public const string Churrasco = "churrasco";
        public const string Lembrete = "lembrete";
        public const string Novidade = "novidade";
    }

    // UsuarioId nulo = novidade global (criada pelo admin, vale pra todos); preenchido = aviso pessoal desse usuário.
    // Chave evita duplicar o mesmo aviso gerado sozinho (ex: "lembrete-amanha:{churrascoId}").
    // Destino: "home", "calculadora", "historico", "perfil", "combos" ou "churrasco:{id}".
    public class Notificacao : Base
    {
        public string? UsuarioId { get; set; }
        public string Tipo { get; set; } = TipoNotificacao.Churrasco;
        public string Titulo { get; set; } = string.Empty;
        public string Texto { get; set; } = string.Empty;
        public string? Destino { get; set; }
        public string? Chave { get; set; }
        public DateTime? LidaEm { get; set; }

        // Remover do painel só esconde: a linha fica pra Chave continuar impedindo que o aviso volte.
        public bool Dispensada { get; set; }
    }

    // Estado por usuário de uma novidade global (lida / dispensada).
    public class NotificacaoUsuario
    {
        public string UsuarioId { get; set; } = string.Empty;
        public Guid NotificacaoId { get; set; }
        public DateTime? LidaEm { get; set; }
        public bool Dispensada { get; set; }
    }
}
