using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;

namespace Churrasdora.Business.Services
{
    public static class ConvidadoNomeadoDto
    {
        // Criança não bebe álcool: a marca vale sempre, mesmo que o cliente não mande (ou mande desligada).
        public static bool NaoBebe(TipoConvidado tipo, bool marcado) => tipo == TipoConvidado.Crianca || marcado;

        public static object De(ConvidadoNomeado c) => new
        {
            id = c.Id,
            nome = c.Nome,
            tipo = (int)c.Tipo,
            porcao = (int)c.Porcao,
            naoBebeAlcool = NaoBebe(c.Tipo, c.NaoBebeAlcool),
            naoComeCarne = c.NaoComeCarne,
            confirmouPresenca = c.ConfirmouPresenca,
            jaPagou = c.JaPagou,
            naoPaga = c.NaoPaga,
            motivoNaoPaga = c.MotivoNaoPaga,
            pagaManual = c.PagaManual,
            valorPago = c.ValorPago,
            ajuda = c.Ajuda,
            leva = c.Leva,
            levaDetalhes = LevaDetalhes.Dto(c.LevaDetalhes)
        };
    }
}
