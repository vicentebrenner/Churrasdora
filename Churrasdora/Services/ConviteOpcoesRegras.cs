using Churrasdora.Business.Enums;

namespace Churrasdora.Business.Services
{
    public static class ConviteOpcoesRegras
    {
        public static bool Tem(OpcoesConvite opcoes, OpcoesConvite opcao) => (opcoes & opcao) == opcao;

        // Valor nulo mantém a opção como está.
        public static OpcoesConvite Definir(OpcoesConvite atual, OpcoesConvite opcao, bool? ligada) =>
            !ligada.HasValue ? atual : ligada.Value ? atual | opcao : atual & ~opcao;

        // O pagamento só vale com a divisão da conta ligada; sem ela a página do convidado não tem o que mostrar.
        public static bool PagamentoAtivo(OpcoesConvite opcoes, bool? dividirConta) =>
            Tem(opcoes, OpcoesConvite.Pagamento) && dividirConta == true;

        public static object DtoDoDono(OpcoesConvite o) => new
        {
            perguntaCarne = Tem(o, OpcoesConvite.PerguntaCarne),
            perguntaAlcool = Tem(o, OpcoesConvite.PerguntaAlcool),
            leva = Tem(o, OpcoesConvite.Leva),
            pagamento = Tem(o, OpcoesConvite.Pagamento),
            agenda = Tem(o, OpcoesConvite.Agenda)
        };

        public static object DtoPublico(OpcoesConvite o, bool? dividirConta) => new
        {
            perguntaCarne = Tem(o, OpcoesConvite.PerguntaCarne),
            perguntaAlcool = Tem(o, OpcoesConvite.PerguntaAlcool),
            leva = Tem(o, OpcoesConvite.Leva),
            pagamento = PagamentoAtivo(o, dividirConta),
            agenda = Tem(o, OpcoesConvite.Agenda)
        };
    }
}
