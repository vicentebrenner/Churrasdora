using Microsoft.AspNetCore.Identity;
using System.Collections.Generic;

namespace Churrasdora.Business.Models
{
    public class Usuario : IdentityUser
    {
        public string Nome { get; set; } = string.Empty;

        // Chave Pix usada nos churrascos que não têm a sua própria (dado pessoal: sai junto com a conta).
        public string? ChavePixPadrao { get; set; }
        public DateTime DataCriacao { get; set; } = DateTime.UtcNow;

        // Só pra exibir "online" no painel admin; atualizado de forma espaçada, não a cada requisição.
        public DateTime? UltimaAtividade { get; set; }

        public List<Resultado> Resultados { get; set; } = new List<Resultado>();
    }
}
