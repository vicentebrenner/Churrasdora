const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function carregar(escolha, sistema, bloqueado = false) {
    const classes = new Set();
    const elemento = { classList: { toggle(c, ligado) { ligado ? classes.add(c) : classes.delete(c); } }, style: {} };
    const contexto = vm.createContext({ window: { matchMedia: () => ({ matches: sistema }), addEventListener() {} }, localStorage: { getItem() { if (bloqueado) throw Error(); return escolha; } }, document: { documentElement: elemento, body: elemento } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../wwwroot/src/tema.js'), 'utf8'), contexto);
    return { claro: classes.has('light-theme'), estilo: elemento.style.colorScheme };
}
test('escolha salva prevalece sobre o sistema', () => {
    assert.deepEqual(carregar('light', false), { claro: true, estilo: 'light' });
    assert.deepEqual(carregar('dark', true), { claro: false, estilo: 'dark' });
});
test('sem escolha segue o sistema, inclusive com armazenamento bloqueado', () => {
    assert.equal(carregar(null, true).claro, true);
    assert.equal(carregar(null, false).claro, false);
    assert.equal(carregar(null, true, true).claro, true);
});
test('redefinição limpa as credenciais antes do script de tema e mantém Analytics ausente', () => {
    const html = fs.readFileSync(path.join(__dirname, '../wwwroot/redefinir-senha.html'), 'utf8');
    assert.ok(html.indexOf('history.replaceState') < html.indexOf('src="tema.js'));
    assert.doesNotMatch(html, /consent\.js|google-analytics|googletagmanager/);
});
