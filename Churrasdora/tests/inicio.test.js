// Página inicial (inicio.html): a mini calculadora repete as regras do CalculadoraService e manda índices dos enums para o app.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ler = arquivo => fs.readFileSync(path.join(__dirname, '..', arquivo), 'utf8');
const html = ler('wwwroot/inicio.html');
const calcular = vm.runInNewContext(html.match(/\/\* CALCULO-INICIO[^*]*\*\/([\s\S]*?)\/\* CALCULO-FIM/)[1] + ';calcular');
const quantidades = (homens, mulheres, criancas, naoBebem, itens) =>
    Object.fromEntries(calcular({ homens, mulheres, criancas, naoBebem, itens }).map(i => [i.id, +i.q.toFixed(2)]));

// Valores devolvidos por POST /api/calculo em 2026-12-27.
test('calcula o mesmo que o servidor', () => {
    assert.deepEqual(quantidades(4, 4, 2, 0, ['picanha', 'costela', 'asa', 'alho', 'toscana', 'queijo', 'cerveja', 'refri']),
        { picanha: 1.8, costela: 1.8, asa: 1.08, toscana: 1.5, queijo: 2, alho: 3, carvao: 1, cerveja: 16, refri: 2 });
    assert.deepEqual(quantidades(12, 9, 5, 3, ['picanha', 'costela', 'panceta', 'asa', 'cerveja', 'refri']),
        { picanha: 4.85, costela: 4.85, panceta: 2.91, asa: 2.91, carvao: 4, cerveja: 36, refri: 6 });
    assert.deepEqual(quantidades(3, 2, 1, 0, ['panceta', 'asa', 'refri']), { panceta: 1.26, asa: 1.04, carvao: 1, refri: 2 });
});

test('quarto acompanhamento reduz a carne, e água vira galão quando passa de 5 L', () => {
    const todos = ['picanha', 'costela', 'fraldinha', 'panceta', 'asa', 'toscana', 'queijo', 'alho', 'farofa', 'cerveja', 'refri', 'agua'];
    assert.deepEqual(quantidades(4, 4, 2, 0, todos), { picanha: 1.08, costela: 1.08, fraldinha: 1.08, panceta: .97, asa: .97, toscana: 1.5,
        alho: 3, queijo: 2, farofa: 1, carvao: 2, cerveja: 16, refri: 2, agua: 6 });
    assert.deepEqual(quantidades(12, 9, 5, 0, todos), { picanha: 2.91, costela: 2.91, fraldinha: 2.91, panceta: 2.62, asa: 2.62, toscana: 3.9,
        alho: 7, queijo: 6, farofa: 2, carvao: 4, cerveja: 42, refri: 5, agua: 2 });
});

test('sem ninguém a lista fica vazia, e criança não conta para cerveja', () => {
    assert.deepEqual(quantidades(0, 0, 0, 0, ['picanha']), {});
    assert.deepEqual(quantidades(0, 0, 4, 0, ['cerveja', 'alho']), { alho: 1 });
});

test('os itens apontam para os mesmos produtos do servidor', () => {
    const lugar = vm.runInNewContext('(' + html.match(/const LUGAR=(\{.*?\});/)[1] + ')');
    const enumDe = nome => ler(`Business/Enums/${nome}.cs`).replace(/\/\/.*$/gm, '')
        .match(/enum \w+\s*\{([\s\S]*?)\}/)[1].split(',').map(v => v.trim()).filter(Boolean);
    const grupos = { cortesBovinos: 'CorteBovino', cortesSuinos: 'CorteSuino', cortesFrango: 'CorteFrango', petiscos: 'Petisco', bebidas: 'Bebida' };
    const nomes = Object.fromEntries(Object.entries(lugar).map(([item, [grupo, n]]) => [item, enumDe(grupos[grupo])[n]]));
    assert.deepEqual(nomes, { picanha: 'Picanha', costela: 'Costela', fraldinha: 'Fraldinha', panceta: 'Panceta', asa: 'CoxinhaDaAsa', toscana: 'LinguicaToscana',
        queijo: 'QueijoCoalho', alho: 'PaoDeAlho', farofa: 'Farofa', cerveja: 'Cerveja', refri: 'Refrigerante', agua: 'Agua' });
});

test('quem tem conta, app instalado ou convite vai direto para o app', () => {
    const script = html.match(/<script>\s*(\{\s*let entrou[\s\S]*?)<\/script>/)[1];
    const abrir = ({ token = null, hash = '', instalado = false, janela = {} } = {}) => {
        let destino = null;
        vm.runInNewContext(script, {
            window: janela, navigator: {}, localStorage: { getItem: () => token }, matchMedia: () => ({ matches: instalado }),
            document: { documentElement: { classList: { add() {} } } }, location: { hash, search: '', replace(url) { destino = url; } }
        });
        return destino;
    };
    assert.equal(abrir(), null);
    assert.equal(abrir({ hash: '#convidados' }), null);
    assert.equal(abrir({ token: 'x', hash: '#convidados' }), 'app#convidados');
    assert.equal(abrir({ instalado: true }), 'app');
    assert.equal(abrir({ janela: { androidBridge: {} } }), 'app');
    assert.equal(abrir({ hash: '#colaborar=abc' }), 'app#colaborar=abc');
});
