// Filtro do Histórico: puro (sem DOM), testado em tests/historico-filtro.test.js. Carrega antes de app.js.

const MARCAS_DE_ACENTO = new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g');

function normalizarBusca(texto) {
    return String(texto ?? '').normalize('NFD').replace(MARCAS_DE_ACENTO, '').toLowerCase().trim();
}

function diaDoEvento(churras) {
    return /^\d{4}-\d{2}-\d{2}/.test(churras.dataEvento || '') ? churras.dataEvento.slice(0, 10) : null;
}

// A data entra na busca do jeito que aparece no cartão (dd/mm/aaaa).
function dataDoCartao(churras) {
    const dia = diaDoEvento(churras);
    return dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : '';
}

// quando: 'todos' | 'proximos' (hoje em diante e sem data) | 'realizados' (antes de hoje). hojeIso: 'aaaa-mm-dd'.
function filtrarChurrascos(lista, texto, quando, hojeIso) {
    const termos = normalizarBusca(texto).split(/\s+/).filter(Boolean);
    return lista.filter(churras => {
        const dia = diaDoEvento(churras);
        if (quando === 'proximos' && dia && dia < hojeIso) return false;
        if (quando === 'realizados' && !(dia && dia < hojeIso)) return false;
        const alvo = normalizarBusca([churras.nomeEvento, churras.localEvento, dataDoCartao(churras)].join(' '));
        return termos.every(termo => alvo.includes(termo));
    });
}

function textoContadorHistorico(mostrados, total) {
    return `${mostrados} de ${total} ${total === 1 ? 'churrasco' : 'churrascos'}`;
}

function textoNenhumChurrasco(texto, quando) {
    const busca = String(texto ?? '').trim();
    if (busca) return `Nenhum churrasco encontrado para "${busca}".`;
    return quando === 'realizados' ? 'Nenhum churrasco realizado ainda.' : 'Nenhum churrasco próximo.';
}
