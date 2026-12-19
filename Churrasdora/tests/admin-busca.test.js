const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const fonte = fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'c2lmbbva.js'), 'utf8').replace(/\r\n/g, '\n');
const extrair = nome => fonte.match(new RegExp(`function ${nome}\\([\\s\\S]*?\\n}\\n`))[0];
const contemBusca = new Function(`${extrair('normalizarBusca')}${extrair('contemBusca')}return contemBusca;`)();

test('busca do painel ignora acento e maiúscula', () => {
    assert.ok(contemBusca('pao', 'Pão de Alho (pacote)'));
    assert.ok(contemBusca('LINGUIÇA', 'Linguica Toscana'));
    assert.ok(!contemBusca('picanha', 'Pão de Alho'));
});

test('busca do painel acha palavras fora de ordem e em campos diferentes', () => {
    assert.ok(contemBusca('alho pao', 'Pão de Alho'));
    assert.ok(contemBusca('ana preço', 'Ana', 'Editou preço'));
    assert.ok(!contemBusca('alho queijo', 'Pão de Alho'));
});

test('busca vazia mostra tudo, mesmo com campo nulo', () => {
    assert.ok(contemBusca('', null, undefined));
});
