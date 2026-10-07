using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;

namespace Churrasdora.Business.Services
{
    public record ItemAnterior(
        string Nome,
        CategoriaItem Categoria,
        string UnidadeMedida,
        double Quantidade,
        double ValorAproximado,
        bool Comprado,
        double QuantidadeComprada,
        bool AjustadoPeloUsuario,
        bool QuantidadeAjustadaPeloUsuario,
        double? QuantidadeOriginal);

    // Editar o churrasco recria a lista de compras; isto devolve ao item novo o que o usuário já tinha feito no antigo.
    public static class ChecklistEdicao
    {
        private const double Tolerancia = 1e-6;

        private static readonly Regex TamanhoDaEmbalagem = new(@"\bde\s+(\d+(?:[.,]\d+)?)\s*(ml|l|g|kg)\b", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        public static List<ItemAnterior> Capturar(IEnumerable<ItemCompra> itens) =>
            itens.Select(i => new ItemAnterior(
                i.Nome, i.Categoria, i.UnidadeMedida, i.Quantidade, i.ValorAproximado, i.Comprado,
                i.QuantidadeComprada, i.AjustadoPeloUsuario, i.QuantidadeAjustadaPeloUsuario, i.QuantidadeOriginal)).ToList();

        // Tirar um item da lista também tira da seleção, pra tela de editar mostrar ele desmarcado.
        // Produto genérico não está nessas listas (ver ResultadoRepository.RemoverItemCompraAsync).
        public static void DesmarcarNaConfiguracao(Configuracao config, ItemCompra item)
        {
            bool Bate<T>(T valor) where T : struct, Enum => CalculadoraService.ObterNomeExibicao(valor.ToString()) == item.Nome;

            switch (item.Categoria)
            {
                case CategoriaItem.CarneBovina: config.CortesBovinos = config.CortesBovinos.Where(v => !Bate(v)).ToList(); break;
                case CategoriaItem.CarneSuina: config.CortesSuinos = config.CortesSuinos.Where(v => !Bate(v)).ToList(); break;
                case CategoriaItem.CarneFrango: config.CortesFrango = config.CortesFrango.Where(v => !Bate(v)).ToList(); break;
                case CategoriaItem.CarneCordeiro: config.CortesCordeiro = config.CortesCordeiro.Where(v => !Bate(v)).ToList(); break;
                case CategoriaItem.Petisco: config.Petiscos = config.Petiscos.Where(v => !Bate(v)).ToList(); break;
                case CategoriaItem.Bebida: config.Bebidas = config.Bebidas.Where(v => !Bate(v)).ToList(); break;
                case CategoriaItem.Molho: config.Molhos = config.Molhos.Where(v => !Bate(v)).ToList(); break;
                case CategoriaItem.Tempero: config.Temperos = config.Temperos.Where(v => !Bate(v)).ToList(); break;
                case CategoriaItem.Outros:
                    if (item.Nome == "Carvão") config.CalcularCarvao = false;
                    else config.ItensExtras = config.ItensExtras.Where(v => !Bate(v)).ToList();
                    break;
            }
        }

        // Item que o usuário tirou da lista continua fora depois de editar, enquanto ele seguir selecionado. Se a edição
        // desmarca o item, ele sai da lista de removidos e pode voltar numa edição futura. Devolve a lista de removidos atualizada.
        public static List<string> DescartarRemovidos(IEnumerable<string> removidos, ICollection<ItemCompra> novos)
        {
            var chaves = removidos.ToHashSet();
            var mantidos = new List<string>();

            foreach (var item in novos.ToList())
            {
                var chave = Resultado.ChaveDoItem(item);
                if (!chaves.Contains(chave)) continue;

                mantidos.Add(chave);
                novos.Remove(item);
            }

            return mantidos;
        }

        // O item é o mesmo se tiver nome e categoria iguais. Se a embalagem mudou (garrafa de 500ml virou de 2L, saco de
        // 3kg virou de 5kg) a compra é convertida pelo tamanho; sem tamanho conhecido nos dois lados, o item vale como novo.
        public static void Aplicar(IEnumerable<ItemAnterior> anteriores, IEnumerable<ItemCompra> novos)
        {
            var porNome = anteriores
                .GroupBy(a => (a.Nome, a.Categoria))
                .ToDictionary(g => g.Key, g => g.ToList());

            foreach (var item in novos)
            {
                item.QuantidadeOriginal = item.Quantidade;
                item.ValorOriginal = item.ValorAproximado;

                if (!porNome.TryGetValue((item.Nome, item.Categoria), out var candidatos)) continue;

                double comprada;
                var mesmaUnidade = candidatos.FirstOrDefault(a => a.UnidadeMedida == item.UnidadeMedida);
                if (mesmaUnidade != null)
                {
                    ReaplicarAjustes(mesmaUnidade, item);
                    comprada = QuantidadeCompradaDe(mesmaUnidade);
                }
                else
                {
                    var tamanhoNovo = TamanhoDaUnidade(item.UnidadeMedida);
                    if (tamanhoNovo == null) continue;

                    var convertivel = candidatos.FirstOrDefault(a => TamanhoDaUnidade(a.UnidadeMedida) is { } t && t.Tipo == tamanhoNovo.Value.Tipo);
                    if (convertivel == null) continue;

                    var tamanhoAntigo = TamanhoDaUnidade(convertivel.UnidadeMedida)!.Value;
                    comprada = QuantidadeCompradaDe(convertivel) * tamanhoAntigo.Tamanho / tamanhoNovo.Value.Tamanho;
                }

                if (comprada <= 0) continue;

                item.QuantidadeComprada = comprada;
                item.Comprado = comprada >= item.Quantidade - Tolerancia;
            }
        }

        private static double QuantidadeCompradaDe(ItemAnterior anterior) =>
            anterior.QuantidadeComprada > 0 ? anterior.QuantidadeComprada : (anterior.Comprado ? anterior.Quantidade : 0);

        private static void ReaplicarAjustes(ItemAnterior antigo, ItemCompra item)
        {
            double valorUnitarioCalculado = item.Quantidade > 0 ? item.ValorAproximado / item.Quantidade : 0;
            double? valorUnitarioAjustado = antigo.AjustadoPeloUsuario && antigo.Quantidade > 0
                ? antigo.ValorAproximado / antigo.Quantidade
                : (double?)null;

            // O ajuste de quantidade só sobrevive se a quantidade calculada não mudou.
            bool manterQuantidade = antigo.QuantidadeAjustadaPeloUsuario
                && antigo.QuantidadeOriginal.HasValue
                && Math.Abs(item.Quantidade - antigo.QuantidadeOriginal.Value) < Tolerancia;

            if (manterQuantidade)
            {
                item.Quantidade = antigo.Quantidade;
                item.QuantidadeAjustadaPeloUsuario = true;
            }

            if (valorUnitarioAjustado.HasValue) item.AjustadoPeloUsuario = true;

            if (manterQuantidade || valorUnitarioAjustado.HasValue)
                item.ValorAproximado = (valorUnitarioAjustado ?? valorUnitarioCalculado) * item.Quantidade;
        }

        // Tipo 'v' = volume (em ml), 'p' = peso (em g). Ex: "garrafa de 2L" -> ('v', 2000).
        private static (char Tipo, double Tamanho)? TamanhoDaUnidade(string unidade)
        {
            var m = TamanhoDaEmbalagem.Match(unidade ?? string.Empty);
            if (!m.Success) return null;

            var valor = double.Parse(m.Groups[1].Value.Replace(',', '.'), CultureInfo.InvariantCulture);
            return m.Groups[2].Value.ToLowerInvariant() switch
            {
                "ml" => ('v', valor),
                "l" => ('v', valor * 1000),
                "g" => ('p', valor),
                "kg" => ('p', valor * 1000),
                _ => null
            };
        }
    }
}
