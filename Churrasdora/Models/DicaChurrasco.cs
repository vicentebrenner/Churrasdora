using System;

namespace Churrasdora.Business.Models
{
    /// <summary>
    /// Uma dica de churrasco exibida na tela inicial do app, sorteada aleatoriamente
    /// a cada acesso. Gerenciada pelo Super Admin através do painel administrativo.
    /// </summary>
    public class DicaChurrasco
    {
        public Guid Id { get; set; } = Guid.NewGuid();

        public string Texto { get; set; } = string.Empty;

        public DateTime DataCriacao { get; set; } = DateTime.UtcNow;
    }
}
