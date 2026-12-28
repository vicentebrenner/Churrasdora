// Testes do "Repetir churrasco" (wwwroot/src/repetir.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const original = {
    id: 'velho', nomeEvento: 'Fictício', dataEvento: '2026-01-10', localEvento: 'Rua A', latitude: 1, longitude: 2,
    horarioEvento: '12:00', duracaoHoras: 5, valorTotal: 900, dividirConta: true, chavePix: 'x', listaDeCompras: [{ id: 'i' }],
    convidados: { id: 'c', dataCriacao: 'x', homens: 3, mulheres: 2, criancas: 1, naoBebemHomens: 1 },
    configuracao: { id: 'k', dataCriacao: 'x', cortesBovinos: [1, 2], margemExtra: 10, usarHistorico: true }
};

function carregar({ falhaCriar = false, falhaCopiar = false, data = '2027-02-01', marcado = true } = {}) {
    const chamadas = [];
    const elementos = {};
    const el = id => elementos[id] ??= {
        id, value: '', checked: false, validity: { badInput: false }, atributos: {}, setAttribute(n, v) { this.atributos[n] = v; }, focus() {},
        classList: { ativo: false, add() { this.ativo = true; }, remove() { this.ativo = false; } }
    };
    const c = vm.createContext({
        document: { getElementById: el }, hojeEmIso: () => '2026-12-28', currentToken: 't',
        chamarApiChurrasco: async (caminho, metodo, corpo) => {
            chamadas.push([metodo, caminho, JSON.parse(JSON.stringify(corpo))]);
            if (caminho === '' && falhaCriar) throw new Error('limite');
            if (caminho !== '' && falhaCopiar) throw new Error('rede');
            return caminho === '' ? { id: 'novo' } : [];
        },
        medir: nome => chamadas.push(['medir', nome]), reiniciarFiltroHistorico() {}, carregarHistorico() {},
        abrirDetalhes: churras => chamadas.push(['abrir', churras.id]), showToast: (texto, tipo) => chamadas.push(['aviso', tipo])
    });
    vm.runInContext(fs.readFileSync('wwwroot/src/repetir.js', 'utf8'), c);
    c.abrirRepetirChurrasco(original);
    el('repetir-data').value = data;
    el('repetir-convidados').checked = marcado;
    return { c, chamadas, el };
}

test('cria com as mesmas pessoas e itens, data nova e nada do evento antigo', async () => {
    const { c, chamadas, el } = carregar();
    await c.confirmarRepetirChurrasco();
    assert.deepEqual(chamadas[0], ['POST', '', {
        nomeEvento: 'Fictício', dataEvento: '2027-02-01', localEvento: 'Rua A', latitude: 1, longitude: 2, horarioEvento: '12:00', duracaoHoras: 5,
        convidados: { homens: 3, mulheres: 2, criancas: 1, naoBebemHomens: 1 },
        configuracao: { cortesBovinos: [1, 2], margemExtra: 10, usarHistorico: true }
    }]);
    assert.deepEqual(chamadas[1], ['POST', '/novo/convidados/copiar', { de: 'velho' }]);
    assert.deepEqual(chamadas.slice(2), [['medir', 'churrasco_repetido'], ['abrir', 'novo'], ['aviso', 'success']]);
    assert.equal(el('repetir-modal').classList.ativo, false);
});

test('sem data vai nula, e sem a caixa marcada não copia convidados', async () => {
    const { c, chamadas } = carregar({ data: '', marcado: false });
    await c.confirmarRepetirChurrasco();
    assert.equal(chamadas[0][2].dataEvento, null);
    assert.equal(chamadas.some(x => String(x[1]).includes('copiar')), false);
});

test('data passada não envia nada', async () => {
    const { c, chamadas, el } = carregar({ data: '2026-12-27' });
    await c.confirmarRepetirChurrasco();
    assert.equal(chamadas.length, 0);
    assert.equal(el('repetir-erro').hidden, false);
});

test('erro ao criar mantém a janela aberta com a mensagem', async () => {
    const { c, chamadas, el } = carregar({ falhaCriar: true });
    await c.confirmarRepetirChurrasco();
    assert.equal(chamadas.length, 1);
    assert.equal(el('repetir-erro').textContent, 'limite');
    assert.equal(el('repetir-modal').classList.ativo, true);
    assert.equal(el('repetir-confirmar').disabled, false);
});

test('falha só na cópia avisa e abre o churrasco criado', async () => {
    const { c, chamadas } = carregar({ falhaCopiar: true });
    await c.confirmarRepetirChurrasco();
    assert.deepEqual(chamadas.slice(-2), [['abrir', 'novo'], ['aviso', 'error']]);
});
