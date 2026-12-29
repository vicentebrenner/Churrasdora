using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;

namespace Churrasdora.Business.Services
{
    public class DadosConvidado
    {
        public PorcaoConvidado? Porcao { get; set; }
        public string? Nome { get; set; }
        public TipoConvidado Tipo { get; set; }
        public bool NaoBebeAlcool { get; set; }
        public bool NaoComeCarne { get; set; }
        public bool ConfirmouPresenca { get; set; }
        public bool JaPagou { get; set; }
        public bool NaoPaga { get; set; }
        public string? MotivoNaoPaga { get; set; }
        // Nulo = não mexe no que está salvo.
        public bool? PagaManual { get; set; }
        public double? ValorPago { get; set; }
        public double Ajuda { get; set; }
        public List<string>? Leva { get; set; }
        public List<DadosLevaDetalhe>? LevaDetalhes { get; set; }
    }

    public class DadosConvidadosEmLote
    {
        public List<string>? Nomes { get; set; }
        public TipoConvidado Tipo { get; set; }
        // Um tipo por nome, na mesma ordem de Nomes; item nulo usa o Tipo geral.
        public List<TipoConvidado?>? Tipos { get; set; }
        public bool NaoBebeAlcool { get; set; }
        public bool NaoComeCarne { get; set; }
    }

    public class DadosCopiarConvidados
    {
        public Guid De { get; set; }
    }

    public static class ConvidadoNomeadoValidacao
    {
        public const int LimiteNome = 60;
        public const int LimiteConvidados = 300;
        public const int LimiteLeva = 40;

        public static string ChaveDoItem(ItemCompra item) => $"{(int)item.Categoria}|{item.Nome}";

        // Tira controles/quebras de linha e espaços repetidos; devolve null se sobrar nada.
        public static string? NormalizarNome(string? nome)
        {
            if (string.IsNullOrWhiteSpace(nome)) return null;

            var sb = new StringBuilder(nome.Length);
            var espaco = false;
            foreach (var c in nome)
            {
                if (char.IsControl(c) || char.IsWhiteSpace(c))
                {
                    espaco = sb.Length > 0;
                    continue;
                }
                if (espaco) sb.Append(' ');
                espaco = false;
                sb.Append(c);
            }

            var limpo = sb.ToString();
            return limpo.Length == 0 ? null : limpo;
        }

        public static string? ValidarNome(string? nome, out string normalizado)
        {
            normalizado = string.Empty;
            var limpo = NormalizarNome(nome);
            if (limpo == null) return "Informe o nome do convidado.";
            if (limpo.Length > LimiteNome) return $"O nome pode ter no máximo {LimiteNome} caracteres.";
            normalizado = limpo;
            return null;
        }

        public const int LimiteMotivo = 40;

        // Só vale para quem não paga a divisão (cortesia, anfitrião...); vazio vira nulo.
        public static string? ValidarMotivo(bool naoPaga, string? motivo, out string? limpo)
        {
            limpo = null;
            if (!naoPaga) return null;
            var normalizado = NormalizarNome(motivo);
            if (normalizado == null) return null;
            if (normalizado.Length > LimiteMotivo) return $"O motivo pode ter no máximo {LimiteMotivo} caracteres.";
            limpo = normalizado;
            return null;
        }

        public const double LimiteValor = 100000;

        // Valores em reais, de 0 a 100.000, com centavos; sem pagamento não há valor pago.
        public static string? ValidarValores(bool jaPagou, double? valorPago, double ajuda, out double? pago, out double ajudaLimpa)
        {
            pago = null;
            ajudaLimpa = 0;
            bool Valido(double v) => double.IsFinite(v) && v >= 0 && v <= LimiteValor;
            if (!Valido(ajuda) || (valorPago.HasValue && !Valido(valorPago.Value)))
                return "Informe valores entre R$ 0,00 e R$ 100.000,00.";

            ajudaLimpa = Math.Round(ajuda, 2);
            pago = jaPagou && valorPago.HasValue ? Math.Round(valorPago.Value, 2) : null;
            return null;
        }

        public static string? ValidarPorcao(PorcaoConvidado? porcao) =>
            porcao.HasValue && !Enum.IsDefined(porcao.Value) ? "Porção de convidado inválida." : null;

        public static string? ValidarTipo(TipoConvidado tipo) =>
            Enum.IsDefined(tipo) ? null : "Tipo de convidado inválido.";

        // Item que saiu da lista de compras é descartado em silêncio (some do que a pessoa leva); repetidos também.
        public static string? ValidarLeva(List<string>? leva, ISet<string> chavesDosItens, out List<string> limpa)
        {
            limpa = new List<string>();
            if (leva == null || leva.Count == 0) return null;
            if (leva.Count > LimiteLeva) return "Itens demais para uma pessoa levar.";

            limpa = leva.Distinct().Where(chavesDosItens.Contains).ToList();
            return null;
        }

        // Depois de editar o churrasco a lista de compras muda: fica só o que ainda existe.
        public static List<string> ManterExistentes(IEnumerable<string> leva, ISet<string> chavesDosItens) =>
            leva.Where(chavesDosItens.Contains).ToList();
    }
}
