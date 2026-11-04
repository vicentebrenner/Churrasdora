const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const contexto = vm.createContext({});
vm.runInContext(fs.readFileSync('wwwroot/src/colaboracao.js', 'utf8'), contexto);
const c = vm.runInContext('Colaboracao', contexto);

test('apenas dono gerencia e ajudante não edita', () => {
    assert.equal(c.podeGerenciar({}), true);
    assert.equal(c.podeGerenciar({ meuPapel: 'editor' }), false);
    assert.equal(c.podeEditar({ meuPapel: 'editor' }), true);
    assert.equal(c.podeEditar({ meuPapel: 'ajudante' }), false);
    assert.equal(c.podeEditar({ meuPapel: 'inesperado' }), false);
    assert.equal(c.podeGerenciar(null), false);
});

test('selo e validade distinguem os papéis e datas inválidas', () => {
    assert.equal(c.selo({ meuPapel: 'dono' }), '');
    assert.equal(c.selo({ meuPapel: 'editor' }), 'Você é co-organizador');
    assert.equal(c.selo({ meuPapel: 'ajudante' }), 'Você é ajudante');
    assert.equal(c.validade('inválida'), '');
    assert.match(c.validade('2026-11-10T15:00:00Z'), /10\/11\/2026/);
});

test('captura fragmento antes de guardar o token na sessão', () => {
    const token = 'a_'.repeat(21) + 'B';
    const eventos = [];
    const rota = { hash: '#colaborar=' + token, pathname: '/churrasdora/', search: '' };
    const historico = { replaceState: (_a, _b, url) => eventos.push(url) };
    const sessao = () => ({ setItem: (chave, valor) => eventos.push([chave, valor]), removeItem: chave => eventos.push(chave) });
    assert.equal(c.capturar(rota, historico, sessao), true);
    assert.deepEqual(eventos, ['/churrasdora/', [c.CHAVE, token]]);
    eventos.length = 0;
    assert.equal(c.capturar({ ...rota, hash: '#colaborar=<inválido>' }, historico, sessao), true);
    assert.deepEqual(eventos, ['/churrasdora/', c.CHAVE]);
    assert.equal(c.capturar({ ...rota, hash: '#historico' }, historico, sessao), false);
});
