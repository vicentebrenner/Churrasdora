// Regras puras do "Personalizar" do link do convidado (sem DOM), testadas em tests/convite-opcoes.test.js. Carrega antes de convite.js.

// Ordem da lista no painel: primeiro as que já vêm ligadas, depois as opcionais. As chaves são as mesmas do servidor.
const OPCOES_DO_CONVITE = [
    { chave: 'perguntaCarne', padrao: true, icone: 'eco', titulo: 'Perguntar se é vegetariano ou vegano', ajuda: 'Quem marcar não entra na conta da carne.' },
    { chave: 'perguntaAlcool', padrao: true, icone: 'no_drinks', titulo: 'Perguntar se não bebe álcool', ajuda: 'Criança nunca é perguntada: já entra como quem não bebe.' },
    { chave: 'leva', padrao: false, icone: 'shopping_basket', titulo: 'Escolher o que vai levar', ajuda: 'Cada um marca itens da lista de compras.', resumo: 'escolher o que levar' },
    { chave: 'pagamento', padrao: false, icone: 'qr_code_2', titulo: 'Ver quanto pagar e o Pix', ajuda: 'Mostra o valor de cada um, o QR Code e o copia e cola.', resumo: 'ver quanto pagar e o Pix' },
    { chave: 'agenda', padrao: false, icone: 'event', titulo: 'Adicionar à agenda', ajuda: 'Botão para salvar o churrasco no calendário.', resumo: 'adicionar à agenda' }
];

function opcoesDoConvite(bruto) {
    const origem = bruto && typeof bruto === 'object' ? bruto : {};
    const opcoes = {};
    OPCOES_DO_CONVITE.forEach(o => {
        opcoes[o.chave] = typeof origem[o.chave] === 'boolean' ? origem[o.chave] : o.padrao;
    });
    return opcoes;
}

// Frase do cartão "Chamar por link". As perguntas de preferência não entram: fazem parte da presença.
function resumoDoConvite(bruto) {
    const opcoes = opcoesDoConvite(bruto);
    const passos = OPCOES_DO_CONVITE.filter(o => o.resumo && opcoes[o.chave]).map(o => o.resumo);
    if (!passos.length) return 'Os convidados só confirmam a presença.';
    const todos = ['confirmar a presença', ...passos];
    const lista = todos.length === 2 ? todos.join(' e ') : `${todos.slice(0, -1).join(', ')} e ${todos[todos.length - 1]}`;
    return `Os convidados vão ${lista}.`;
}

// O que ainda falta para ligar "Ver quanto pagar e o Pix"; null quando já dá.
function faltaParaPagamento({ dividirConta, temChave }) {
    if (dividirConta !== true) return { motivo: 'dividir', texto: 'Antes, divida a conta entre os convidados na aba Divisão.', acao: 'Ir para a Divisão' };
    if (!temChave) return { motivo: 'chave', texto: 'Antes, cadastre a chave Pix deste churrasco.', acao: 'Adicionar chave Pix' };
    return null;
}
