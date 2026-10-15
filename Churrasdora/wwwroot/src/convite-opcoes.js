// Regras puras do "Personalizar" do link do convidado (sem DOM), testadas em tests/convite-opcoes.test.js. Carrega antes de convite.js.

// Ordem e grupos do painel: "perguntas" ficam junto com a presença, "extras" vêm depois. `padrao` é o valor de um link novo. As chaves são as mesmas do servidor.
const OPCOES_DO_CONVITE = [
    { chave: 'perguntaCarne', grupo: 'perguntas', padrao: true, icone: 'eco', titulo: 'Perguntar se é vegetariano', ajuda: 'Fica fora da conta da carne.' },
    { chave: 'perguntaAlcool', grupo: 'perguntas', padrao: true, icone: 'no_drinks', titulo: 'Perguntar sobre álcool', ajuda: 'Criança já entra como quem não bebe.' },
    { chave: 'leva', grupo: 'extras', padrao: false, icone: 'shopping_basket', titulo: 'Escolher o que vai levar', ajuda: 'Cada um marca itens da lista.', resumo: 'escolher o que levar' },
    { chave: 'pagamento', grupo: 'extras', padrao: false, icone: 'qr_code_2', titulo: 'Ver quanto pagar e o Pix', ajuda: 'Valor, QR Code e copia e cola.', resumo: 'ver quanto pagar e o Pix' },
    { chave: 'agenda', grupo: 'extras', padrao: true, icone: 'event', titulo: 'Adicionar à agenda', ajuda: 'Salvar o churrasco no calendário.', resumo: 'adicionar à agenda' }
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
