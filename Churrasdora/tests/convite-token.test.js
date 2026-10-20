const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const contexto = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../wwwroot/src/convite-token.js'), 'utf8'), contexto);
const lerTokenDoFragmento = contexto.lerTokenDoFragmento;

test('convite com escape inválido não interrompe a página', () => {
    for (const fragmento of ['#%', '#%E0%A4%A', '#%FF', '#%C0%AF']) {
        assert.equal(lerTokenDoFragmento(fragmento), '');
    }
});

test('convite preserva token válido, inclusive com escape na URL', () => {
    const token = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123_-';
    assert.equal(lerTokenDoFragmento('#' + token), token);
    assert.equal(lerTokenDoFragmento('#%41' + token.slice(1)), token);
});

test('convite sem fragmento retorna token vazio', () => {
    for (const fragmento of ['', '#', null, undefined]) assert.equal(lerTokenDoFragmento(fragmento), '');
});
