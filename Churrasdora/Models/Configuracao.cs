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
        public List<Petisco> Petiscos { get; set; } = new List<Petisco>();

        public bool CalcularCarvao { get; set; } = true;
        public bool CalcularBebidas { get; set; } = true;
        public double MargemExtra { get; set; } = 0;

        public int CalcularTotalDeCortesSelecionados()
        {
            return CortesBovinos.Count + CortesSuinos.Count + CortesFrango.Count;
        }
    }
}