using System;

namespace Churrasdora.Business.Models
{
    // Celular que aceitou receber avisos. O token vem do Firebase e identifica o app naquele aparelho.
    public class DispositivoPush
    {
        public string Token { get; set; } = string.Empty;
        public string UsuarioId { get; set; } = string.Empty;
        public DateTime AtualizadoEm { get; set; } = DateTime.UtcNow;
    }
}
