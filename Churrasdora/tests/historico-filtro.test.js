// Testes do filtro do Histórico (wwwroot/src/historico-filtro.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'historico-filtro.js'), 'utf8'), contexto);
const { filtrarChurrascos, ordenarChurrascos, quandoValidoDoHistorico, textoContadorHistorico, textoNenhumChurrasco } =
    vm.runInContext('({ filtrarChurrascos, ordenarChurrascos, quandoValidoDoHistorico, textoContadorHistorico, textoNenhumChurrasco })', contexto);

const HOJE = '2026-10-13';
const lista = [
    { id: 1, nomeEvento: 'Aniversário da Ana', localEvento: 'Casa da Ana, Montenegro', dataEvento: '2026-12-25' },
    { id: 2, nomeEvento: 'Churrasco do Zé', localEvento: null, dataEvento: '2026-10-13' },
    { id: 3, nomeEvento: 'Final do campeonato', localEvento: 'Clube Aliança', dataEvento: '2026-09-01' },
    { id: 4, nomeEvento: 'Sem data ainda', localEvento: null, dataEvento: null },
    { id: 5, nomeEvento: 'AMIGO SECRETO', localEvento: 'Escritório', dataEvento: '2025-12-20' }
];
const ids = r => Array.from(r, c => c.id);
const filtrar = (texto, quando = 'todos') => ids(filtrarChurrascos(lista, texto, quando, HOJE));

test('busca vazia ou só espaços devolve todos', () => {
    assert.deepEqual(filtrar(''), [1, 2, 3, 4, 5]);
    assert.deepEqual(filtrar('   '), [1, 2, 3, 4, 5]);
});

test('busca pelo nome sem diferenciar maiúsculas', () => {
    assert.deepEqual(filtrar('amigo'), [5]);
    assert.deepEqual(filtrar('AMIGO secreto'), [5]);
});

test('busca sem diferenciar acentos nos dois sentidos', () => {
    assert.deepEqual(filtrar('ze'), [2]);
    assert.deepEqual(filtrar('aniversario'), [1]);
    assert.deepEqual(filtrar('Zé'), [2]);
    assert.deepEqual(filtrar('alianca'), [3]);
});

test('busca no local', () => {
    assert.deepEqual(filtrar('montenegro'), [1]);
    assert.deepEqual(filtrar('clube'), [3]);
});

test('busca pela data como aparece no cartão, inteira ou parcial', () => {
    assert.deepEqual(filtrar('25/12/2026'), [1]);
    assert.deepEqual(filtrar('25/12'), [1]);
    assert.deepEqual(filtrar('/12/'), [1, 5]);
    assert.deepEqual(filtrar('2025'), [5]);
});

test('várias palavras: todas precisam bater (em nome, local ou data)', () => {
    assert.deepEqual(filtrar('ana montenegro'), [1]);
    assert.deepEqual(filtrar('ana clube'), []);
    assert.deepEqual(filtrar('zé 13/10'), [2]);
});

test('nada encontrado devolve lista vazia', () => {
    assert.deepEqual(filtrar('xyz'), []);
});

test('Próximos: hoje em diante e os sem data', () => {
    assert.deepEqual(filtrar('', 'proximos'), [1, 2, 4]);
});

test('Realizados: só datas antes de hoje (hoje e sem data ficam de fora)', () => {
    assert.deepEqual(filtrar('', 'realizados'), [3, 5]);
});

test('atalho e busca juntos', () => {
    assert.deepEqual(filtrar('ana', 'proximos'), [1]);
    assert.deepEqual(filtrar('ana', 'realizados'), []);
});

test('lista vazia e texto nulo não quebram', () => {
    assert.deepEqual(ids(filtrarChurrascos([], 'a', 'todos', HOJE)), []);
    assert.deepEqual(filtrar(null), [1, 2, 3, 4, 5]);
    assert.deepEqual(filtrar(undefined), [1, 2, 3, 4, 5]);
});

test('o filtro não altera a lista original', () => {
    const copia = JSON.stringify(lista);
    filtrarChurrascos(lista, 'ze', 'proximos', HOJE);
    assert.equal(JSON.stringify(lista), copia);
});

test('contador: singular e plural', () => {
    assert.equal(textoContadorHistorico(1, 1), '1 de 1 churrasco');
    assert.equal(textoContadorHistorico(3, 12), '3 de 12 churrascos');
    assert.equal(textoContadorHistorico(0, 12), '0 de 12 churrascos');
});

test('mensagem de vazio: com busca cita o que foi digitado', () => {
    assert.equal(textoNenhumChurrasco('xyz', 'todos'), 'Nenhum churrasco encontrado para "xyz".');
});

