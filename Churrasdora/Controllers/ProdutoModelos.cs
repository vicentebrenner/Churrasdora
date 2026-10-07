using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;

namespace Churrasdora.Controllers
{
    public class ProdutoModel
    {
        public string? Nome { get; set; }
        public int? Categoria { get; set; }
        public int? Unidade { get; set; }
        public bool? Alcoolico { get; set; }
        public double? Rendimento { get; set; }
        public decimal? Preco { get; set; }
    }

    public class AtivoModel
    {
        public bool Ativo { get; set; }
    }

    public static class ProdutoValidacao
    {
        public const int LimiteNome = 40;

        // O nome vai parar em HTML e em atributos onclick no app e no painel: esses caracteres abririam brecha de injeção.
        private static readonly char[] CaracteresProibidosNoNome = { '<', '>', '&', '"', '\\', '`' };

        private static readonly CategoriaItem[] CategoriasPermitidas =
        {
            CategoriaItem.Petisco, CategoriaItem.Bebida, CategoriaItem.Molho, CategoriaItem.Tempero, CategoriaItem.Outros
        };

        private static readonly Lazy<HashSet<string>> NomesReservados = new(() =>
        {
            var tiposDeCatalogo = typeof(CategoriaItem).Assembly.GetTypes()
                .Where(t => t.IsEnum && t.Namespace == typeof(CategoriaItem).Namespace
                    && t != typeof(CategoriaItem) && t != typeof(UnidadeProduto) && t != typeof(PublicoProduto));
            var nomes = tiposDeCatalogo.SelectMany(t => Enum.GetNames(t)).Concat(PrecosFallback.Itens.Select(i => i.Nome));
            return nomes.Select(Normalizar).ToHashSet();
        });

        // Sem acento, sem espaço e sem maiúscula: "Pão", "pao" e "PAO" são o mesmo nome.
        public static string Normalizar(string texto)
        {
            var sb = new StringBuilder();
            foreach (var c in texto.Normalize(NormalizationForm.FormD))
            {
                if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark) continue;
                if (char.IsLetterOrDigit(c)) sb.Append(char.ToLowerInvariant(c));
            }
            return sb.ToString();
        }

        // Copia o modelo pro produto, rejeitando valor inválido ou nome repetido (inclusive com itens que já existem na calculadora).
        public static string? Aplicar(ProdutoModel modelo, ProdutoGenerico produto, IEnumerable<ProdutoGenerico> existentes)
        {
            var nome = (modelo.Nome ?? string.Empty).Trim();
            if (nome.Length == 0) return "Informe o nome do produto.";
            if (nome.Length > LimiteNome) return $"O nome pode ter no máximo {LimiteNome} caracteres.";
            if (nome.Any(char.IsControl)) return "O nome contém caracteres inválidos.";
            if (nome.IndexOfAny(CaracteresProibidosNoNome) >= 0) return "O nome não pode ter os caracteres < > & aspas duplas, barra invertida ou crase.";

            var normalizado = Normalizar(nome);
            if (normalizado.Length == 0) return "O nome precisa ter letras ou números.";
            if (NomesReservados.Value.Contains(normalizado)) return "Já existe um item com esse nome na calculadora. Escolha outro nome.";
            if (existentes.Any(p => p.Id != produto.Id && Normalizar(p.Nome) == normalizado)) return "Já existe um produto com esse nome.";

            if (modelo.Categoria is not int categoria || !CategoriasPermitidas.Contains((CategoriaItem)categoria)) return "Categoria inválida.";
            var ehBebida = (CategoriaItem)categoria == CategoriaItem.Bebida;
            if (ehBebida && modelo.Alcoolico == null) return "Informe se a bebida é alcoólica.";
            if (modelo.Unidade is not int unidade || !Enum.IsDefined(typeof(UnidadeProduto), unidade)) return "Unidade inválida.";

            var porPessoa = (UnidadeProduto)unidade is UnidadeProduto.Kg or UnidadeProduto.Litro;
            if (modelo.Rendimento is not double rendimento || double.IsNaN(rendimento) || double.IsInfinity(rendimento)) return "Informe o rendimento.";
            if (porPessoa && (rendimento < 0.001 || rendimento > 20)) return "O consumo por pessoa deve ficar entre 0,001 e 20.";
            if (!porPessoa && (rendimento < 0.1 || rendimento > 1000)) return "O número de pessoas por unidade deve ficar entre 0,1 e 1000.";

            if (modelo.Preco is not decimal preco || preco < 0 || preco > 100000) return "O preço deve ficar entre 0 e 100.000.";

            produto.Nome = nome;
            produto.Categoria = (CategoriaItem)categoria;
            produto.Unidade = (UnidadeProduto)unidade;
            // Quem bebe álcool são os adultos; o resto vale pra todos os convidados.
            produto.Publico = ehBebida && modelo.Alcoolico == true ? PublicoProduto.Adultos : PublicoProduto.Todos;
            produto.Alcoolico = ehBebida && modelo.Alcoolico == true;
            produto.Rendimento = Math.Round(rendimento, 3);
            produto.Preco = Math.Round(preco, 2);
            return null;
        }

        public static object ProjetarAdmin(ProdutoGenerico p) => new
        {
            id = p.Id,
            nome = p.Nome,
            categoria = (int)p.Categoria,
            unidade = (int)p.Unidade,
            publico = (int)p.Publico,
            alcoolico = p.Alcoolico,
            rendimento = p.Rendimento,
            preco = p.Preco,
            ativo = p.Ativo,
            ordem = p.Ordem
        };

        public static object ProjetarUsuario(ProdutoGenerico p) => new
        {
            id = p.Id,
            nome = p.Nome,
            categoria = (int)p.Categoria,
            unidade = (int)p.Unidade
        };
    }
}
