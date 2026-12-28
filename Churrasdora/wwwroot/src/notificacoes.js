const DESTINOS_NOTIFICACAO = {
    home: { secao: 'home-section', acao: 'Ver Início', dica: 'Ir para o Início' },
    calculadora: { secao: 'calculator-section', acao: 'Criar churrasco', dica: 'Ir para Novo churrasco' },
    historico: { secao: 'history-section', acao: 'Ver histórico', dica: 'Ir para o Histórico' },
    perfil: { secao: 'profile-section', acao: 'Ver perfil', dica: 'Ir para o Perfil' },
    combos: { secao: 'combos-section', acao: 'Ver Meus combos', dica: 'Ir para Meus combos' }
};
const TAMANHO_MINIMO_TITULO_NOTIF = 11;

const ICONE_NOTIFICACAO = { churrasco: 'check_circle', lembrete: 'event', novidade: 'celebration' };
const INTERVALO_NOTIFICACOES_MS = 5 * 60 * 1000;

let notificacoes = [];
let notificacoesCarregadasEm = 0;
let versaoNotificacoes = 0;
let timerNotificacoes = null;

function notificacoesDisponiveis() {
    return !modoVisitante && !!currentToken && localStorage.getItem('isSuperAdmin') !== 'true';
}

function tempoRelativo(iso) {
    const data = new Date(iso);
    if (isNaN(data.getTime())) return '';
    const minutos = Math.floor((Date.now() - data.getTime()) / 60000);
    if (minutos < 1) return 'agora';
    if (minutos < 60) return `há ${minutos} min`;
    const horas = Math.floor(minutos / 60);
    if (horas < 24) return `há ${horas} h`;
    const dias = Math.floor(horas / 24);
    if (dias < 7) return `há ${dias} d`;
    return data.toLocaleDateString('pt-BR');
}

const TITULO_NOTIFICACAO_PAGAMENTO = 'Pagamento informado';

function acaoDaNotificacao(n) {
    if (!n.destino) return null;
    if (n.destino.startsWith('churrasco:')) return { texto: 'Ver churrasco', dica: 'Abrir os detalhes do churrasco' };
    if (n.destino.startsWith('convidados:') && n.titulo === TITULO_NOTIFICACAO_PAGAMENTO) return { texto: 'Ver pagamentos', dica: 'Abrir a divisão do churrasco' };
    if (n.destino.startsWith('convidados:')) return { texto: 'Ver respostas', dica: 'Abrir a lista de convidados do churrasco' };
    const destino = DESTINOS_NOTIFICACAO[n.destino];
    return destino ? { texto: destino.acao, dica: destino.dica } : null;
}

// O título nunca quebra: encolhe a fonte até caber (até um mínimo) e só então corta com reticências.
function ajustarTitulosNotificacoes() {
    document.querySelectorAll('#sino-lista .sino-titulo-texto').forEach(el => {
        el.style.fontSize = '';
        el.removeAttribute('title');
        let tamanho = parseFloat(getComputedStyle(el).fontSize);
        while (el.scrollWidth > el.clientWidth && tamanho > TAMANHO_MINIMO_TITULO_NOTIF) {
            tamanho -= 0.5;
            el.style.fontSize = `${tamanho}px`;
        }
        if (el.scrollWidth > el.clientWidth) el.title = el.textContent;
    });
}

