// Testes da leitura do lote de convidados (wwwroot/src/convidados-lote.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'convidados-lote.js'), 'utf8'), contexto);
const { lerLoteConvidados } = vm.runInContext('({ lerLoteConvidados })', contexto);

const HOMEM = 0, MULHER = 1, CRIANCA = 2;
const ler = texto => JSON.parse(JSON.stringify(lerLoteConvidados(texto)));
const itens = texto => ler(texto).itens;

test('sem tipo: nome com tipo nulo (vale o do pop-up)', () => {
    assert.deepEqual(itens('Ana\nPedro'), [{ nome: 'Ana', tipo: null }, { nome: 'Pedro', tipo: null }]);
});

test('tipo por linha: homem, mulher e criança', () => {
    assert.deepEqual(itens('Pedro (homem)\nAna (mulher)\nLia (criança)'), [
        { nome: 'Pedro', tipo: HOMEM }, { nome: 'Ana', tipo: MULHER }, { nome: 'Lia', tipo: CRIANCA }
    ]);
});

test('mistura linhas com e sem tipo', () => {
    assert.deepEqual(itens('Ana (mulher)\nJoão\nLia (criança)'), [
        { nome: 'Ana', tipo: MULHER }, { nome: 'João', tipo: null }, { nome: 'Lia', tipo: CRIANCA }
    ]);
});

test('o tipo não diferencia maiúsculas nem acento', () => {
    assert.deepEqual(itens('A (MULHER)\nB (Crianca)\nC (CRIANÇA)\nD (Homem)'), [
        { nome: 'A', tipo: MULHER }, { nome: 'B', tipo: CRIANCA }, { nome: 'C', tipo: CRIANCA }, { nome: 'D', tipo: HOMEM }
    ]);
});

test('menino e menina viram criança', () => {
    assert.deepEqual(itens('Davi (menino), Bia (menina)'), [{ nome: 'Davi', tipo: CRIANCA }, { nome: 'Bia', tipo: CRIANCA }]);
});

test('espaços dentro e em volta dos parênteses são ignorados', () => {
    assert.deepEqual(itens('Ana   Maria  (  mulher  )'), [{ nome: 'Ana Maria', tipo: MULHER }]);
    assert.deepEqual(itens('Ana(mulher)'), [{ nome: 'Ana', tipo: MULHER }]);
});

test('vírgula, ponto e vírgula e quebra de linha separam; linhas vazias somem', () => {
    assert.deepEqual(itens('Ana (mulher), Pedro;\n\n  Lia (criança)  \n'), [
        { nome: 'Ana', tipo: MULHER }, { nome: 'Pedro', tipo: null }, { nome: 'Lia', tipo: CRIANCA }
    ]);
});

test('marcadores e numeração continuam sendo tirados, com ou sem tipo', () => {
    assert.deepEqual(itens('1. Ana (mulher)\n2) Pedro\n- Lia (criança)\n• Zé'), [
        { nome: 'Ana', tipo: MULHER }, { nome: 'Pedro', tipo: null }, { nome: 'Lia', tipo: CRIANCA }, { nome: 'Zé', tipo: null }
    ]);
});

test('texto vazio ou só espaços: nenhum item e nenhum erro', () => {
    assert.deepEqual(ler(''), { itens: [], erro: null });
    assert.deepEqual(ler('  \n ,; '), { itens: [], erro: null });
});

test('sem erro quando tudo é entendido', () => {
    assert.equal(ler('Ana (mulher)\nPedro').erro, null);
});

test('palavra desconhecida entre parênteses dá erro citando a linha e as opções', () => {
    const r = ler('Ana (mulhr)');
    assert.equal(r.erro, 'Não entendi o tipo em "Ana (mulhr)". Use homem, mulher ou criança.');
});

test('apelido entre parênteses também dá erro (a pessoa tira os parênteses)', () => {
    assert.match(ler('Zé (padrinho)').erro, /Não entendi o tipo em "Zé \(padrinho\)"/);
});

test('o erro aponta a primeira linha com problema, mesmo depois de linhas boas', () => {
    assert.match(ler('Ana (mulher)\nBia (xyz)\nCaio (abc)').erro, /"Bia \(xyz\)"/);
});

test('parêntese aberto sem fechar, ou fechado sem abrir, dá erro de parênteses', () => {
    assert.equal(ler('Ana (mulher').erro, 'Confira os parênteses em "Ana (mulher".');
    assert.equal(ler('Ana mulher)').erro, 'Confira os parênteses em "Ana mulher)".');
    assert.match(ler('Ana (mulher, 30)').erro, /Confira os parênteses/);
});

test('mais de um par de parênteses dá erro de parênteses', () => {
    assert.match(ler('Ana (mulher) (criança)').erro, /Confira os parênteses/);
});

test('só o tipo, sem nome, dá erro de nome faltando', () => {
    assert.equal(ler('(mulher)').erro, 'Falta o nome em "(mulher)".');
});

test('parênteses vazios dão erro de tipo', () => {
    assert.match(ler('Ana ()').erro, /Não entendi o tipo em "Ana \(\)"/);
});

test('erro corta a citação de linhas muito longas', () => {
    const longo = 'N'.repeat(100) + ' (xyz)';
    const msg = ler(longo).erro;
    assert.ok(msg.length < 120, msg);
    assert.ok(msg.includes('...'));
});

test('com erro, nenhum item é devolvido (nada é adicionado pela metade)', () => {
    assert.deepEqual(ler('Ana (mulher)\nBia (xyz)').itens, []);
});
