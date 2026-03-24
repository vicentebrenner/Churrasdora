using System;
using System.Collections.Generic;

namespace Churrasdora.Dominio.Modelos
{
    public enum CorteBovino
    {
        Picanha, Costela, Fraldinha, Alcatra, ContraFile, Maminha, Vazio, Entrecot, Chuleta, Cupim, FileMignon, Matambre
    }

    public enum CorteSuino
    {
        Costelinha, Lombo, Pernil, Barriga, PicanhaSuina, CopaLombo, FileMignonSuino
    }

    public enum CorteFrango
    {
        Coxa, Sobrecoxa, Asa, Peito, Tulipa, CoxinhaDaAsa, FileDePeito
    }

    public enum Petisco
    {
        PaoDeAlho, Coracaozinho, Salsichao, LinguicaToscana, LinguicaCampeira, LinguicaApimentada, Farofa, Pao, QueijoCoalho, QueijoProvolone, Maionese, Vinagrete, CebolaAssada, BatataAssada
    }

    public class Configuracao : Base
    {
        public List<CorteBovino> CortesBovinos { get; set; } = new List<CorteBovino>();
        public List<CorteSuino> CortesSuinos { get; set; } = new List<CorteSuino>();
        public List<CorteFrango> CortesFrango { get; set; } = new List<CorteFrango>();
        public List<Petisco> Petiscos { get; set; } = new List<Petisco>(); 

        public bool CalcularCarvao { get; set; } = true;

        public int CalcularTotalDeCortesSelecionados()
        {
            return CortesBovinos.Count + CortesSuinos.Count + CortesFrango.Count + CortesOvinos.Count;
        }
    }
}