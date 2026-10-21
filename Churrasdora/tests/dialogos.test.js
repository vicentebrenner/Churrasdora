const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const contexto = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../wwwroot/src/dialogos.js'), 'utf8'), contexto);
const proximo = contexto.indiceFocoDialogo;
test('Tab percorre controles e retorna ao primeiro', () => {
    assert.equal(proximo(0, 3, false), 1);
    assert.equal(proximo(2, 3, false), 0);
});
test('Shift+Tab retorna ao último e foco externo entra no diálogo', () => {
    assert.equal(proximo(0, 3, true), 2);
    assert.equal(proximo(-1, 3, true), 2);
    assert.equal(proximo(-1, 3, false), 0);
});
test('diálogo sem controles ou com um único controle', () => {
    assert.equal(proximo(0, 0, false), -1);
    assert.equal(proximo(0, 1, true), 0);
});
