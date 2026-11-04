const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function ambiente() {
    const valores = new Map();
    const localStorage = {
        getItem: k => valores.get(k) ?? null,
        setItem: (k, v) => valores.set(k, v),
        removeItem: k => valores.delete(k)
    };
    const token = dono => 'a.' + Buffer.from(JSON.stringify({ sub: dono })).toString('base64url') + '.b';
    const contexto = vm.createContext({
        localStorage, atob, navigator: { locks: { request: (nome, opcoes, fn) => Promise.resolve(fn ? fn({}) : opcoes({})) } }
    });
    vm.runInContext(fs.readFileSync('wwwroot/src/offline.js', 'utf8'), contexto);
    const offline = vm.runInContext('OfflineChecklist', contexto);
    localStorage.setItem('churras_token', token('conta-1'));
    return { offline, localStorage, token };
}
const puro = valor => JSON.parse(JSON.stringify(valor));

test('fila coalesce por churrasco e item, mantendo a ordem da última marca', () => {
    const { offline } = ambiente();
    let dados = offline.coalescer(offline.novo('conta-1'), 'A', ['1', '2'], true, 1);
    dados = offline.coalescer(dados, 'B', ['1'], false, 2);
    dados = offline.coalescer(dados, 'A', ['1'], false, 3);
    assert.deepEqual(puro(dados.fila.map(m => [m.churrascoId, m.id, m.comprado, m.ordem])),
        [['A', '2', true, 2], ['B', '1', false, 3], ['A', '1', false, 4]]);
    assert.equal(offline.lote(dados.fila).length, 1);
});

test('limites de fila, tamanho de lote e armazenamento cheio não apagam as marcas anteriores', async () => {
    const { offline, localStorage } = ambiente();
    const ids = Array.from({ length: 2000 }, (_, i) => String(i));
    assert.equal(await offline.alterar('conta-1', d => offline.coalescer(d, 'A', ids, true, Date.now())), true);
    assert.equal(offline.lote(offline.ler('conta-1').fila).length, 500);
    assert.equal(await offline.alterar('conta-1', d => offline.coalescer(d, 'A', ['extra'], true, Date.now())), false);
    localStorage.setItem = () => { throw Error('Armazenamento cheio'); };
    assert.equal(await offline.alterar('conta-1', d => offline.coalescer(d, 'A', ['0'], false, Date.now())), false);
    assert.equal(offline.ler('conta-1').fila[0].comprado, true);
});

test('cópia aplica a fila do dono e confirmação antiga não retira a marca mais recente', async () => {
    const { offline } = ambiente();
    const lista = { id: 'A', nomeEvento: 'Evento', chavePix: 'não guardar', listaDeCompras: [{ id: '1', quantidade: 3, comprado: false }] };
    await offline.guardarLista('conta-1', lista);
    const agora = Date.now();
    await offline.alterar('conta-1', d => offline.coalescer(d, 'A', ['1'], true, agora));
    const antigas = offline.ler('conta-1').fila;
    assert.equal(offline.copiar(offline.ler('conta-1'), 'A').listaDeCompras[0].quantidadeComprada, 3);
    assert.equal(offline.copiar(offline.ler('conta-1'), 'A').chavePix, undefined);
    assert.equal(offline.copiar(offline.ler('conta-2'), 'A'), null);
    await offline.alterar('conta-1', d => offline.coalescer(d, 'A', ['1'], false, agora + 1));
    await offline.alterar('conta-1', d => offline.confirmar(d, antigas, false));
    assert.equal(offline.ler('conta-1').fila[0].comprado, false);
    assert.equal(offline.copiar(offline.ler('conta-1'), 'A').listaDeCompras[0].comprado, false);
});

test('401 reserva só a fila por 30 dias para o mesmo ID, troca e logout limpam', async () => {
    const { offline, localStorage, token } = ambiente();
    const agora = Date.now();
    await offline.guardarLista('conta-1', { id: 'A', listaDeCompras: [] });
    await offline.alterar('conta-1', d => offline.coalescer(d, 'A', ['1'], true, agora));
    await offline.encerrar('conta-1', true);
    assert.equal(offline.ler('conta-1').fila.length, 1);
    assert.equal(offline.ler('conta-1').listas.length, 0);
    assert.equal(offline.ler('conta-1', agora + 30 * 86400000).fila.length, 0);
    assert.equal(offline.ler('conta-2').fila.length, 0);
    localStorage.setItem('churras_token', token('conta-2'));
    await offline.alterar('conta-2', d => d);
    assert.equal(offline.ler('conta-1').fila.length, 0);
    await offline.encerrar('conta-2', false);
    assert.equal(localStorage.getItem(offline.CHAVE), null);
});

test('cópia compartilhada conserva o papel e omite dados de acerto', async () => {
    const { offline } = ambiente();
    await offline.guardarLista('conta-1', {
        id: 'A', meuPapel: 'editor', donoPrimeiroNome: 'Ana', chavePix: 'privada',
        listaDeCompras: [{ id: '1', nome: 'Pão', quantidade: 3, quantidadeSobra: 2, faltou: false }]
    });
    const lista = offline.copiar(offline.ler('conta-1'), 'A');
    assert.equal(lista.meuPapel, 'editor');
    assert.equal(lista.donoPrimeiroNome, 'Ana');
    assert.equal(lista.chavePix, undefined);
    assert.equal(lista.listaDeCompras[0].quantidadeSobra, undefined);
    assert.equal(lista.listaDeCompras[0].quantidade, 3);
});

test('perder acesso retira a cópia e todas as marcas do mesmo churrasco', () => {
    const { offline } = ambiente();
    const d = { ...offline.novo('conta-1'), compartilhados: [{ id: 'A' }, { id: 'B' }], listas: [{ id: 'A' }, { id: 'B' }] };
    const a = offline.coalescer(d, 'A', ['1', '2'], true, Date.now());
    const b = offline.coalescer(a, 'B', ['3'], false, Date.now());
    const atual = offline.confirmar(b, b.fila.slice(0, 1), true);
    assert.deepEqual(puro(atual.listas.map(c => c.id)), ['B']);
    assert.deepEqual(puro(atual.compartilhados.map(c => c.id)), ['B']);
    assert.deepEqual(puro(atual.fila.map(m => m.id)), ['3']);
});
