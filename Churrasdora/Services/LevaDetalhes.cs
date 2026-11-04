using System;
using System.Collections.Generic;
using System.Linq;

namespace Churrasdora.Business.Services
{
    public class DadosLevaDetalhe
    {
        public string? Chave { get; set; }
        public int Modo { get; set; }
        public double? Custo { get; set; }
    }

    // Como cada item que o convidado leva entra na conta. Guardado como "modo|centavos|chave" (a chave também usa "|").
    public static class LevaDetalhes
    {
        public const int ModoRachar = 0;
        public const int ModoPorContaDele = 1;
        public const int ModoSemTroco = 2;

        private static string Montar(int modo, long centavos, string chave) => $"{modo}|{centavos}|{chave}";

        internal static (int Modo, long Centavos, string Chave)? Ler(string guardado)
        {
            var partes = guardado.Split('|', 3);
            if (partes.Length != 3 || !int.TryParse(partes[0], out var modo) || !long.TryParse(partes[1], out var centavos)) return null;
            return (modo, centavos, partes[2]);
        }

        // Só vale o que a pessoa realmente leva; "por conta dele" não tem custo; os outros dois exigem quanto ela gastou.
        public static string? Validar(List<DadosLevaDetalhe>? dados, IEnumerable<string> leva, out List<string> limpo)
        {
            limpo = new List<string>();
            if (dados == null || dados.Count == 0) return null;
            if (dados.Count > ConvidadoNomeadoValidacao.LimiteLeva) return "Itens demais para uma pessoa levar.";

            var levados = leva.ToHashSet();
            var vistos = new HashSet<string>();
            foreach (var d in dados)
            {
                if (d.Chave == null || !levados.Contains(d.Chave) || !vistos.Add(d.Chave)) continue;
                if (d.Modo < ModoRachar || d.Modo > ModoSemTroco) return "Jeito de entrar na conta inválido.";
                if (d.Modo == ModoPorContaDele)
                {
                    limpo.Add(Montar(d.Modo, 0, d.Chave));
                    continue;
                }

                if (!d.Custo.HasValue || !double.IsFinite(d.Custo.Value) || d.Custo.Value < 0.01 || d.Custo.Value > ConvidadoNomeadoValidacao.LimiteValor)
                    return "Informe quanto você gastou, entre R$ 0,01 e R$ 100.000,00.";
                limpo.Add(Montar(d.Modo, (long)Math.Round(d.Custo.Value * 100), d.Chave));
            }
            return null;
        }

        // Depois de editar o churrasco ou tirar um item da lista de quem leva: ficam só os detalhes dos itens que continuam.
        public static List<string> Manter(IEnumerable<string> detalhes, IEnumerable<string> leva)
        {
            var levados = leva.ToHashSet();
            return detalhes.Where(d => Ler(d) is { } lido && levados.Contains(lido.Chave)).ToList();
        }

        public static IEnumerable<object> Dto(IEnumerable<string> detalhes) =>
            detalhes.Select(Ler).Where(l => l != null).Select(l => (object)new
            {
                chave = l.Value.Chave,
                modo = l.Value.Modo,
                custo = l.Value.Modo == ModoPorContaDele ? (double?)null : l.Value.Centavos / 100.0
            });
    }
}
