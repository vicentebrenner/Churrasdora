// Todo ícone usado numa página precisa estar no `icon_names=` da fonte recortada dela (index.html, painel admin e convidado.html);
// senão aparece o nome em texto (ex: "ERROR" no lugar do ícone). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..', 'wwwroot');
const ler = arquivo => fs.readFileSync(path.join(raiz, arquivo), 'utf8');

const paginas = {
    'index.html': ['app', 'wizard-form', 'wizard', 'convite', 'convite-opcoes', 'pix', 'mapa', 'clima', 'exportacao', 'catalogo-itens'],
    'c2lmbbva.html': ['c2lmbbva', 'catalogo-itens'],
    'convidado.html': ['convidado']
};

const listaDaPagina = html => {
    const achou = /href="https:\/\/fonts\.googleapis\.com\/css2\?family=Material[^"]*icon_names=([^"&]*)/.exec(html);
    return achou ? achou[1].split(',') : null;
};

function iconesUsados(pagina, fontes) {
    const usados = new Map();
    const marcar = (nome, onde) => { if (/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(nome) && !usados.has(nome)) usados.set(nome, onde); };
    const html = ler(pagina);
    for (const m of html.matchAll(/material-symbols-outlined[^>]*>\s*([a-z][a-z0-9_]*)\s*</g)) marcar(m[1], pagina);
    fontes.forEach(fonte => {
        const arquivo = fs.existsSync(path.join(raiz, 'src', fonte + '.js')) ? 'src/' + fonte + '.js' : fonte + '.js';
        const js = ler(arquivo);
        for (const m of js.matchAll(/material-symbols-outlined[^>"`]*["`]?>\s*([a-z][a-z0-9_]*)\s*</g)) marcar(m[1], fonte);
        for (const m of js.matchAll(/\bicone\s*[:=]\s*'([a-z][a-z0-9_]*)'/g)) marcar(m[1], fonte);
        for (const m of js.matchAll(/\bicone?\s*\|\|\s*'([a-z][a-z0-9_]*)'/g)) marcar(m[1], fonte);
        for (const m of js.matchAll(/\bicone?\s*=\s*[^;\n]*?\?\s*'([a-z][a-z0-9_]*)'\s*:\s*'([a-z][a-z0-9_]*)'/g)) { marcar(m[1], fonte); marcar(m[2], fonte); }
        for (const m of js.matchAll(/\[\s*'[a-z-]*'\s*,\s*'([a-z][a-z0-9_]*)'\s*,\s*'[A-Z]/g)) marcar(m[1], fonte);
        for (const m of js.matchAll(/material-symbols-outlined[^>"`]*>\s*\$\{[^}?]*\?\s*'([a-z][a-z0-9_]*)'\s*:\s*'([a-z][a-z0-9_]*)'/g)) { marcar(m[1], fonte); marcar(m[2], fonte); }
    });
    return usados;
}

Object.entries(paginas).forEach(([pagina, fontes]) => {
    test(`${pagina}: todo ícone usado está na lista de ícones carregados`, () => {
        const lista = listaDaPagina(ler(pagina));
        assert.ok(lista && lista.length > 5, 'lista icon_names não encontrada');
        const usados = iconesUsados(pagina, fontes);
        assert.ok(usados.size > 5, 'nenhum ícone achado: o teste ficou cego');
        const faltando = [...usados].filter(([nome]) => !lista.includes(nome)).map(([nome, onde]) => `${nome} (${onde})`);
        assert.deepEqual(faltando, [], 'adicione o ícone ao icon_names do link da fonte');
    });
});
