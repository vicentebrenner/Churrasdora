// Testes do escape de texto do usuário (wwwroot/src/escapar.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'escapar.js'), 'utf8'), contexto);
const { escapeHtml, escapeAttr } = vm.runInContext('({ escapeHtml, escapeAttr })', contexto);

// O navegador decodifica as entidades do atributo antes de entregar o texto ao JavaScript.
const decodificarAtributo = html => html.replace(/&(amp|quot|lt|gt|#39);/g, (_, e) => ({ amp: '&', quot: '"', lt: '<', gt: '>', '#39': "'" }[e]));

// Roda o que o navegador rodaria em onclick="fn('<escapeAttr(texto)>')" e devolve o que a função recebeu e se algo extra executou.
function simularOnclick(texto) {
    const sandbox = { recebido: undefined, injetado: false };
    vm.createContext(sandbox);
    const atributo = `fn('${escapeAttr(texto)}')`;
    vm.runInContext(`(function (fn) { ${decodificarAtributo(atributo)} })(function (x) { recebido = x; })`, sandbox);
    return sandbox;
}

const PAYLOADS = [
    "&#39;);injetado=true;//",
    "');injetado=true;//",
    "\');injetado=true;//",
    '"); injetado=true; ("',
    '&quot;);injetado=true;//',
    '&amp;#39;);injetado=true;//',
    "Churras do Zé's",
    'Aspas "duplas" e <b>tags</b> & e comercial',
    '</script><img src=x onerror=injetado=true>',
    'linha 1\nlinha 2\r\nlinha 3',
    'separador \u2028 de linha \u2029 unicode',
    'barra invertida no fim \\'
];

PAYLOADS.forEach(texto => {
    test(`escapeAttr: o onclick recebe o texto exato e não executa nada extra (${JSON.stringify(texto).slice(0, 40)})`, () => {
        const r = simularOnclick(texto);
        assert.equal(r.recebido, texto);
        assert.equal(r.injetado, false);
    });
});

test('escapeAttr: o atributo gerado não contém aspa dupla nem < nem > soltos', () => {
    const saida = escapeAttr('a"b<c>d');
    assert.ok(!/["<>]/.test(saida));
});

test('escapeAttr: aceita null e undefined sem quebrar', () => {
    assert.equal(escapeAttr(null), '');
    assert.equal(escapeAttr(undefined), '');
});

test('escapeHtml: escapa & < > " e aspa simples', () => {
    assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;');
});

test('escapeHtml: escapa o & de um texto que já parecia escapado', () => {
    assert.equal(escapeHtml('&amp;'), '&amp;amp;');
});
