const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const dados = new Map();
const storage = { setItem: (k, v) => dados.set(k, v), getItem: k => dados.get(k) ?? null, removeItem: k => dados.delete(k) };
const contexto = vm.createContext({ localStorage: storage });
vm.runInContext(fs.readFileSync('wwwroot/src/rascunho-visitante.js', 'utf8'), contexto);
const { guardarRascunho: guardar, lerRascunho: ler, limparRascunho: limpar } = contexto;
const corpo = () => ({ nomeEvento: 'Churrasco & família', convidados: { homens: 2, mulheres: 1, criancas: 1 }, configuracao: { cortesBovinos: [0], margemExtra: 10 }, dataEvento: '2026-11-03', horarioEvento: '12:00', duracaoHoras: 4 });
const agora = '2026-11-03T15:00:00Z';
const chave = 'churras_rascunho_visitante';
test('rascunho: guardar e ler copia só os campos da requisição, sem senha/token', () => {
    limpar();
    const c = corpo();
    c.password = 'não persistir'; c.token = 'não persistir'; c.configuracao.senha = 'não persistir'; c.convidados.jwt = 'não persistir';
    assert.equal(guardar(c, agora), true);
    assert.equal(ler(agora).nomeEvento, c.nomeEvento);
    assert.equal(ler(agora).convidados.homens, 2);
    assert.equal(dados.get(chave).includes('não persistir'), false);
    assert.equal(ler(agora).configuracao.usarHistorico, false);
});
test('rascunho: válido antes de 7 dias, expira no limite e apaga', () => {
    guardar(corpo(), agora);
    assert.ok(ler('2026-11-10T14:59:59.999Z'));
    assert.equal(ler('2026-11-10T15:00:00Z'), null);
    assert.equal(dados.has(chave), false);
});
test('rascunho: JSON inválido, formato inesperado e data inválida não quebram', () => {
    for (const valor of ['{', 'null', '[]', '{}', JSON.stringify({ corpo: corpo(), criadoEm: 'inválida' }), JSON.stringify({ corpo: { ...corpo(), convidados: [] }, criadoEm: agora })]) {
        dados.set(chave, valor);
        assert.equal(ler(agora), null);
        assert.equal(dados.has(chave), false);
    }
});
test('rascunho: quantidades e listas fora do formato não são guardadas', () => {
    for (const invalido of [null, {}, { ...corpo(), convidados: { homens: -1 } }, { ...corpo(), configuracao: { cortesBovinos: ['0'] } }, { ...corpo(), configuracao: { produtosGenericos: ['id'] } }, { ...corpo(), duracaoHoras: 73 }]) {
        assert.equal(guardar(invalido, agora), false);
    }
});
test('rascunho: limpar e relógio anterior à criação descartam', () => {
    guardar(corpo(), agora); limpar(); assert.equal(ler(agora), null);
    guardar(corpo(), agora); assert.equal(ler('2026-11-03T14:59:00Z'), null);
});
test('rascunho: storage bloqueado é tolerado em todas as operações', () => {
    const bloqueado = vm.createContext({ get localStorage() { throw new Error('Bloqueado'); } });
    vm.runInContext(fs.readFileSync('wwwroot/src/rascunho-visitante.js', 'utf8'), bloqueado);
    assert.equal(bloqueado.guardarRascunho(corpo(), agora), false);
    assert.equal(bloqueado.lerRascunho(agora), null);
    assert.doesNotThrow(() => bloqueado.limparRascunho());
});

