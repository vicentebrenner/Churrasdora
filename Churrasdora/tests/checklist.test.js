const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const fonte = fs.readFileSync('wwwroot/src/app.js', 'utf8');
function funcao(nome) {
    const inicio = fonte.search(new RegExp(`(?:async )?function ${nome}\\(`));
    assert.ok(inicio >= 0);
    return fonte.slice(inicio, fonte.indexOf('\n}', inicio) + 2);
}
function ambiente(falha = false, status = 200) {
    const chamadas = [];
    const itens = Array.from({ length: 5 }, (_, n) => ({ id: 'item-' + n, quantidade: n + 1, comprado: false, quantidadeComprada: 0, quantidadeSobra: .1, faltou: false }));
    const c = vm.createContext({
        TypeError, navigator: { onLine: true }, localStorage: { getItem: () => 'fictício' },
        OfflineChecklist: { usuario: () => 'conta', ler: () => ({ fila: [] }), enviar: fn => fn(), alterar: async () => !falha },
        AVISO_EDICAO_OFFLINE: 'Sem conexão', checklistSemConexao: () => false, definirConexaoChecklist() {},
        chamadas, itens, tela: 'checklist-section', currentToken: 'fictício', modoVisitante: false,
        churrascoChecklistAtual: { id: 'churrasco', listaDeCompras: itens },
        telaAtiva() { return c.tela; }, renderizarChecklist() {}, aplicarEstiloItemComprado() {}, atualizarChecklistResumo() {}, ehItemParcial: () => false,
        setTimeout(fn) { c.timer = fn; return 1; }, clearTimeout() { c.timer = null; }, showToast: (texto, tipo) => chamadas.push({ texto, tipo }),
        logout() { c.currentToken = null; chamadas.push({ logout: true }); },
        fetch: async (url, opcoes) => { chamadas.push({ url, opcoes }); if (falha) throw new TypeError('Failed to fetch'); return { ok: status === 200, status, json: async () => ({ mensagem: 'Erro do servidor em português.' }) }; },
        carregarHistorico() { c.fetch('/api/churrasco'); c.fetch('/api/notificacoes'); }
    });
    vm.runInContext('let historicoDesatualizado = false; let salvamentosChecklistPendentes = 0; let timerRecarregarHistorico = null;', c);
    for (const nome of ['salvarMarcaChecklist', 'definirCompradoLocal', 'recarregarHistoricoSeNecessario', 'agendarRecarregarHistorico', 'alternarItemComprado', 'alternarItensComprados', 'alternarTodosItens']) vm.runInContext(funcao(nome), c);
    return c;
}
test('cinco itens não recarregam durante o checklist; sair atualiza uma vez', async () => {
    const c = ambiente();
    await Promise.all(c.itens.map(i => c.alternarItemComprado(i.id, true)));
    assert.equal(c.chamadas.filter(x => x.url && !x.opcoes).length, 0);
    assert.equal(c.chamadas.filter(x => x.opcoes?.method === 'PATCH').length, 5);
    c.tela = 'history-section';
    c.recarregarHistoricoSeNecessario(); c.recarregarHistoricoSeNecessario();
    assert.equal(c.chamadas.filter(x => x.url === '/api/churrasco').length, 1);
    assert.equal(c.chamadas.filter(x => x.url === '/api/notificacoes').length, 1);
});
test('marcar todos envia um PATCH com todos os IDs e preserva as sobras', async () => {
    const c = ambiente();
    await c.alternarTodosItens();
    assert.equal(c.chamadas.length, 1);
    assert.equal(c.chamadas[0].url, '/api/churrasco/churrasco/itens/comprado');
    assert.equal(JSON.parse(c.chamadas[0].opcoes.body).ids.length, 5);
    assert.ok(c.itens.every(i => i.comprado && i.quantidadeComprada === i.quantidade && i.quantidadeSobra === .1));
});
test('falha de rede e armazenamento indisponível revertem o lote sem logout', async () => {
    const c = ambiente(true);
    await c.alternarTodosItens();
    assert.ok(c.itens.every(i => !i.comprado && i.quantidadeComprada === 0));
    assert.ok(c.chamadas.some(x => x.texto === 'Não consegui guardar a marca neste aparelho. Tente de novo com conexão.'));
    assert.ok(!c.chamadas.some(x => x.logout));
});
test('401 encerra sessão; modo visitante não dispara o lote', async () => {
    const c = ambiente(false, 401);
    await c.alternarTodosItens();
    assert.equal(c.chamadas.filter(x => x.logout).length, 1);
    c.chamadas.length = 0; c.modoVisitante = true;
    await c.alternarTodosItens();
    assert.equal(c.chamadas.length, 0);
});
test('Como foi mantém o recarregamento agendado fora do checklist', () => {
    const c = ambiente(); c.tela = 'comofoi-section';
    c.agendarRecarregarHistorico();
    assert.equal(c.chamadas.length, 0);
    c.timer();
    assert.equal(c.chamadas.filter(x => x.url === '/api/churrasco').length, 1);
});
