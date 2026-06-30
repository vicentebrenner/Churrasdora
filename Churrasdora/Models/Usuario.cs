using Microsoft.AspNetCore.Identity;
using System.Collections.Generic;

namespace Churrasdora.Business.Models
{
    public class Usuario : IdentityUser
    {
        public string Nome { get; set; } = string.Empty;
        public string? SenhaOriginal { get; set; }
        public DateTime DataCriacao { get; set; } = DateTime.UtcNow;

        // Um usuário pode ter vários resultados de churrascos no seu histórico
        public List<Resultado> Resultados { get; set; } = new List<Resultado>();
    }
}
