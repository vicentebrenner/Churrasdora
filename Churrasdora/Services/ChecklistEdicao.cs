using System;
using System.Collections.Generic;
using System.Linq;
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

        public static List<ItemAnterior> Capturar(IEnumerable<ItemCompra> itens) =>
            itens.Select(i => new ItemAnterior(
                i.Nome, i.Categoria, i.UnidadeMedida, i.Quantidade, i.ValorAproximado, i.Comprado,
                i.QuantidadeComprada, i.AjustadoPeloUsuario, i.QuantidadeAjustadaPeloUsuario, i.QuantidadeOriginal)).ToList();

        // O item é o mesmo se tiver nome, categoria e unidade iguais (carvão de 3 kg e de 5 kg não se misturam).
        public static void Aplicar(IEnumerable<ItemAnterior> anteriores, IEnumerable<ItemCompra> novos)
        {
            var porChave = new Dictionary<(string Nome, CategoriaItem Categoria, string Unidade), ItemAnterior>();
            foreach (var anterior in anteriores)
                porChave.TryAdd((anterior.Nome, anterior.Categoria, anterior.UnidadeMedida), anterior);

            foreach (var item in novos)
            {
                item.QuantidadeOriginal = item.Quantidade;
                item.ValorOriginal = item.ValorAproximado;

                if (!porChave.TryGetValue((item.Nome, item.Categoria, item.UnidadeMedida), out var antigo)) continue;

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

                double comprada = antigo.Comprado ? antigo.Quantidade : antigo.QuantidadeComprada;
                if (comprada <= 0) continue;

                if (comprada >= item.Quantidade - Tolerancia)
                {
                    item.Comprado = true;
                    item.QuantidadeComprada = item.Quantidade;
                }
                else
                {
                    item.QuantidadeComprada = comprada;
                }
            }
        }
    }
}
