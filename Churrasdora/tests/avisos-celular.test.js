// Testes dos avisos de convidados no celular (wwwroot/src/avisos-celular.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function carregar({ token = 'aparelho', guardado = {}, falha = false } = {}) {
    const chamadas = [];
    const ouvintes = {};
    const elementos = {};
    const c = vm.createContext({
        API_URL: '/api', currentToken: 'sessao', chamadas, notificacoesDisponiveis: () => true, carregarNotificacoes: () => chamadas.push('sino'),
        localStorage: { getItem: k => guardado[k] ?? null, setItem: (k, v) => { guardado[k] = v; }, removeItem: k => { delete guardado[k]; } },
        document: { getElementById: id => elementos[id] ??= { classList: { contains: () => true } } },
        window: { AvisosNativos: { disponivel: true, ativar: async pedir => { chamadas.push(['ativar', pedir]); return token; } }, addEventListener: (n, f) => { ouvintes[n] = f; } },
        chamarApi: async (...args) => { chamadas.push(JSON.parse(JSON.stringify(args))); if (falha) throw new Error('indisponível'); },
        fetch: async (url, opcoes) => { chamadas.push([url, JSON.parse(opcoes.body)]); }, showToast: texto => chamadas.push(['aviso', texto]),
        abrirDestinoDaNotificacao: async (...args) => chamadas.push(['abrir', ...args])
    });
    vm.runInContext(fs.readFileSync('wwwroot/src/avisos-celular.js', 'utf8'), c);
    return { c, chamadas, guardado, ouvintes, elementos };
}

test('ligar pede permissão, registra o aparelho e guarda a escolha', async () => {
    const { c, chamadas, guardado } = carregar();
    await c.alternarAvisosDeConvidados({ checked: true });
    assert.deepEqual(chamadas, [['ativar', true], ['/notificacoes', '/dispositivo', 'POST', { token: 'aparelho' }]]);
    assert.deepEqual(guardado, { churras_avisos_token: 'aparelho', churras_avisos_convidados: '1' });
});

test('sem permissão ou com o servidor recusando, a escolha volta a desligada', async () => {
    for (const opcoes of [{ token: null }, { falha: true }]) {
        const { c, guardado, elementos } = carregar(opcoes);
        await c.alternarAvisosDeConvidados({ checked: true });
        assert.deepEqual(guardado, {});
        assert.equal(elementos['profile-avisos-convidados-checkbox'].checked, false);
    }
});

test('desligar remove o aparelho do servidor', async () => {
    const { c, chamadas, guardado } = carregar({ guardado: { churras_avisos_token: 'aparelho', churras_avisos_convidados: '1' } });
    await c.alternarAvisosDeConvidados({ checked: false });
    assert.deepEqual(chamadas, [['/api/notificacoes/dispositivo/remover', { token: 'aparelho' }]]);
    assert.deepEqual(guardado, {});
});

test('entrar no app renova sem pedir permissão, e só se estiver ligado', async () => {
    const ligado = carregar({ guardado: { churras_avisos_convidados: '1' } });
    ligado.c.renovarAvisosDeConvidados();
    assert.deepEqual(ligado.chamadas[0], ['ativar', false]);
    const desligado = carregar();
    desligado.c.renovarAvisosDeConvidados();
    assert.equal(desligado.chamadas.length, 0);
});

test('tocar no aviso abre a tela uma vez; dado estranho é ignorado', async () => {
    const { c, chamadas, ouvintes } = carregar();
    ouvintes['churras-aviso-aberto']({ detail: { destino: 'convidados:1', titulo: 'Pagamento informado' } });
    ouvintes['churras-aviso-aberto']({ detail: undefined });
    await c.abrirAvisoPendente();
    assert.deepEqual(chamadas, [['abrir', 'convidados:1', 'Pagamento informado']]);
});
