using System;

namespace Churrasdora.Business.Models
{
    // Guarda nome/e-mail de conta autoexcluída, já que o registro do Usuario desaparece do banco.
    public class ContaExcluida
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public string Nome { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public DateTime DataExclusao { get; set; } = DateTime.UtcNow;
    }
}
