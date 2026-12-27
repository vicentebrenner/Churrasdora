const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const area = { value: '' };
const elemento = { hidden: false, textContent: '', innerHTML: '', setAttribute() {} };
const contexto = vm.createContext({
    API_URL: '/api', currentToken: 't', AbortController, setTimeout, clearTimeout, URL,
    location: { origin: 'https://exemplo.test' },
    document: { currentScript: null, addEventListener() {}, getElementById: id => id === 'export-textarea' ? area : elemento },
    opcoesDoConvite: () => ({})
});
for (const arquivo of ['exportacao.js', 'convite.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../wwwroot/src', arquivo), 'utf8'), contexto);
}
const ASSINATURA = vm.runInContext('ASSINATURA_EXPORTACAO', contexto);
const { aplicarLinkNaExportacao, textoSemLinkNaExportacao, prepararEdicaoDaExportacao } = contexto;

const corpo = '🔥 Churrasco 🔥\n\n💰 Total estimado: R$ 10,00\n';
const gerado = `${corpo}\n${ASSINATURA}\n`;

async function desatualizada(base) {
    contexto.fetch = async () => ({ ok: true, json: async () => ({ texto: 'meu texto', base }) });
    await prepararEdicaoDaExportacao({ id: '1' }, gerado);
    return vm.runInContext('exportacaoEdicao.desatualizada', contexto);
}

test('link do convite entra antes da assinatura, sem repetir, e sai sem deixar resto', () => {
    area.value = gerado;
    aplicarLinkNaExportacao('abc');
    aplicarLinkNaExportacao('abc');
    assert.equal(area.value.match(/Confirme sua presença/g).length, 1);
    assert.match(area.value, /Total estimado: R\$ 10,00\n\n✅ Confirme sua presença: \S+abc\n\n🍖 Feito/);
    assert.ok(area.value.endsWith(`${ASSINATURA}\n`));
    assert.equal(textoSemLinkNaExportacao(area.value), gerado);
    aplicarLinkNaExportacao(null);
    assert.equal(area.value, gerado);
});

test('assinatura apagada pela pessoa não volta ao ligar o link', () => {
    area.value = corpo;
    aplicarLinkNaExportacao('abc');
    assert.ok(!area.value.includes(ASSINATURA));
    aplicarLinkNaExportacao(null);
    assert.equal(area.value, corpo);
});

test('texto salvo antes da assinatura não aparece como desatualizado', async () => {
    assert.equal(await desatualizada(corpo.replace('Total estimado:', 'Total estimado total:')), false);
    assert.equal(await desatualizada(gerado), false);
    assert.equal(await desatualizada(corpo.replace('10,00', '20,00')), true);
});
