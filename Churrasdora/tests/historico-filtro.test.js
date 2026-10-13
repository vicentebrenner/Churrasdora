// Testes do filtro do Histórico (wwwroot/src/historico-filtro.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'historico-filtro.js'), 'utf8'), contexto);
const { filtrarChurrascos, textoContadorHistorico, textoNenhumChurrasco } =
    vm.runInContext('({ filtrarChurrascos, textoContadorHistorico, textoNenhumChurrasco })', contexto);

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