const fonteApp = fs.readFileSync('wwwroot/src/app.js', 'utf8');
const fonteVisitante = fs.readFileSync('wwwroot/src/visitante.js', 'utf8');
function fluxoSalvar(resposta) {
    const chamadas = [];
    const estado = {
        salvandoRascunhoVisitante: false, currentToken: 'token-local-ficticio', corpoVisitante: corpo(), previaVisitante: {}, API_URL: '/api',
        lerRascunho: () => corpo(), limparRascunho: () => chamadas.push('limpar'),
        atualizarContextoRascunho: () => chamadas.push('contexto'), cancelarEdicao: () => chamadas.push('reiniciar'),
        carregarHistorico: async () => chamadas.push('histórico'), abrirDetalhes: c => chamadas.push(['abrir', c]),
        showToast: (texto, tipo) => chamadas.push([texto, tipo]),
        fetch: async (url, opcoes) => { chamadas.push([url, JSON.parse(opcoes.body)]); return resposta(); }
    };
    vm.createContext(estado);
    vm.runInContext(fonteVisitante.slice(fonteVisitante.indexOf('async function salvarRascunhoAposLogin()')), estado);
    return { estado, chamadas };
}
test('rascunho após login: erro de rede mantém o corpo e avisa', async () => {
    const f = fluxoSalvar(() => { throw new Error('rede'); });
    await f.estado.salvarRascunhoAposLogin();
    assert.equal(f.chamadas.includes('limpar'), false);
    assert.ok(f.chamadas.some(x => Array.isArray(x) && x[0] === 'Não consegui salvar agora. Seu rascunho continua guardado.'));
    assert.equal(f.estado.salvandoRascunhoVisitante, false);
});
test('rascunho após login: HTTP 400 apaga e mostra a mensagem do servidor', async () => {
    const f = fluxoSalvar(() => ({ ok: false, status: 400, json: async () => ({ mensagem: 'Revise as quantidades.' }) }));
    await f.estado.salvarRascunhoAposLogin();
    assert.ok(f.chamadas.includes('limpar'));
    assert.ok(f.chamadas.some(x => Array.isArray(x) && x[0] === 'Revise as quantidades.'));
});
test('rascunho após login: sucesso envia o corpo, limpa e abre o evento salvo', async () => {
    const f = fluxoSalvar(() => ({ ok: true, status: 200, json: async () => ({ id: 'evento-salvo' }) }));
    await f.estado.salvarRascunhoAposLogin();
    assert.equal(f.chamadas[0][0], '/api/churrasco');
    assert.equal(f.chamadas[0][1].nomeEvento, corpo().nomeEvento);
    assert.ok(f.chamadas.includes('limpar'));
    assert.ok(f.chamadas.some(x => Array.isArray(x) && x[0] === 'abrir' && x[1].id === 'evento-salvo'));
    assert.equal(f.estado.corpoVisitante, null);
});
test('rascunho após login: expirado ou inválido não dispara gravação', async () => {
    const f = fluxoSalvar(() => { throw new Error('não deveria chamar'); });
    f.estado.lerRascunho = () => null;
    await f.estado.salvarRascunhoAposLogin();
    assert.equal(f.chamadas.length, 0);
});
test('rascunho após login: resposta antiga não abre evento depois de sair da conta', async () => {
    let liberar;
    const f = fluxoSalvar(() => new Promise(resolve => { liberar = resolve; }));
    const gravacao = f.estado.salvarRascunhoAposLogin();
    f.estado.currentToken = null;
    liberar({ ok: true, json: async () => ({ id: 'antigo' }) });
    await gravacao;
    assert.equal(f.chamadas.includes('limpar'), false);
    assert.equal(f.chamadas.some(x => Array.isArray(x) && x[0] === 'abrir'), false);
});
test('login de superadmin descarta rascunho antes de redirecionar', async () => {
    let limpou = false;
    const c = vm.createContext({ esquecerSecaoSalva() {}, limparRascunhoAuth() {},
        localStorage: storage, OfflineChecklist: { encerrar: async () => {} }, limparRascunho() { limpou = true; }, window: { location: {} } });
    const inicio = fonteApp.indexOf('async function processarLoginBemSucedido(');
    const fim = fonteApp.indexOf('function limparSegundoFator()', inicio);
    vm.runInContext(fonteApp.slice(inicio, fim), c);
    await c.processarLoginBemSucedido({ token: 'fictício', isSuperAdmin: true }, 'local@exemplo.invalid');
    assert.equal(limpou, true);
    assert.ok(c.window.location.href);
});

function funcaoDaFonte(fonte, nome) {
    const inicio = fonte.search(new RegExp(`(?:async )?function ${nome}\\(`));
    assert.ok(inicio >= 0, nome);
    return fonte.slice(inicio, fonte.indexOf('\n}', inicio) + 2);
}
test('modo visitante não dispara as consultas autenticadas do assistente', async () => {
    const fontes = { app: fonteApp, mapa: fs.readFileSync('wwwroot/src/mapa.js', 'utf8'), clima: fs.readFileSync('wwwroot/src/clima.js', 'utf8') };
    const c = vm.createContext({ modoVisitante: true, currentToken: 'sessão-antiga-fictícia', fetch() { assert.fail('consulta autenticada no visitante'); } });
    for (const [nome, arquivo] of Object.entries({ carregarHistorico: 'app', carregarProdutosGenericos: 'app', carregarCombos: 'app', definirDicaDoDia: 'app', carregarAjusteHistorico: 'app', iniciarMapaInline: 'mapa', usarMinhaLocalizacao: 'mapa', buscarEnderecoDoPonto: 'mapa', chamarApiGeocodificar: 'mapa', buscarClima: 'clima' })) {
        vm.runInContext(funcaoDaFonte(fontes[arquivo], nome), c);
        await c[nome]({});
    }
});
test('submit visitante usa cálculo público sem autorização, mapa, produtos ou histórico', async () => {
    let chamada;
    let previa = false;
    const campos = { nomeEvento: { value: 'Teste visitante' }, qtdHomens: { value: '6' }, qtdMulheres: { value: '2' }, qtdCriancas: { value: '1' }, dataEvento: { value: '' }, localEvento: { value: 'não enviar' }, horarioEvento: { value: '' }, calcCarvao: { checked: true }, margemExtra: { value: '0' }, usarHistorico: { checked: true }, 'btn-submit-churras': {} };
    const c = vm.createContext({ modoVisitante: true, currentToken: 'sessão-antiga-fictícia', churrascoEditandoId: null, comboSelecionadoId: '', salvandoChurrasco: false, pontoLocal: { latitude: -30, longitude: -51 }, API_URL: '/api', document: { getElementById: id => campos[id] },
        normalizarHora: () => null, duracaoDoSlider: () => 4, lerDadosDoWizard: () => ({}), restricoesNormalizadas: () => ({}), obterSelecionados: g => g === 'bovino' ? [0] : [], validarWizardCompleto: () => true,
        fetch: async (url, opcoes) => { chamada = { url, opcoes }; return { ok: true, status: 200, json: async () => ({ nomeEvento: 'Teste visitante', listaDeCompras: [] }) }; },
        abrirPreviaVisitante: () => { previa = true; }, medirFimDoCalculo() {}, showToast: texto => assert.fail(texto), console });
    vm.runInContext(funcaoDaFonte(fonteApp, 'criarChurrasco'), c);
    await c.criarChurrasco({ preventDefault() {} });
    assert.equal(chamada.url, '/api/calculo');
    assert.equal(chamada.opcoes.headers.Authorization, undefined);
    const payload = JSON.parse(chamada.opcoes.body);
    assert.equal(payload.latitude, null); assert.equal(payload.longitude, null); assert.equal(payload.localEvento, null);
    assert.deepEqual(payload.configuracao.produtosGenericos, []); assert.equal(payload.configuracao.usarHistorico, false);
    assert.equal(previa, true);
});
