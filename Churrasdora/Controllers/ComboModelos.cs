using System;
using System.Collections.Generic;
using System.Linq;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;

namespace Churrasdora.Controllers
{
    public class ComboModel
    {
        public string? Nome { get; set; }
        public int? Ordem { get; set; }
        public List<int>? CortesBovinos { get; set; }
        public List<int>? CortesSuinos { get; set; }
        public List<int>? CortesFrango { get; set; }
        public List<int>? CortesCordeiro { get; set; }
        public List<int>? Petiscos { get; set; }
        public List<int>? Bebidas { get; set; }
        public List<int>? ItensExtras { get; set; }
        public List<int>? Molhos { get; set; }
        public List<int>? Temperos { get; set; }

        // Diferente das outras listas, null aqui significa "manter": um app com cache antigo não conhece o campo e não pode apagar os produtos do combo.
        public List<Guid>? ProdutosGenericos { get; set; }
    }

    public class FavoritoModel
    {
        public bool Favorito { get; set; }
    }

    public class OcultoModel
    {
        public bool Oculto { get; set; }
    }

    public static class ComboValidacao
    {
        public const int LimiteNome = 40;
        public const int LimitePessoais = 15;

        // Copia nome e itens do modelo pro combo, rejeitando nome inválido, valor fora do enum ou combo vazio.
        public static string? Aplicar(ComboModel modelo, ComboPredefinido combo)
        {
            var nome = (modelo.Nome ?? string.Empty).Trim();
            if (nome.Length == 0) return "Informe um nome para o combo.";
            if (modelo.ProdutosGenericos != null && modelo.ProdutosGenericos.Count > 100) return "O combo tem itens inválidos.";
            if (nome.Length > LimiteNome) return $"O nome pode ter no máximo {LimiteNome} caracteres.";
            if (nome.Any(char.IsControl)) return "O nome contém caracteres inválidos.";

            if (!TentarConverter<CorteBovino>(modelo.CortesBovinos, out var bovinos) ||
                !TentarConverter<CorteSuino>(modelo.CortesSuinos, out var suinos) ||
                !TentarConverter<CorteFrango>(modelo.CortesFrango, out var frango) ||
                !TentarConverter<CorteCordeiro>(modelo.CortesCordeiro, out var cordeiro) ||
                !TentarConverter<Petisco>(modelo.Petiscos, out var petiscos) ||
                !TentarConverter<Bebida>(modelo.Bebidas, out var bebidas) ||
                !TentarConverter<ItemExtra>(modelo.ItensExtras, out var extras) ||
                !TentarConverter<Molho>(modelo.Molhos, out var molhos) ||
                !TentarConverter<Tempero>(modelo.Temperos, out var temperos))
            {
                return "O combo tem itens inválidos.";
            }

            combo.Nome = nome;
            combo.CortesBovinos = bovinos;
            combo.CortesSuinos = suinos;
            combo.CortesFrango = frango;
            combo.CortesCordeiro = cordeiro;
            combo.Petiscos = petiscos;
            combo.Bebidas = bebidas;
            combo.ItensExtras = extras;
            combo.Molhos = molhos;
            combo.Temperos = temperos;
            if (modelo.ProdutosGenericos != null) combo.ProdutosGenericos = modelo.ProdutosGenericos.Distinct().ToList();

            if (combo.TotalItens == 0) return "Selecione pelo menos um item para o combo.";
            return null;
        }

        private static bool TentarConverter<T>(List<int>? valores, out List<T> resultado) where T : struct, Enum
        {
            resultado = new List<T>();
            if (valores == null) return true;
            if (valores.Count > 100) return false;

            foreach (var v in valores.Distinct())
            {
                if (!Enum.IsDefined(typeof(T), v)) return false;
                resultado.Add((T)(object)v);
            }
            return true;
        }

        public static object Projetar(ComboPredefinido c) => Projetar(c, c.Oculto);

        // Pros combos gerais, "oculto" vem da tabela por usuário, não da coluna do combo.
        public static object Projetar(ComboPredefinido c, bool oculto) => new
        {
            oculto,
            id = c.Id,
            nome = c.Nome,
            ordem = c.Ordem,
            totalItens = c.TotalItens,
            favorito = c.Favorito,
            ultimoUsoEm = c.UltimoUsoEm,
            dataCriacao = c.DataCriacao,
            cortesBovinos = c.CortesBovinos.Select(x => (int)x),
            cortesSuinos = c.CortesSuinos.Select(x => (int)x),
            cortesFrango = c.CortesFrango.Select(x => (int)x),
            cortesCordeiro = c.CortesCordeiro.Select(x => (int)x),
            petiscos = c.Petiscos.Select(x => (int)x),
            bebidas = c.Bebidas.Select(x => (int)x),
            itensExtras = c.ItensExtras.Select(x => (int)x),
            molhos = c.Molhos.Select(x => (int)x),
            temperos = c.Temperos.Select(x => (int)x),
            produtosGenericos = c.ProdutosGenericos
        };
    }
}
