using System;

namespace Churrasdora.Business.Enums
{
    // O que a página do convidado mostra, por churrasco. Guardado como inteiro (bits) em Resultado.ConviteOpcoes.
    [Flags]
    public enum OpcoesConvite
    {
        Nenhuma = 0,
        PerguntaCarne = 1,
        PerguntaAlcool = 2,
        Leva = 4,
        Pagamento = 8,
        Agenda = 16,
        Padrao = PerguntaCarne | PerguntaAlcool | Agenda
    }
}
