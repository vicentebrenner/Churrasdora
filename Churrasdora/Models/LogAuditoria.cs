using System;

namespace Churrasdora.Business.Models
{
    /// <summary>
    /// Registro de auditoria de uma ação feita por um administrador dentro do painel
    /// (login, edição, exclusão, disparo de tarefas, etc). SessionId guarda o "jti" do
    /// JWT usado na hora da ação, pra o painel poder marcar "(você)" comparando com o
    /// jti do token de quem está vendo os logs agora, sem precisar depender de IP.
    /// </summary>
    public class LogAuditoria
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public DateTime DataHora { get; set; } = DateTime.UtcNow;
        public string AtorNome { get; set; } = string.Empty;
        public string AtorEmail { get; set; } = string.Empty;
        public string Ip { get; set; } = string.Empty;
        public string Dispositivo { get; set; } = string.Empty;
        public string Categoria { get; set; } = string.Empty;
        public string Acao { get; set; } = string.Empty;
        public string SessionId { get; set; } = string.Empty;
    }
}
