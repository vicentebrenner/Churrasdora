// Garante que cada .js/.css de wwwroot/ tem o ".br" (brotli) gerado pelo `npm run build:js` e que ele bate com o arquivo atual.
// Se este teste falha, rode `npm run build:js` e comite os .br junto: senão o servidor entregaria uma versão antiga.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const raiz = path.join(__dirname, '..', 'wwwroot');

function arquivos(pasta) {
    return fs.readdirSync(pasta, { withFileTypes: true }).flatMap(item => {
        const caminho = path.join(pasta, item.name);
        if (item.isDirectory()) return item.name === 'src' ? [] : arquivos(caminho);
        return /\.(js|css)$/i.test(item.name) ? [caminho] : [];
    });
}

const semFimDeLinhaWindows = buffer => buffer.toString('utf8').replace(/\r\n/g, '\n');
const relativo = caminho => path.relative(raiz, caminho).replace(/\\/g, '/');

test('todo .js e .css de wwwroot tem o .br ao lado', () => {
    const faltando = arquivos(raiz).filter(a => !fs.existsSync(a + '.br')).map(relativo);
    assert.deepEqual(faltando, [], 'rode npm run build:js');
});

test('cada .br descomprime exatamente no arquivo atual (não está desatualizado)', () => {
    const desatualizados = arquivos(raiz).filter(a => fs.existsSync(a + '.br')).filter(a => {
        const descomprimido = zlib.brotliDecompressSync(fs.readFileSync(a + '.br'));
        return semFimDeLinhaWindows(descomprimido) !== semFimDeLinhaWindows(fs.readFileSync(a));
    }).map(relativo);
    assert.deepEqual(desatualizados, [], 'rode npm run build:js');
});

test('não sobra .br de um arquivo que não existe mais', () => {
    const todos = (pasta) => fs.readdirSync(pasta, { withFileTypes: true }).flatMap(item => {
        const caminho = path.join(pasta, item.name);
        if (item.isDirectory()) return item.name === 'src' ? [] : todos(caminho);
        return item.name.endsWith('.br') ? [caminho] : [];
    });
    const orfaos = todos(raiz).filter(b => !fs.existsSync(b.slice(0, -3))).map(relativo);
    assert.deepEqual(orfaos, []);
});
