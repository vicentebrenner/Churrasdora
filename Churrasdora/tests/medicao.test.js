// Testes da medição de uso (wwwroot/src/medicao.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function carregar({ visitante = false, editando = null, consentimento = null, comGtag = true } = {}) {
    const eventos = [];
    const c = vm.createContext({
        modoVisitante: visitante, churrascoEditandoId: editando,
        localStorage: { getItem: () => consentimento },
        document: { addEventListener() {} },
        window: comGtag ? { gtag: (...args) => eventos.push(JSON.parse(JSON.stringify(args))) } : {}
    });
    vm.runInContext(fs.readFileSync('wwwroot/src/medicao.js', 'utf8'), c);
    return { c, eventos };
}

test('início é medido uma vez por cálculo e volta a valer depois do fim', () => {
    const { c, eventos } = carregar();
    c.medirInicioDoCalculo();
    c.medirInicioDoCalculo();
    c.medirFimDoCalculo();
    c.medirInicioDoCalculo();
    assert.deepEqual(eventos.map(e => e[1]), ['calculo_iniciado', 'calculo_concluido', 'calculo_iniciado']);
    assert.deepEqual(eventos[0], ['event', 'calculo_iniciado', { modo: 'com_conta' }]);
});

test('sem conta leva de onde a pessoa veio', () => {
    const { c, eventos } = carregar({ visitante: true });
    vm.runInContext("origemVisitante = 'convite'", c);
    c.medirInicioDoCalculo();
    assert.deepEqual(eventos[0][2], { modo: 'sem_conta', origem: 'convite' });
});

test('edição não conta como cálculo novo', () => {
    const { c, eventos } = carregar({ editando: 'x' });
    c.medirInicioDoCalculo();
    assert.equal(eventos.length, 0);
});

test('quem recusou os cookies não é medido, e sem Analytics nada quebra', () => {
    const recusou = carregar({ consentimento: 'recusado' });
    recusou.c.medir('conta_criada');
    assert.equal(recusou.eventos.length, 0);
    assert.doesNotThrow(() => carregar({ comGtag: false }).c.medir('conta_criada'));
});

test('a página do convidado, que tem o token do convite, continua sem Analytics', () => {
    const html = fs.readFileSync('wwwroot/convidado.html', 'utf8');
    assert.doesNotMatch(html, /consent\.js|medicao\.js|googletagmanager/);
});
