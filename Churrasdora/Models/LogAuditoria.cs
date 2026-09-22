using System;

namespace Churrasdora.Business.Models
{
    // SessionId guarda o "jti" do JWT da ação, usado pra marcar "(você)" no painel sem depender de IP.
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
