// Leitura do texto colado no pop-up de adicionar convidados em lote: puro (sem DOM), testado em tests/convidados-lote.test.js. Carrega antes de app.js.

const MARCAS_ACENTO_LOTE = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g');
const TIPOS_DO_LOTE = { homem: 0, mulher: 1, crianca: 2, menino: 2, menina: 2 };
const LIMITE_CITACAO_LOTE = 30;

function citarLinhaDoLote(linha) {
    return linha.length > LIMITE_CITACAO_LOTE ? `${linha.slice(0, LIMITE_CITACAO_LOTE)}...` : linha;
}

function lerLinhaDoLote(linha) {
    if (!/[()]/.test(linha)) return { nome: linha, tipo: null };
    const partes = /^([^()]*)\(([^()]*)\)$/.exec(linha);
    if (!partes) return { erro: `Confira os parênteses em "${citarLinhaDoLote(linha)}".` };
    const nome = partes[1].trim();
    if (!nome) return { erro: `Falta o nome em "${citarLinhaDoLote(linha)}".` };
    const palavra = partes[2].trim().normalize('NFD').replace(MARCAS_ACENTO_LOTE, '').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(TIPOS_DO_LOTE, palavra)) return { erro: `Não entendi o tipo em "${citarLinhaDoLote(linha)}". Use homem, mulher ou criança.` };
    return { nome, tipo: TIPOS_DO_LOTE[palavra] };
}

// Tipo: 0 homem, 1 mulher, 2 criança, null quando a linha não diz (vale o tipo escolhido no pop-up). Com erro, nenhum item é devolvido.
function lerLoteConvidados(texto) {
    const linhas = String(texto ?? '').split(/[\r\n;,]+/)
        .map(linha => linha.replace(/^\s*(?:[-*•–]|\d+\s*[.)–-])\s*/, '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
    const itens = [];
    for (const linha of linhas) {
        const lida = lerLinhaDoLote(linha);
        if (lida.erro) return { itens: [], erro: lida.erro };
        itens.push(lida);
    }
    return { itens, erro: null };
}
