using System;
using System.Collections.Generic;
using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models
{
    public class Configuracao : Base
    {
        public List<CorteBovino> CortesBovinos { get; set; } = new List<CorteBovino>();
        public List<CorteSuino> CortesSuinos { get; set; } = new List<CorteSuino>();
        public List<CorteFrango> CortesFrango { get; set; } = new List<CorteFrango>();
        // Categoria nova (2026-09-21) -- clássico de churrasco gaúcho que faltava, ver comentário
        // em Business/Enums/CorteCordeiro.cs.
        public List<CorteCordeiro> CortesCordeiro { get; set; } = new List<CorteCordeiro>();
        public List<Petisco> Petiscos { get; set; } = new List<Petisco>();
        // Substituiu o antigo bool CalcularBebidas (card #13) -- o dono pediu escolha
        // individual de bebida (mesmo padrão do checkbox de Petiscos), não um "tudo ou nada".
        public List<Bebida> Bebidas { get; set; } = new List<Bebida>();
        // Categoria "Outros" (card #51) -- itens extras que sempre esquece de comprar (gelo,
        // descartáveis etc.), seleção individual igual Petiscos/Bebidas. Carvão continua fora
        // dessa lista, de propósito -- é automático via CalcularCarvao (bool), proporcional ao
        // peso de carne, não uma escolha "quero ou não" independente como esses aqui.
        public List<ItemExtra> ItensExtras { get; set; } = new List<ItemExtra>();

        // Categorias novas (card #59) -- mesmo padrão de seleção individual de Petiscos/Bebidas.
        public List<Molho> Molhos { get; set; } = new List<Molho>();
        public List<Tempero> Temperos { get; set; } = new List<Tempero>();

        public bool CalcularCarvao { get; set; } = true;
        public double MargemExtra { get; set; } = 0;

        public int CalcularTotalDeCortesSelecionados()
        {
            return CortesBovinos.Count + CortesSuinos.Count + CortesFrango.Count + CortesCordeiro.Count;
        }
    }
}