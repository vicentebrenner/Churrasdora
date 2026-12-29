using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Serialization;
using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Models
{
    public class Resultado : Base
    {
        public string NomeEvento { get; set; } = string.Empty;
        public string? LocalEvento { get; set; }

        // Ponto marcado no mapa (opcional; os dois juntos ou nenhum).
        public double? Latitude { get; set; }
        public double? Longitude { get; set; }
        public string? DataEvento { get; set; }
        public bool IsNoite { get; set; } = false;
        public string? HorarioEvento { get; set; }
        public int? DuracaoHoras { get; set; }

        // Acréscimo (em %) nas bebidas por causa do calor previsto quando o churrasco foi calculado; 0 = nenhum.
        public int AjusteCalorPercentual { get; set; }
        public int? TemperaturaNoCalculo { get; set; }

        // Mensagem de exportação do evento editada pelo dono e o texto original gerado quando ele editou (para avisar se o churrasco mudou depois).
        // Ficam fora do JSON: só o endpoint texto-evento devolve.
        [JsonIgnore]
        public string? TextoEventoEditado { get; set; }

        [JsonIgnore]
        public string? TextoEventoBase { get; set; }

        // O dono liberou o QR Code do Pix na página pública do convidado.
        public bool PixPublico { get; set; }

        // Nulo = o dono ainda não respondeu "dividir a conta ou pagar sozinho".
        public bool? DividirConta { get; set; }
        public bool CobrarCriancas { get; set; }

        // Quantas pessoas pagam, escolhido pelo dono (ex.: um por família). Nulo = todos os que pagam, calculado pelos convidados.
        public int? PagantesManual { get; set; }

        // Nulo = vale a chave padrão da conta.
        public string? ChavePix { get; set; }

        // Nulo = sem link para os convidados. Fica fora do JSON: só os endpoints do convite devolvem o token.
        [JsonIgnore]
        public string? LinkConvidadoToken { get; set; }

        // O que a página do convidado mostra (bits de OpcoesConvite). Fica fora do JSON: só os endpoints do convite devolvem.
        [JsonIgnore]
        public OpcoesConvite ConviteOpcoes { get; set; } = OpcoesConvite.Padrao;

        [JsonIgnore]
        public string? PrazoConvite { get; set; }

        public double TotalCarneKg => ListaDeCompras?
            .Where(item => item.Categoria == CategoriaItem.CarneBovina
                || item.Categoria == CategoriaItem.CarneFrango
                || item.Categoria == CategoriaItem.CarneSuina
                || item.Categoria == CategoriaItem.CarneCordeiro)
            .Sum(ConverterParaKg) ?? 0;

        public double ValorTotal => ListaDeCompras?.Sum(item => item.ValorAproximado) ?? 0;

        [System.ComponentModel.DataAnnotations.Schema.NotMapped]
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public string? MeuPapel { get; set; }

        public string? UsuarioId { get; set; }
        [JsonIgnore]
        public Usuario? Usuario { get; set; }

        public Guid ConfiguracaoId { get; set; }
        public Configuracao Configuracao { get; set; }

        public Guid ConvidadosId { get; set; }
        public Convidados Convidados { get; set; }

        public List<ItemCompra> ListaDeCompras { get; set; } = new List<ItemCompra>();

        // Duplica PesoMedioFrangoInteiroKg/PesoMedioLeitaoKg de CalculadoraService -- manter em
        // sincronia se mudar lá.
        private const double PesoMedioFrangoInteiroKg = 1.8;
        private const double PesoMedioLeitaoKg = 7.0;

        // ItemCompra.Nome guarda o nome de EXIBIÇÃO ("Frango Inteiro"), não o do enum.
        public static double? PesoUnidadeKg(string nomeItem) => nomeItem switch
        {
            "Frango Inteiro" or "FrangoInteiro" => PesoMedioFrangoInteiroKg,
            "Leitão" or "Leitao" => PesoMedioLeitaoKg,
            _ => null
        };

        private static double ConverterParaKg(ItemCompra item)
        {
            if (item.UnidadeMedida == "kg") return item.Quantidade;
            var pesoUnidade = PesoUnidadeKg(item.Nome);
            return pesoUnidade.HasValue ? item.Quantidade * pesoUnidade.Value : 0;
        }
    }
}
