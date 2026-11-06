const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const contexto = vm.createContext({});
vm.runInContext(fs.readFileSync('wwwroot/src/como-foi.js', 'utf8'), contexto);
const { churrascoRealizado: realizado, resumoComoFoi: resumo } = contexto;

test('como foi: hoje antes, no fim e depois da duração padrão em UTC-3', () => {
    assert.equal(realizado('2026-11-03', '12:00', null, '2026-11-03T18:59:59Z'), false);
    assert.equal(realizado('2026-11-03', '12:00', null, '2026-11-03T19:00:00Z'), true);
    assert.equal(realizado('2026-11-03', '12:00', 2, '2026-11-03T17:00:01Z'), true);
});
test('como foi: passado, futuro, sem data e sem horário', () => {
    assert.equal(realizado('2026-11-02', null, null, '2026-11-03T03:00:00Z'), true);
    assert.equal(realizado('2026-11-04', '00:00', 1, '2026-11-03T23:00:00Z'), false);
    assert.equal(realizado(null, '12:00', 4, '2026-11-03T22:00:00Z'), false);
    assert.equal(realizado('2026-11-03', null, 4, '2026-11-04T02:59:59Z'), false);
    assert.equal(realizado('2026-11-03', null, 4, '2026-11-04T03:00:00Z'), true);
});
test('como foi: duração que cruza meia-noite segue a regra de data anterior', () => {
    assert.equal(realizado('2026-11-03', '23:00', 4, '2026-11-04T03:00:00Z'), true);
});
test('resumo vazio e avulsos ignorados', () => {
    assert.equal(resumo([]).total, 0);
    assert.equal(resumo([{ avulso: true, quantidade: 1, valorAproximado: 200, quantidadeSobra: 1 }]).planejado, 0);
});
const itens = [
    { categoria: 0, quantidade: 10, unidadeMedida: 'kg', valorAproximado: 100, quantidadeComprada: 5, quantidadeSobra: 2 },
    { categoria: 1, quantidade: 5, unidadeMedida: 'kg', valorAproximado: 50, comprado: true, quantidadeSobra: 0 },
    { categoria: 5, quantidade: 10, unidadeMedida: 'l', valorAproximado: 40, comprado: true, faltou: true }
];
test('resumo de três itens confere valores e quantidades à mão', () => {
    const r = resumo(itens);
    assert.equal(r.planejado, 190);
    assert.equal(r.comprado, 140);
    assert.equal(r.sobrou, 20);
    assert.equal(r.faltou, 1);
    assert.equal(r.respondidos, 3);
    assert.equal(r.carnes.quantidades.planejado, 15);
    assert.equal(r.carnes.quantidades.comprado, 10);
    assert.equal(r.carnes.quantidades.sobrou, 2);
    assert.equal(r.bebidas.unidade, 'l');
});
test('resumo parcial não conta ausência como resposta e unidade mista usa valor', () => {
    const r = resumo([{ ...itens[0], quantidadeSobra: null }, { ...itens[1], unidadeMedida: 'unidade' }]);
    assert.equal(r.respondidos, 1);
    assert.equal(r.total, 2);
    assert.equal(r.carnes.quantidades, undefined);
});

test('aviso de histórico: vazio, redução e aumento', () => {
    assert.equal(contexto.textoAjusteHistorico({}), '');
    assert.equal(contexto.textoAjusteHistorico({ carnes: { percentual: -15, baseadoEm: 3 }, bebidas: { percentual: -10, baseadoEm: 3 } }), 'carnes −15% e bebidas −10%, com base em 3 churrascos.');
    assert.equal(contexto.textoAjusteHistorico({ petiscos: { percentual: 10, baseadoEm: 2 } }), 'petiscos +10%, com base em 2 churrascos.');
});
test('aviso de histórico não atribui a todos os grupos uma base diferente', () => {
    assert.equal(contexto.textoAjusteHistorico({ carnes: { percentual: -20, baseadoEm: 5 }, bebidas: { percentual: 5, baseadoEm: 2 } }), 'carnes −20% (com base em 5 churrascos) e bebidas +5% (com base em 2 churrascos).');
    assert.equal(contexto.textoAjusteHistorico({ carnes: { percentual: -15, baseadoEm: 1 } }), '');
});

test('explicação do histórico: quanto comprar a menos ou a mais e por quê', () => {
    assert.equal(contexto.explicacaoAjusteHistorico({}), '');
    assert.equal(contexto.explicacaoAjusteHistorico({ carnes: { percentual: -1, baseadoEm: 1 } }), '');
    assert.equal(contexto.explicacaoAjusteHistorico({ carnes: { percentual: -15, baseadoEm: 4 } }), 'Com base no seu histórico, recomendamos comprar 15% menos de carnes: sobrou nos seus últimos 4 churrascos.');
    assert.equal(contexto.explicacaoAjusteHistorico({ carnes: { percentual: 10, baseadoEm: 3 } }), 'Com base no seu histórico, recomendamos comprar 10% mais de carnes: faltou nos seus últimos 3 churrascos.');
    assert.equal(contexto.explicacaoAjusteHistorico({ carnes: { percentual: -15, baseadoEm: 3 }, bebidas: { percentual: -10, baseadoEm: 3 } }), 'Com base no seu histórico, recomendamos comprar 15% menos de carnes e 10% menos de bebidas: sobrou nos seus últimos 3 churrascos.');
    assert.equal(contexto.explicacaoAjusteHistorico({ carnes: { percentual: -20, baseadoEm: 5 }, bebidas: { percentual: 5, baseadoEm: 2 } }), 'Com base no seu histórico, recomendamos comprar 20% menos de carnes e 5% mais de bebidas, com base nos seus churrascos anteriores.');
});
