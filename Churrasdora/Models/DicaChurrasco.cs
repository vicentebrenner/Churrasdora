using System;

namespace Churrasdora.Business.Models
{
    /// <summary>
    /// Uma dica de churrasco exibida na tela inicial do app, sorteada aleatoriamente
    /// a cada acesso. Gerenciada pelo Super Admin através do painel administrativo.
    /// </summary>
    public class DicaChurrasco
    {
        /// <summary>Identificador único do registro.</summary>
        public Guid Id { get; set; } = Guid.NewGuid();

        /// <summary>Texto da dica exibido para o usuário.</summary>
        public string Texto { get; set; } = string.Empty;

        /// <summary>Data e hora de criação do registro.</summary>
        public DateTime DataCriacao { get; set; } = DateTime.UtcNow;
    }
}