test('mensagem de vazio: busca com espaços nas pontas é aparada', () => {
    assert.equal(textoNenhumChurrasco('  xyz  ', 'todos'), 'Nenhum churrasco encontrado para "xyz".');
});

test('mensagem de vazio: só atalho, sem texto', () => {
    assert.equal(textoNenhumChurrasco('', 'proximos'), 'Nenhum churrasco próximo.');
    assert.equal(textoNenhumChurrasco('', 'realizados'), 'Nenhum churrasco realizado ainda.');
});

// A lista chega do servidor do mais novo para o mais antigo (criação); empates mantêm essa ordem.
const ordenar = l => ids(ordenarChurrascos(l, HOJE));
const ev = (id, dataEvento) => ({ id, nomeEvento: 'c' + id, localEvento: null, dataEvento });

test('ordenar: próximos do mais perto para o mais longe, depois sem data, depois realizados do mais recente', () => {
    const entrada = [ev(1, '2026-09-01'), ev(2, null), ev(3, '2026-12-25'), ev(4, '2026-10-20'), ev(5, '2025-12-20'), ev(6, '2026-10-13')];
    assert.deepEqual(ordenar(entrada), [6, 4, 3, 2, 1, 5]);
});

test('ordenar: o dia de hoje conta como próximo', () => {
    assert.deepEqual(ordenar([ev(1, '2026-10-12'), ev(2, '2026-10-13')]), [2, 1]);
});

test('ordenar: empate de data mantém a ordem recebida', () => {
    assert.deepEqual(ordenar([ev(1, '2026-11-01'), ev(2, '2026-11-01'), ev(3, '2026-11-01')]), [1, 2, 3]);
    assert.deepEqual(ordenar([ev(1, '2026-01-01'), ev(2, '2026-01-01')]), [1, 2]);
});

test('ordenar: sem data mantém a ordem recebida (mais novo primeiro)', () => {
    assert.deepEqual(ordenar([ev(1, null), ev(2, null), ev(3, '2026-11-01')]), [3, 1, 2]);
});

test('ordenar: data fora do formato aaaa-mm-dd conta como sem data', () => {
    assert.deepEqual(ordenar([ev(1, 'amanhã'), ev(2, '2026-11-01'), ev(3, '')]), [2, 1, 3]);
});

test('ordenar: dataEvento com horário usa só o dia', () => {
    assert.deepEqual(ordenar([ev(1, '2026-12-01T00:00:00'), ev(2, '2026-11-01T18:30:00')]), [2, 1]);
});

test('ordenar: lista vazia e um item', () => {
    assert.deepEqual(ordenar([]), []);
    assert.deepEqual(ordenar([ev(1, null)]), [1]);
});

test('ordenar: não altera a lista original e devolve nova lista', () => {
    const entrada = [ev(1, '2026-12-01'), ev(2, '2026-11-01')];
    const copia = JSON.stringify(entrada);
    const saida = ordenarChurrascos(entrada, HOJE);
    assert.equal(JSON.stringify(entrada), copia);
    assert.notEqual(saida, entrada);
});

test('atalho guardado: os três valores válidos passam como estão', () => {
    assert.equal(quandoValidoDoHistorico('todos'), 'todos');
    assert.equal(quandoValidoDoHistorico('proximos'), 'proximos');
    assert.equal(quandoValidoDoHistorico('realizados'), 'realizados');
});

test('atalho guardado: nulo, indefinido e vazio voltam para todos', () => {
    assert.equal(quandoValidoDoHistorico(null), 'todos');
    assert.equal(quandoValidoDoHistorico(undefined), 'todos');
    assert.equal(quandoValidoDoHistorico(''), 'todos');
});

test('atalho guardado: valor desconhecido, com outra caixa ou com espaço volta para todos', () => {
    assert.equal(quandoValidoDoHistorico('futuros'), 'todos');
    assert.equal(quandoValidoDoHistorico('Realizados'), 'todos');
    assert.equal(quandoValidoDoHistorico(' proximos'), 'todos');
});

test('atalho guardado: nomes herdados de Object não passam (constructor, __proto__)', () => {
    assert.equal(quandoValidoDoHistorico('constructor'), 'todos');
    assert.equal(quandoValidoDoHistorico('__proto__'), 'todos');
    assert.equal(quandoValidoDoHistorico('toString'), 'todos');
});

test('atalho guardado: tipo que não é texto volta para todos', () => {
    assert.equal(quandoValidoDoHistorico(1), 'todos');
    assert.equal(quandoValidoDoHistorico({}), 'todos');
    assert.equal(quandoValidoDoHistorico(['proximos']), 'todos');
});
