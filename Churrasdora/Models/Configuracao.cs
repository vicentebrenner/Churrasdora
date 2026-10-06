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
        public List<CorteCordeiro> CortesCordeiro { get; set; } = new List<CorteCordeiro>();
        public List<Petisco> Petiscos { get; set; } = new List<Petisco>();
        public List<Bebida> Bebidas { get; set; } = new List<Bebida>();
        public List<ItemExtra> ItensExtras { get; set; } = new List<ItemExtra>();

        public List<Molho> Molhos { get; set; } = new List<Molho>();
        public List<Tempero> Temperos { get; set; } = new List<Tempero>();
        public List<Guid> ProdutosGenericos { get; set; } = new List<Guid>();

        public bool CalcularCarvao { get; set; } = true;
        public double MargemExtra { get; set; } = 0;

        public int CalcularTotalDeCortesSelecionados()
        {
            return CortesBovinos.Count + CortesSuinos.Count + CortesFrango.Count + CortesCordeiro.Count;
        }
    }
}