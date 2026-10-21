const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const contexto = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../wwwroot/src/acessibilidade.js'), 'utf8'), contexto);
const proxima = contexto.proximaEstrelaFeedback;
test('setas selecionam a estrela anterior ou seguinte', () => {
    assert.equal(proxima(3, 'ArrowRight'), 4);
    assert.equal(proxima(3, 'ArrowUp'), 4);
    assert.equal(proxima(3, 'ArrowLeft'), 2);
    assert.equal(proxima(3, 'ArrowDown'), 2);
});
test('nota fica entre 1 e 5 e Home/End chegam aos extremos', () => {
    assert.equal(proxima(1, 'ArrowLeft'), 1);
    assert.equal(proxima(5, 'ArrowRight'), 5);
    assert.equal(proxima(3, 'Home'), 1);
    assert.equal(proxima(3, 'End'), 5);
});
test('Tab, Escape e espaço mantêm o comportamento nativo', () => {
    for (const tecla of ['Tab', 'Escape', ' ', 'Enter']) assert.equal(proxima(3, tecla), null);
});
