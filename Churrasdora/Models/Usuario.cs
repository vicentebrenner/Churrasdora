using Microsoft.AspNetCore.Identity;
using System.Collections.Generic;

namespace Churrasdora.Business.Models
{
    public class Usuario : IdentityUser
    {
        // Um usuário pode ter vários resultados de churrascos no seu histórico
        public List<Resultado> Resultados { get; set; } = new List<Resultado>();
    }
}
