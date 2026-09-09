using System;

namespace Churrasdora.Business.Models
{
    /// <summary>
    /// Registro leve de auditoria: guarda nome/e-mail de uma conta que se autoexcluiu
    /// (fluxo "Excluir minha conta"), já que o próprio registro do usuário desaparece do
    /// banco. Usado só para o Super Admin acompanhar churn no painel administrativo.
    /// </summary>
    public class ContaExcluida
    {
        public Guid Id { get; set; } = Guid.NewGuid();
        public string Nome { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public DateTime DataExclusao { get; set; } = DateTime.UtcNow;
    }
}
