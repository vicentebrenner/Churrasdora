const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../wwwroot/redefinir-senha.html'), 'utf8');
const script = html.match(/<script id="credenciais-redefinicao">([\s\S]*?)<\/script>/)[1];

function abrir(fragmento, consulta = '') {
    let endereco;
    const contexto = vm.createContext({
        URLSearchParams,
        window: {
            location: { hash: fragmento, search: consulta, pathname: '/churrasdora/redefinir-senha.html' },
            history: { state: { anterior: true }, replaceState(estado, titulo, url) { endereco = { estado, url }; } }
        }
    });
    vm.runInContext(script, contexto);
    return { ...JSON.parse(vm.runInContext('JSON.stringify({ email, token })', contexto)), endereco };
}

test('redefinição lê fragmento antes da query e remove credenciais da URL', () => {
    const resultado = abrir('#email=dono%2Bteste%40exemplo.com&token=a%2Bb%2Fc%3D', '?email=outro&token=antigo');
    assert.equal(resultado.email, 'dono+teste@exemplo.com');
    assert.equal(resultado.token, 'a+b/c=');
    assert.equal(resultado.endereco.url, '/churrasdora/redefinir-senha.html');
    assert.equal(resultado.endereco.estado.anterior, true);
});

test('redefinição mantém compatibilidade com query e fragmento incompleto', () => {
    for (const fragmento of ['', '#email=incompleto']) {
        const resultado = abrir(fragmento, '?email=teste%40exemplo.com&token=antigo%2Btoken');
        assert.equal(resultado.email, 'teste@exemplo.com');
        assert.equal(resultado.token, 'antigo+token');
        assert.equal(resultado.endereco.url, '/churrasdora/redefinir-senha.html');
    }
});

test('redefinição sem credenciais não inventa token e limpa a URL', () => {
    const resultado = abrir('#outro', '?email=teste');
    assert.equal(resultado.email, 'teste');
    assert.equal(resultado.token, null);
    assert.equal(resultado.endereco.url, '/churrasdora/redefinir-senha.html');
});

test('credenciais são removidas antes dos recursos externos e a página não carrega Analytics', () => {
    assert.ok(html.indexOf('history.replaceState') < html.indexOf('<link'));
    assert.doesNotMatch(html, /consent\.js|google-analytics\.com|googletagmanager\.com/);
});
