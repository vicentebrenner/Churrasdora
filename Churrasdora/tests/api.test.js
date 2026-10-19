// Testes da chamada de API compartilhada (wwwroot/src/api.js): token, erro de rede, 401 e mensagens de erro. Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function carregar(respostaDoFetch) {
    const chamadas = [];
    const saidas = [];
    const contexto = {
        console,
        API_URL: '/api',
        currentToken: 'abc123',
        logout: mensagem => saidas.push(mensagem),
        fetch: async (url, opcoes) => {
            chamadas.push({ url, opcoes });
            return respostaDoFetch(url, opcoes);
        }
    };
    vm.createContext(contexto);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'api.js'), 'utf8'), contexto);
    const api = vm.runInContext('({ chamarApi, chamarApiChurrasco, chamarApiConta })', contexto);
    return { api, chamadas, saidas };
}

const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (corpo === undefined) throw new Error('sem json'); return corpo; } });

test('GET leva o token e não manda corpo nem Content-Type', async () => {
    const { api, chamadas } = carregar(() => resposta(200, { ok: true }));
    const r = await api.chamarApi('/churrasco', '/lista');
    assert.deepEqual(JSON.parse(JSON.stringify(r)), { ok: true });
    assert.equal(chamadas[0].url, '/api/churrasco/lista');
    assert.equal(chamadas[0].opcoes.method, 'GET');
    assert.equal(chamadas[0].opcoes.headers.Authorization, 'Bearer abc123');
    assert.equal(chamadas[0].opcoes.headers['Content-Type'], undefined);
    assert.equal(chamadas[0].opcoes.body, undefined);
});

test('com corpo manda JSON e Content-Type', async () => {
    const { api, chamadas } = carregar(() => resposta(200, {}));
    await api.chamarApi('/auth', '/chave-pix', 'PUT', { chave: 'x@y.com' });
    assert.equal(chamadas[0].url, '/api/auth/chave-pix');
    assert.equal(chamadas[0].opcoes.method, 'PUT');
    assert.equal(chamadas[0].opcoes.headers['Content-Type'], 'application/json');
    assert.equal(chamadas[0].opcoes.body, JSON.stringify({ chave: 'x@y.com' }));
});

test('sem conexão: erro com a mensagem de sempre', async () => {
    const { api } = carregar(() => { throw new Error('rede'); });
    await assert.rejects(() => api.chamarApi('/churrasco', ''), { message: 'Sem conexão. Tente de novo.' });
});

test('401: chama o logout com a mensagem de sessão expirada e devolve null', async () => {
    const { api, saidas } = carregar(() => resposta(401, undefined));
    assert.equal(await api.chamarApi('/churrasco', '/x'), null);
    assert.deepEqual(saidas, ['Sua sessão expirou. Faça login novamente.']);
});

test('erro do servidor: usa a mensagem que veio, ou uma padrão', async () => {
    const comMensagem = carregar(() => resposta(400, { mensagem: 'Nome inválido.' }));
    await assert.rejects(() => comMensagem.api.chamarApi('/churrasco', ''), { message: 'Nome inválido.' });
    const semMensagem = carregar(() => resposta(500, undefined));
    await assert.rejects(() => semMensagem.api.chamarApi('/churrasco', ''), { message: 'Não consegui concluir. Tente de novo.' });
});

test('resposta de sucesso que não é JSON vira null (não quebra)', async () => {
    const { api } = carregar(() => resposta(200, undefined));
    assert.equal(await api.chamarApi('/churrasco', ''), null);
});

test('chamarApiChurrasco usa /churrasco e chamarApiConta usa /auth', async () => {
    const { api, chamadas } = carregar(() => resposta(200, {}));
    await api.chamarApiChurrasco('/abc/convite');
    await api.chamarApiConta('/chave-pix');
    assert.equal(chamadas[0].url, '/api/churrasco/abc/convite');
    assert.equal(chamadas[1].url, '/api/auth/chave-pix');
});
