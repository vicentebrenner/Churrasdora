const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('detalhes do churrasco no painel admin escapam nome e unidade do item', () => {
    const fonte = fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'c2lmbbva.js'), 'utf8');
    const linha = fonte.split('\n').find(l => l.includes('cardapio +='));
    assert.ok(linha, 'linha do cardápio não encontrada');
    assert.match(linha, /escapeHtml\(item\.nome\)/);
    assert.match(fonte, /escapeHtml\(item\.unidadeMedida\)/);
});