async function carregarNotificacoes() {
    if (telaAtiva() === 'checklist-section' || checklistSemConexao()) return;
    if (!notificacoesDisponiveis()) return;
    // Uma remoção/leitura feita enquanto a resposta viaja deixaria essa resposta desatualizada.
    const versao = versaoNotificacoes;
    try {
        const res = await fetch(`${API_URL}/notificacoes`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
        if (!res.ok) return;
        const data = await res.json();
        if (versao !== versaoNotificacoes) return;
        notificacoes =Array.isArray(data.itens) ? data.itens : [];
        notificacoesCarregadasEm = Date.now();
    } catch (err) {
        return;
    }
    atualizarBadgeNotificacoes();
    if (painelNotificacoesAberto()) renderizarPainelNotificacoes();
}

function atualizarBadgeNotificacoes() {
    const badge = document.getElementById('sino-badge');
    if (!badge) return;
    const naoLidas = notificacoes.filter(n => !n.lida).length;
    badge.hidden = naoLidas === 0;
    badge.textContent = naoLidas > 99 ? '99+' : String(naoLidas);
    document.getElementById('sino-bell')?.setAttribute('aria-label', naoLidas ? `Notificações (${naoLidas} não lidas)` : 'Notificações');
}

function painelNotificacoesAberto() {
    return document.getElementById('sino-panel')?.classList.contains('aberto') === true;
}

function renderizarPainelNotificacoes() {
    const lista = document.getElementById('sino-lista');
    if (!lista) return;
    const naoLidas = notificacoes.filter(n => !n.lida).length;
    document.getElementById('sino-marcar-lidas').hidden = naoLidas === 0;
    document.getElementById('sino-footer').hidden = notificacoes.length === 0;

    if (notificacoes.length === 0) {
        lista.innerHTML = `
            <div class="sino-vazio">
                <span class="material-symbols-outlined" aria-hidden="true">notifications</span>
                <strong>Nenhuma notificação por aqui</strong>
                Avisos dos seus churrascos e novidades do Churrasdora aparecem aqui.
            </div>`;
        return;
    }

    lista.innerHTML = notificacoes.map(n => {
        const tipo = ICONE_NOTIFICACAO[n.tipo] ? n.tipo : 'churrasco';
        const acao = acaoDaNotificacao(n);
        return `
            <div class="sino-item sino-tipo-${tipo}${n.lida ? '' : ' nao-lida'}" role="button" tabindex="0" data-sino-id="${escapeHtml(n.id)}"${acao ? ` title="${escapeHtml(acao.dica)}"` : ''}>
                <span class="sino-icone"><span class="material-symbols-outlined" aria-hidden="true">${ICONE_NOTIFICACAO[tipo]}</span></span>
                <div class="sino-corpo">
                    ${tipo === 'novidade' ? '<span class="sino-etiqueta">Novidade</span>' : ''}
                    <div class="sino-titulo">${n.lida ? '' : '<span class="sino-ponto"></span>'}<span class="sino-titulo-texto">${escapeHtml(n.titulo)}</span></div>
                    <div class="sino-texto">${escapeHtml(n.texto)}</div>
                    <div class="sino-rodape-item"><span>${tempoRelativo(n.data)}</span>${acao ? `<span class="sino-acao">${escapeHtml(acao.texto)}<span class="material-symbols-outlined" aria-hidden="true">chevron_right</span></span>` : ''}</div>
                </div>
                <button type="button" class="sino-remover" data-sino-remover="${escapeHtml(n.id)}" aria-label="Remover notificação" title="Remover">
                    <span class="material-symbols-outlined" aria-hidden="true">close</span>
                </button>
            </div>`;
    }).join('');
    ajustarTitulosNotificacoes();
}

function abrirPainelNotificacoes() {
    const painel = document.getElementById('sino-panel');
    if (!painel) return;
    renderizarPainelNotificacoes();
    painel.classList.add('aberto');
    const sino = document.getElementById('sino-bell');
    sino?.classList.add('aberto');
    sino?.setAttribute('aria-expanded', 'true');
    carregarNotificacoes();
}

function fecharPainelNotificacoes() {
    document.getElementById('sino-panel')?.classList.remove('aberto');
    const sino = document.getElementById('sino-bell');
    sino?.classList.remove('aberto');
    sino?.setAttribute('aria-expanded', 'false');
}

function alternarPainelNotificacoes(event) {
    event?.stopPropagation();
    if (painelNotificacoesAberto()) fecharPainelNotificacoes();
    else abrirPainelNotificacoes();
}

async function chamarApiNotificacoes(caminho, metodo) {
    try {
        const res = await fetch(`${API_URL}/notificacoes${caminho}`, { method: metodo, headers: { 'Authorization': `Bearer ${currentToken}` } });
        return res.ok;
    } catch (err) {
        return false;
    }
}

async function abrirNotificacao(id) {
    const n = notificacoes.find(item => item.id === id);
    if (!n) return;
    if (!n.destino) {
        if (!n.lida) {
            n.lida = true;
            versaoNotificacoes++;
            atualizarBadgeNotificacoes();
            chamarApiNotificacoes(`/${encodeURIComponent(id)}/lida`, 'POST');
        }
        renderizarPainelNotificacoes();
        return;
    }
    // Quem clicou para ir até a tela já viu o aviso: ele sai do painel.
    removerNotificacao(id);
    fecharPainelNotificacoes();

    await abrirDestinoDaNotificacao(n.destino, n.titulo);
}

async function abrirDestinoDaNotificacao(destino, titulo) {
    if (destino.startsWith('churrasco:')) {
        await abrirChurrascoPorId(destino.slice('churrasco:'.length));
    } else if (destino.startsWith('convidados:')) {
        const idChurrasco = destino.slice('convidados:'.length);
        if (titulo === TITULO_NOTIFICACAO_PAGAMENTO) await abrirDivisaoPorId(idChurrasco);
        else await abrirConvidadosPorId(idChurrasco);
    } else if (DESTINOS_NOTIFICACAO[destino]) {
        navigate(DESTINOS_NOTIFICACAO[destino].secao);
    }
}

async function carregarChurrascoPorId(id) {
    let churras = churrascosCarregados.find(c => c.id === id);
    if (!churras) {
        try {
            const res = await fetch(`${API_URL}/churrasco/${encodeURIComponent(id)}`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
            if (res.ok) churras = await res.json();
        } catch (err) {
            churras = null;
        }
    }
    if (!churras) showToast('Esse churrasco não existe mais.', 'error');
    return churras || null;
}

async function abrirChurrascoPorId(id) {
    const churras = await carregarChurrascoPorId(id);
    if (churras) abrirDetalhes(churras);
}

async function abrirConvidadosPorId(id) {
    const churras = await carregarChurrascoPorId(id);
    if (churras) abrirConvidados(churras, 'history-section');
}

async function abrirDivisaoPorId(id) {
    const churras = await carregarChurrascoPorId(id);
    if (churras) abrirDivisao(churras, 'history-section');
}

async function removerNotificacao(id) {
    notificacoes = notificacoes.filter(n => n.id !== id);
    versaoNotificacoes++;
    atualizarBadgeNotificacoes();
    renderizarPainelNotificacoes();
    if (!await chamarApiNotificacoes(`/${encodeURIComponent(id)}`, 'DELETE')) carregarNotificacoes();
}

async function marcarTodasNotificacoesLidas() {
    notificacoes.forEach(n => { n.lida = true; });
    versaoNotificacoes++;
    atualizarBadgeNotificacoes();
    renderizarPainelNotificacoes();
    if (!await chamarApiNotificacoes('/lidas', 'POST')) carregarNotificacoes();
}

async function limparNotificacoes() {
    notificacoes = [];
    versaoNotificacoes++;
    atualizarBadgeNotificacoes();
    renderizarPainelNotificacoes();
    if (!await chamarApiNotificacoes('', 'DELETE')) carregarNotificacoes();
}

function configurarNotificacoes() {
    const lista = document.getElementById('sino-lista');
    if (lista) {
        lista.addEventListener('click', (event) => {
            const remover = event.target.closest('[data-sino-remover]');
            if (remover) {
                event.stopPropagation();
                removerNotificacao(remover.dataset.sinoRemover);
                return;
            }
            const item = event.target.closest('[data-sino-id]');
            if (item) abrirNotificacao(item.dataset.sinoId);
        });
        lista.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            const item = event.target.closest('[data-sino-id]');
            if (!item || event.target !== item) return;
            event.preventDefault();
            abrirNotificacao(item.dataset.sinoId);
        });
    }

    document.addEventListener('click', (event) => {
        if (!painelNotificacoesAberto()) return;
        if (event.target.closest('#sino-panel') || event.target.closest('#sino-bell')) return;
        fecharPainelNotificacoes();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && painelNotificacoesAberto()) {
            fecharPainelNotificacoes();
            document.getElementById('sino-bell')?.focus();
        }
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && notificacoesDisponiveis() && Date.now() - notificacoesCarregadasEm > 60000) carregarNotificacoes();
    });
}

function iniciarNotificacoes() {
    const sino = document.getElementById('sino-bell');
    if (sino) sino.hidden = !notificacoesDisponiveis();
    clearInterval(timerNotificacoes);
    timerNotificacoes = null;
    if (!notificacoesDisponiveis()) return;
    timerNotificacoes = setInterval(() => {
        if (document.visibilityState === 'visible') carregarNotificacoes();
    }, INTERVALO_NOTIFICACOES_MS);
}

function limparEstadoNotificacoes() {
    clearInterval(timerNotificacoes);
    timerNotificacoes = null;
    notificacoes = [];
    notificacoesCarregadasEm = 0;
    fecharPainelNotificacoes();
    atualizarBadgeNotificacoes();
}
