using System.Collections.Generic;
using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models
{
    public class ComboPredefinido : Base
    {
        public string Nome { get; set; } = string.Empty;
        public int Ordem { get; set; }

        // null = combo geral (do Super Admin, aparece pra todos); preenchido = combo pessoal desse usuário.
        public string? UsuarioId { get; set; }

        // Só faz sentido nos combos pessoais: favorito sobe pro começo dos chips; UltimoUsoEm ordena o resto (mais recente primeiro).
        public bool Favorito { get; set; }
        public DateTime? UltimoUsoEm { get; set; }

        // Combo pessoal escondido dos chips do formulário (continua listado em Meus combos).
        public bool Oculto { get; set; }

        public List<CorteBovino> CortesBovinos { get; set; } = new List<CorteBovino>();
        public List<CorteSuino> CortesSuinos { get; set; } = new List<CorteSuino>();
        public List<CorteFrango> CortesFrango { get; set; } = new List<CorteFrango>();
        public List<CorteCordeiro> CortesCordeiro { get; set; } = new List<CorteCordeiro>();
        public List<Petisco> Petiscos { get; set; } = new List<Petisco>();
        public List<Bebida> Bebidas { get; set; } = new List<Bebida>();
        public List<ItemExtra> ItensExtras { get; set; } = new List<ItemExtra>();
        public List<Molho> Molhos { get; set; } = new List<Molho>();
        public List<Tempero> Temperos { get; set; } = new List<Tempero>();
        public List<Guid> ProdutosGenericos { get; set; } = new List<Guid>();

        public int TotalItens =>
            CortesBovinos.Count + CortesSuinos.Count + CortesFrango.Count + CortesCordeiro.Count +
            Petiscos.Count + Bebidas.Count + ItensExtras.Count + Molhos.Count + Temperos.Count + ProdutosGenericos.Count;
    }
}
