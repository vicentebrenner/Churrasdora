using Microsoft.AspNetCore.Identity;
using System.Collections.Generic;

namespace Churrasdora.Business.Models
{
    public class Usuario : IdentityUser
    {
        public string Nome { get; set; } = string.Empty;
        public DateTime DataCriacao { get; set; } = DateTime.UtcNow;

        /// <summary>Timestamp da última requisição autenticada desse usuário à API — usado
        /// só para o Super Admin ver quem está "online" agora no painel. Atualizado de forma
        /// espaçada (nunca a cada requisição) para não pesar no banco.</summary>
        public DateTime? UltimaAtividade { get; set; }

        public List<Resultado> Resultados { get; set; } = new List<Resultado>();
    }
}
