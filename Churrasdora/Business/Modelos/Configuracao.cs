using System;
using System.Collections.Generic;
using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Modelos
{
    public class Configuracao : Base
    {
        public List<CorteBovino> CortesBovinos { get; set; } = new List<CorteBovino>();
        public List<CorteSuino> CortesSuinos { get; set; } = new List<CorteSuino>();
        public List<CorteFrango> CortesFrango { get; set; } = new List<CorteFrango>();
        public List<Petisco> Petiscos { get; set; } = new List<Petisco>(); 

        public bool CalcularCarvao { get; set; } = true;

        public int CalcularTotalDeCortesSelecionados()
        {
            return CortesBovinos.Count + CortesSuinos.Count + CortesFrango.Count;
        }
    }
}