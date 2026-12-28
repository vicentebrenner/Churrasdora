const API_BASE_URL = '/api';

window.addEventListener('unhandledrejection', (event) => {
    console.error('Erro não tratado:', event.reason);
    if (typeof Swal !== 'undefined') {
        Swal.fire('Erro inesperado', 'Ocorreu um erro inesperado. Tente novamente.', 'error');
    }
});

function formatarMoeda(valor) {
    return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

document.addEventListener('DOMContentLoaded', () => {
    verificarAcesso();
});

// O check de localStorage abaixo não é segurança de verdade -- o gate real é a confirmação do backend (fetchAdmin abaixo), já que window.location.href não interrompe a execução do resto do script.
async function verificarAcesso() {
    const token = localStorage.getItem('churras_token');
    const isSuperAdmin = localStorage.getItem('isSuperAdmin');

    if (!token || isSuperAdmin !== 'true') {
        window.location.href = 'index.html';
        return;
    }

    try {
        dashboardCache = await fetchAdmin('/dashboard');
    } catch (error) {
        const msg = document.getElementById('admin-loading-gate-msg');
        if (msg) {
            msg.innerHTML = `${escapeHtml(error.message)}<br><button onclick="verificarAcesso()" style="margin-top:12px; padding:8px 16px; cursor:pointer; border-radius:8px; border:none; background:var(--admin-accent, #ffb4a1); font-weight:600;">Tentar de novo</button>`;
        }
        return;
    }

    document.getElementById('admin-loading-gate')?.remove();
    iniciarPainel();
}

let dashboardCache = null;

function iniciarPainel() {
    setupNavigation();
    carregarDashboard();
    carregarUsuarios();
    carregarContasExcluidas();
    carregarChurrascos();
    carregarCombos();
    carregarProdutos();
    carregarNovidades();
    carregarDicas();
    carregarFeedbacks();
    carregarLogs();
    setupFilters();
    setupBuscas();
    setupFiltroFeedbacks();
    setupFiltroLogs();
    setupNotificacoes();
    setupModals();
    setupMonitor();

    const btnAdicionarDica = document.getElementById('btnAdicionarDica');
    if (btnAdicionarDica) btnAdicionarDica.addEventListener('click', adicionarDica);

    const btnAdicionarCombo = document.getElementById('btnAdicionarCombo');
    if (btnAdicionarCombo) btnAdicionarCombo.addEventListener('click', () => abrirEditorCombo(null));

    const btnAdicionarProduto = document.getElementById('btnAdicionarProduto');
    if (btnAdicionarProduto) btnAdicionarProduto.addEventListener('click', () => abrirEditorProduto(null));

    const btnAdicionarNovidade = document.getElementById('btnAdicionarNovidade');
    if (btnAdicionarNovidade) btnAdicionarNovidade.addEventListener('click', () => abrirEditorNovidade(null));
}

const MENSAGENS_POR_STATUS = {
    400: 'Não foi possível concluir: dados inválidos.',
    404: 'Não encontrado — pode já ter sido removido por outra sessão.',
    409: 'Conflito: essa informação já existe ou está em uso.',
    422: 'Não foi possível concluir: verifique os dados enviados.',
    500: 'Erro interno do servidor. Tente novamente em instantes.',
    502: 'Servidor fora do ar no momento. Tente novamente em instantes.',
    503: 'Servidor indisponível no momento. Tente novamente em instantes.'
};

async function fetchAdmin(endpoint, options = {}) {
    const token = localStorage.getItem('churras_token');

    if (!options.headers) {
        options.headers = {};
    }

    options.headers['Authorization'] = `Bearer ${token}`;
    options.headers['Content-Type'] = 'application/json';

    let response;
    try {
        response = await fetch(`${API_BASE_URL}/admin${endpoint}`, options);
    } catch (error) {
        console.error('Falha de rede:', error);
        throw new Error('Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.');
    }

    if (response.status === 401 || response.status === 403) {
        localStorage.clear();
        window.location.href = 'index.html';
        throw new Error('Sua sessão expirou. Faça login novamente.');
    }

    const isJson = response.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await response.json() : null;

    if (!response.ok) {
        const mensagem = data?.mensagem || MENSAGENS_POR_STATUS[response.status] || `Não foi possível completar a ação (erro ${response.status}).`;
        console.error('API Error:', response.status, mensagem);
        throw new Error(mensagem);
    }

    return data;
}

function irParaSecaoAdmin(destino, filtroStatusValor = '') {
    const navItem = document.querySelector(`.nav-item[data-target="${destino}"]`);
    if (navItem) navItem.click();

    if (destino === 'churrascos') {
        const filtroStatus = document.getElementById('filtroStatus');
        if (filtroStatus) {
            filtroStatus.value = filtroStatusValor;
            filtroStatus.dispatchEvent(new Event('change'));
        }
    }
}

async function atualizarSecao(botaoId, funcaoCarregar) {
    const botao = document.getElementById(botaoId);
    const icone = botao?.querySelector('.material-symbols-outlined');

    if (icone) icone.classList.add('spinning');
    if (botao) botao.disabled = true;

    try {
        await funcaoCarregar();
    } finally {
        if (icone) icone.classList.remove('spinning');
        if (botao) botao.disabled = false;
    }
}

function setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.admin-section');
    const btnMenuMobile = document.getElementById('btnMenuMobile');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');

    const definirSidebarAberta = aberta => {
        sidebar.classList.toggle('open', aberta);
        if (overlay) overlay.classList.toggle('active', aberta);
        document.body.classList.toggle('sidebar-aberta', aberta);
    };
    const fecharSidebarMobile = () => definirSidebarAberta(false);

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            navItems.forEach(nav => nav.classList.remove('active'));
            sections.forEach(sec => sec.classList.remove('active'));

            item.classList.add('active');
            const targetId = `sec-${item.getAttribute('data-target')}`;
            document.getElementById(targetId).classList.add('active');

            if (window.innerWidth <= 768) {
                fecharSidebarMobile();
            }
        });
    });

    if (btnMenuMobile) {
        btnMenuMobile.addEventListener('click', () => definirSidebarAberta(!sidebar.classList.contains('open')));
    }

    if (overlay) {
        overlay.addEventListener('click', fecharSidebarMobile);
    }

    document.addEventListener('keydown', evento => {
        if (evento.key === 'Escape' && sidebar.classList.contains('open')) fecharSidebarMobile();
    });

    window.addEventListener('resize', () => {
        if (window.innerWidth > 768) fecharSidebarMobile();
    });

    document.getElementById('btnSair').addEventListener('click', () => {
        Swal.fire({
            title: 'Sair do Painel?',
            text: 'Deseja realmente encerrar a sessão de Super Admin?',
            icon: 'question',
            showCancelButton: true,
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ff5252',
            cancelButtonColor: '#1e1e1e',
            confirmButtonText: 'Sim, sair'
        }).then((result) => {
            if (result.isConfirmed) {
                localStorage.removeItem('churras_token');
                localStorage.removeItem('churras_email');
                localStorage.removeItem('churras_name');
                localStorage.removeItem('isSuperAdmin');
                window.location.href = 'index.html';
            }
        });
    });
}

const METRICA_FONTE_MAX_PX = 24;
const METRICA_FONTE_MIN_PX = 14;

function ajustarFonteParaCaber(el, tamanhoMax, tamanhoMin) {
    if (!el) return;
    el.style.fontSize = tamanhoMax + 'px';
    let tamanho = tamanhoMax;
    while (el.scrollWidth > el.clientWidth && tamanho > tamanhoMin) {
        tamanho -= 1;
        el.style.fontSize = tamanho + 'px';
    }
}

function definirValorMetrica(id, texto) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = texto;
    el.title = texto;
    ajustarFonteParaCaber(el, METRICA_FONTE_MAX_PX, METRICA_FONTE_MIN_PX);
}

window.addEventListener('resize', () => {
    document.querySelectorAll('.metric-info .value').forEach(el =>
        ajustarFonteParaCaber(el, METRICA_FONTE_MAX_PX, METRICA_FONTE_MIN_PX));
});

async function carregarDashboard() {
    try {
        const data = dashboardCache ?? await fetchAdmin('/dashboard');
        dashboardCache = null;

        definirValorMetrica('dashTotalUsuarios', data.totalUsuarios);
        definirValorMetrica('dashTotalChurrascos', data.totalChurrascos);
        definirValorMetrica('dashFuturos', data.churrascosFuturos);
        definirValorMetrica('dashPassados', data.churrascosPassados);

        definirValorMetrica('dashCarne', `${(data.totalCarneKg || 0).toString().replace('.', ',')} kg`);
        definirValorMetrica('dashPessoas', data.totalPessoas || 0);
        definirValorMetrica('dashValor', `R$ ${formatarMoeda(data.valorTotalEstimado || 0)}`);
    } catch (error) {
        Swal.fire('Erro', 'Não foi possível carregar as métricas do dashboard', 'error');
    }
}

let usuariosAtuais = [];

async function carregarUsuarios() {
    try {
        usuariosAtuais = await fetchAdmin('/usuarios');
        const filtroUsuario = document.getElementById('filtroUsuario');

        filtroUsuario.innerHTML = '<option value="">Todos os usuários</option>';
        usuariosAtuais.forEach(u => {
            const option = document.createElement('option');
            option.value = u.id;
            option.textContent = u.nome;
            filtroUsuario.appendChild(option);
        });

        renderizarTabelaUsuarios(filtrarUsuarios(usuariosAtuais));
        atualizarBadgeNotificacoes();
    } catch (error) {
        console.error(error);
        Swal.fire('Erro', error.message || 'Não foi possível carregar a lista de usuários.', 'error');
    }
}

function normalizarBusca(texto) {
    return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function contemBusca(termo, ...textos) {
    const alvo = normalizarBusca(textos.join(' '));
    return normalizarBusca(termo).split(/\s+/).every(palavra => alvo.includes(palavra));
}

function linhaBuscaVazia(colunas) {
    return `
        <tr><td colspan="${colunas}" class="table-empty-state">
            <span class="material-symbols-outlined">filter_list</span>
            Nada encontrado com esse filtro.
        </td></tr>`;
}

function termoDaBusca(inputId) {
    return document.getElementById(inputId)?.value.trim() || '';
}

const DIA_MS = 24 * 60 * 60 * 1000;

function usuarioNoFiltro(u, cadastro, situacao, agora) {
    const criacao = new Date(u.dataCriacao);
    if (cadastro === 'hoje' && criacao.toDateString() !== agora.toDateString()) return false;
    if (Number(cadastro) && agora - criacao > Number(cadastro) * DIA_MS) return false;

    if (situacao === 'online') return u.online;
    if (situacao === 'sem-churrasco') return u.totalChurrascos === 0;
    if (situacao === 'com-churrasco') return u.totalChurrascos > 0;
    if (situacao === 'inativo') return !u.online && agora - new Date(u.ultimaAtividade || u.dataCriacao) > 30 * DIA_MS;
    return true;
}

function ordenarUsuarios(usuarios, ordem) {
    const porNome = (a, b) => (a.nome || '').localeCompare(b.nome || '', 'pt-BR');
    const maiorPrimeiro = valor => (a, b) => valor(b) - valor(a) || porNome(a, b);
    const comparar = {
        nome: porNome,
        acesso: maiorPrimeiro(u => new Date(u.ultimaAtividade || 0)),
        churrascos: maiorPrimeiro(u => u.totalChurrascos)
    }[ordem] || maiorPrimeiro(u => new Date(u.dataCriacao || 0));
    return [...usuarios].sort(comparar);
}

function filtrarUsuarios(usuarios) {
    const termo = termoDaBusca('buscaUsuarios');
    const valor = id => document.getElementById(id).value;
    const agora = new Date();
    const filtrados = usuarios.filter(u => contemBusca(termo, u.nome, u.email)
        && usuarioNoFiltro(u, valor('filtroCadastroUsuarios'), valor('filtroSituacaoUsuarios'), agora));
    document.getElementById('contadorUsuarios').textContent = filtrados.length === usuarios.length
        ? `${usuarios.length} usuários`
        : `${filtrados.length} de ${usuarios.length} usuários`;
    return ordenarUsuarios(filtrados, valor('ordemUsuarios'));
}

function renderizarTabelaUsuarios(usuarios) {
    const tbody = document.getElementById('listaUsuarios');
    tbody.innerHTML = '';

    if (usuarios.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5" class="table-empty-state">
                <span class="material-symbols-outlined">person_off</span>
                Nenhum usuário encontrado.
            </td></tr>`;
        return;
    }

    usuarios.forEach(u => {
        const tr = document.createElement('tr');
        if (u.online) {
            tr.classList.add('usuario-online');
            tr.title = 'Online agora';
        }

        const initial = u.nome ? u.nome.charAt(0).toUpperCase() : '?';

        const dataCriacaoStr = u.dataCriacao ? new Date(u.dataCriacao).toLocaleDateString('pt-BR') : 'N/D';

        tr.innerHTML = `
            <td data-label="Usuário">
                <div class="user-cell">
                    <div class="user-avatar">${initial}</div>
                    <div class="user-details">
                        <span class="user-name">${escapeHtml(u.nome)}</span>
                        <span class="user-email">${escapeHtml(u.email)}</span>
                    </div>
                </div>
            </td>
            <td data-label="Cadastro">${dataCriacaoStr}</td>
            <td data-label="Último acesso">${u.online ? 'Online agora' : formatarDataHora(u.ultimaAtividade)}</td>
            <td data-label="Qtd Churrascos"><span class="badge primary">${u.totalChurrascos} eventos</span></td>
            <td data-label="Ações">
                <div class="action-buttons">
                    <button class="btn-icon" title="Editar" onclick="abrirModalEditarUsuario('${u.id}', '${escapeAttr(u.nome)}', '${escapeAttr(u.email)}')">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button class="btn-icon" title="Alterar Senha" onclick="abrirModalSenha('${u.id}')">
                        <span class="material-symbols-outlined">key</span>
                    </button>
                    <button class="btn-icon" title="Enviar link de redefinição de senha" onclick="enviarRedefinicaoSenha('${u.id}', '${escapeAttr(u.email)}')">
                        <span class="material-symbols-outlined">forward_to_inbox</span>
                    </button>
                    <button class="btn-icon danger" title="Excluir Usuário" onclick="excluirUsuario('${u.id}', '${escapeAttr(u.nome)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function setupBuscas() {
    const renderizarPorBusca = {
        buscaUsuarios: () => renderizarTabelaUsuarios(filtrarUsuarios(usuariosAtuais)),
        buscaPrecos: renderizarLinhasPrecos,
        buscaDicas: () => renderizarTabelaDicas(dicasAtuais),
        buscaProdutos: renderizarTabelaProdutos,
        buscaFeedbacks: () => renderizarTabelaFeedbacks(filtrarFeedbacks(feedbacksAtuais)),
        buscaLogs: () => renderizarTabelaLogs(filtrarLogs(logsAtuais))
    };
    Object.entries(renderizarPorBusca).forEach(([id, renderizar]) =>
        document.getElementById(id)?.addEventListener('input', renderizar));
    ['ordemUsuarios', 'filtroCadastroUsuarios', 'filtroSituacaoUsuarios'].forEach(id =>
        document.getElementById(id).addEventListener('change', renderizarPorBusca.buscaUsuarios));
}

let contasExcluidasAtuais = [];

async function carregarContasExcluidas() {
    try {
        contasExcluidasAtuais = await fetchAdmin('/contas-excluidas');
        atualizarBadgeNotificacoes();
    } catch (error) {
        console.error(error);
    }
}

const NOTIF_LAST_SEEN_KEY = 'admin_notif_last_seen';
const NOTIF_DISMISSED_KEY = 'admin_notif_dismissed';

function obterUltimaVisualizacaoNotificacoes() {
    let valor = localStorage.getItem(NOTIF_LAST_SEEN_KEY);
    if (!valor) {
        valor = new Date().toISOString();
        localStorage.setItem(NOTIF_LAST_SEEN_KEY, valor);
    }
    return new Date(valor);
}

function obterNotificacoesDispensadas() {
    try {
        const raw = localStorage.getItem(NOTIF_DISMISSED_KEY);
        return new Set(raw ? JSON.parse(raw) : []);
    } catch {
        return new Set();
    }
}

function salvarNotificacoesDispensadas(dispensadas) {
    localStorage.setItem(NOTIF_DISMISSED_KEY, JSON.stringify([...dispensadas]));
}

function obterEventosNotificaveis() {
    const ultimaVisualizacao = obterUltimaVisualizacaoNotificacoes();
    const dispensadas = obterNotificacoesDispensadas();

    const cadastros = usuariosAtuais
        .filter(u => u.dataCriacao && new Date(u.dataCriacao) > ultimaVisualizacao)
        .map(u => ({ chave: `cadastro:${u.id}`, tipo: 'cadastro', nome: u.nome, email: u.email, data: u.dataCriacao }));

    const exclusoes = contasExcluidasAtuais
        .filter(c => c.dataExclusao && new Date(c.dataExclusao) > ultimaVisualizacao)
        .map(c => ({ chave: `exclusao:${c.id}`, tipo: 'exclusao', nome: c.nome, email: c.email, data: c.dataExclusao }));

    return [...cadastros, ...exclusoes]
        .filter(ev => !dispensadas.has(ev.chave))
        .sort((a, b) => new Date(b.data) - new Date(a.data));
}

function atualizarBadgeNotificacoes() {
    const novos = obterEventosNotificaveis();
    const badges = [document.getElementById('notifBadgeDesktop'), document.getElementById('notifBadgeMobile')];
    badges.forEach(badge => {
        if (!badge) return;
        badge.hidden = novos.length === 0;
        badge.textContent = novos.length > 99 ? '99+' : String(novos.length);
    });
}

function renderizarPainelNotificacoes(eventos) {
    const lista = document.getElementById('notifPanelLista');
    if (!lista) return;

    if (eventos.length === 0) {
        lista.innerHTML = '<div class="notif-empty">Nenhuma novidade por aqui.</div>';
        return;
    }

    const itensHtml = eventos.map(ev => {
        const ehExclusao = ev.tipo === 'exclusao';
        const icone = ehExclusao ? 'person_remove' : 'person_add';
        const rotulo = ehExclusao ? 'Conta excluída' : 'Novo cadastro';
        return `
            <div class="notif-item ${ehExclusao ? 'notif-exclusao' : 'notif-cadastro'}">
                <span class="material-symbols-outlined">${icone}</span>
                <div class="notif-item-texto">
                    <strong>${escapeHtml(ev.nome)}</strong>
                    <span>${rotulo} · ${escapeHtml(ev.email)} · ${formatarDataHora(ev.data)}</span>
                </div>
                <button class="notif-item-remover" title="Remover notificação" onclick="dispensarNotificacao(event, '${escapeAttr(ev.chave)}')">
                    <span class="material-symbols-outlined">delete</span>
                </button>
            </div>
        `;
    }).join('');

    lista.innerHTML = `${itensHtml}
        <div class="notif-panel-footer">
            <button class="notif-clear-all-btn" onclick="limparTodasNotificacoes(event)">Limpar tudo</button>
        </div>`;
}

function dispensarNotificacao(event, chave) {
    event.stopPropagation();
    const dispensadas = obterNotificacoesDispensadas();
    dispensadas.add(chave);
    salvarNotificacoesDispensadas(dispensadas);
    atualizarBadgeNotificacoes();
    renderizarPainelNotificacoes(obterEventosNotificaveis());
}

function limparTodasNotificacoes(event) {
    event.stopPropagation();
    const dispensadas = obterNotificacoesDispensadas();
    obterEventosNotificaveis().forEach(ev => dispensadas.add(ev.chave));
    salvarNotificacoesDispensadas(dispensadas);
    atualizarBadgeNotificacoes();
    renderizarPainelNotificacoes(obterEventosNotificaveis());
}

function toggleNotifPanel() {
    const panel = document.getElementById('notifPanel');
    if (!panel) return;

    const vaiAbrir = !panel.classList.contains('open');
    if (vaiAbrir) {
        renderizarPainelNotificacoes(obterEventosNotificaveis());
        panel.classList.add('open');
    } else {
        panel.classList.remove('open');
    }
}

function setupNotificacoes() {
    const btnDesktop = document.getElementById('btnNotificacoesDesktop');
    const btnMobile = document.getElementById('btnNotificacoesMobile');
    const panel = document.getElementById('notifPanel');

    [btnDesktop, btnMobile].forEach(btn => {
        if (!btn) return;
        btn.addEventListener('click', (event) => {
            event.stopPropagation();
            toggleNotifPanel();
        });
    });

    document.addEventListener('click', (event) => {
        if (!panel || !panel.classList.contains('open')) return;
        if (panel.contains(event.target)) return;
        if (btnDesktop && btnDesktop.contains(event.target)) return;
        if (btnMobile && btnMobile.contains(event.target)) return;
        panel.classList.remove('open');
    });

    setInterval(() => {
        carregarUsuarios();
        carregarContasExcluidas();
    }, 120000);
}

async function excluirUsuario(id, nome) {
    Swal.fire({
        title: 'Tem certeza?',
        html: `Deseja realmente excluir o usuário <b>${escapeHtml(nome)}</b>?<br><br><span style="color:#ff5252">ATENÇÃO: Todos os churrascos pertencentes a este usuário também serão apagados permanentemente!</span>`,
        icon: 'warning',
        showCancelButton: true,
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252',
        cancelButtonColor: '#1e1e1e',
        confirmButtonText: 'Sim, excluir tudo'
    }).then(async (result) => {
        if (result.isConfirmed) {
            try {
                await fetchAdmin(`/usuarios/${id}`, { method: 'DELETE' });
                Swal.fire('Excluído!', 'Usuário e churrascos removidos com sucesso.', 'success');
                carregarUsuarios();
                carregarChurrascos();
                carregarDashboard();
            } catch (error) {
                Swal.fire('Erro', error.message, 'error');
            }
        }
    });
}

let todosChurrascos = [];
let churrascosPaginaAtual = 1;
let churrascosTotalCount = 0;
const CHURRASCOS_POR_PAGINA = 20;

async function carregarChurrascos(pagina = churrascosPaginaAtual) {
    try {
        const filtroUser = document.getElementById('filtroUsuario');
        const filtroStatus = document.getElementById('filtroStatus');
        const params = new URLSearchParams({ page: pagina, pageSize: CHURRASCOS_POR_PAGINA });
        if (filtroUser && filtroUser.value) params.set('usuarioId', filtroUser.value);
        if (filtroStatus && filtroStatus.value) params.set('status', filtroStatus.value);

        const data = await fetchAdmin(`/churrascos?${params.toString()}`);
        todosChurrascos = data.items;
        churrascosPaginaAtual = data.page;
        churrascosTotalCount = data.totalCount;
        renderizarChurrascos(todosChurrascos);
        atualizarPaginacaoChurrascos();
    } catch (error) {
        console.error(error);
        Swal.fire('Erro', error.message || 'Não foi possível carregar a lista de churrascos.', 'error');
    }
}

function atualizarPaginacaoChurrascos() {
    const totalPaginas = Math.max(1, Math.ceil(churrascosTotalCount / CHURRASCOS_POR_PAGINA));
    const info = document.getElementById('paginaChurrascosInfo');
    const btnAnterior = document.getElementById('btnPaginaAnteriorChurrascos');
    const btnProxima = document.getElementById('btnProximaPaginaChurrascos');
    if (!info || !btnAnterior || !btnProxima) return;

    info.textContent = `Página ${churrascosPaginaAtual} de ${totalPaginas} (${churrascosTotalCount} churrascos)`;
    btnAnterior.disabled = churrascosPaginaAtual <= 1;
    btnProxima.disabled = churrascosPaginaAtual >= totalPaginas;
}

function mudarPaginaChurrascos(delta) {
    carregarChurrascos(churrascosPaginaAtual + delta);
}

function renderizarChurrascos(churrascos) {
    const tbody = document.getElementById('listaChurrascos');
    tbody.innerHTML = '';

    if (churrascos.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5" class="table-empty-state">
                <span class="material-symbols-outlined">outdoor_grill</span>
                Nenhum churrasco encontrado com os filtros atuais.
            </td></tr>`;
        return;
    }

    churrascos.forEach(c => {
        const tr = document.createElement('tr');

        const dataEv = c.dataEvento ? new Date(c.dataEvento + 'T12:00:00').toLocaleDateString('pt-BR') : 'N/D';
        const hoje = new Date().toISOString().split('T')[0];
        const isPassado = c.dataEvento && c.dataEvento < hoje;
        const statusBadge = isPassado
            ? '<span class="badge" style="background:#ba68c8;color:#fff">Realizado</span>'
            : '<span class="badge" style="background:#81c784;color:#fff">Futuro</span>';

        tr.innerHTML = `
            <td data-label="Evento">
                <div style="font-weight: 500;">${escapeHtml(c.nomeEvento)}</div>
                <div style="font-size: 12px; color: var(--admin-text-secondary);">${c.localEvento ? escapeHtml(c.localEvento) : 'Local não informado'}</div>
            </td>
            <td data-label="Dono (Usuário)">
                <div style="font-weight: 500;">${escapeHtml(c.usuarioNome)}</div>
                <div style="font-size: 12px; color: var(--admin-text-secondary);">${escapeHtml(c.usuarioEmail)}</div>
            </td>
            <td data-label="Data">
                <div>${dataEv}</div>
                <div style="margin-top: 4px;">${statusBadge}</div>
            </td>
            <td data-label="Total Kg">${c.totalCarneKg.toFixed(1).replace('.', ',')} kg</td>
            <td data-label="Ações">
                <div class="action-buttons">
                    <button class="btn-icon info" title="Ver Detalhes" onclick="visualizarChurrasco('${c.id}')">
                        <span class="material-symbols-outlined">visibility</span>
                    </button>
                    <button class="btn-icon danger" title="Excluir Churrasco" onclick="excluirChurrasco('${c.id}', '${escapeAttr(c.nomeEvento)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function excluirChurrasco(id, nome) {
    Swal.fire({
        title: 'Excluir Churrasco?',
        text: `Tem certeza que deseja excluir o evento "${nome}"?`,
        icon: 'warning',
        showCancelButton: true,
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252',
        cancelButtonColor: '#1e1e1e',
        confirmButtonText: 'Sim, excluir'
    }).then(async (result) => {
        if (result.isConfirmed) {
            try {
                await fetchAdmin(`/churrascos/${id}`, { method: 'DELETE' });
                Swal.fire('Excluído!', 'O churrasco foi removido.', 'success');
                carregarChurrascos();
                carregarUsuarios();
                carregarDashboard();
            } catch (error) {
                Swal.fire('Erro', error.message, 'error');
            }
        }
    });
}

function visualizarChurrasco(id) {
    const c = todosChurrascos.find(x => x.id === id);
    if (!c) return;

    const diasSemana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    let dataFormatada = 'N/D';
    if (c.dataEvento) {
        const d = new Date(c.dataEvento + 'T12:00:00');
        dataFormatada = `${d.toLocaleDateString('pt-BR')} (${diasSemana[d.getDay()]})`;
    }
    const horario = c.horarioEvento ? `${escapeHtml(c.horarioEvento)}h` : 'a definir';

    let cardapio = '';
    if (c.listaDeCompras && c.listaDeCompras.length > 0) {
        c.listaDeCompras.forEach(item => {
            const val = item.valorAproximado > 0 ? ` : R$ ${formatarMoeda(item.valorAproximado)}` : '';
            const un = item.unidadeMedida ? ` ${escapeHtml(item.unidadeMedida)}` : '';
            cardapio += `- ${escapeHtml(item.nome)} (${item.quantidade.toFixed(1).replace('.', ',')}${un})${val}\n`;
        });
    } else {
        cardapio = 'Nenhum item registrado.\n';
    }

    const totalAdultos = c.convidados.homens + c.convidados.mulheres;
    const valorPorPessoa = totalAdultos > 0 ? formatarMoeda(c.valorTotal / totalAdultos) : '0,00';

    const pessoasArr = [];
    if (c.convidados.homens > 0) pessoasArr.push(`${c.convidados.homens} Homens`);
    if (c.convidados.mulheres > 0) pessoasArr.push(`${c.convidados.mulheres} Mulheres`);
    if (c.convidados.criancas > 0) pessoasArr.push(`${c.convidados.criancas} Crianças`);
    const restricoes = [
        c.convidados.naoBebemAlcool > 0 ? `${c.convidados.naoBebemAlcool} não bebem álcool` : null,
        c.convidados.naoComemCarne > 0 ? `${c.convidados.naoComemCarne} não comem carne` : null
    ].filter(Boolean);

    let texto = `🔥 ${escapeHtml(c.nomeEvento)} 🔥\n
📅 Data: ${dataFormatada}
⏰ Horário: ${horario}
📍 Local: ${c.localEvento ? escapeHtml(c.localEvento) : 'Não definido'}\n
👥 Pessoas: ${pessoasArr.join(', ')}${restricoes.length ? ` (${restricoes.join(', ')})` : ''}\n
🍖 CARDÁPIO:
${cardapio}
💰 Total estimado total: R$ ${formatarMoeda(c.valorTotal || 0)}
🧾 Valor estimado por pessoa (${totalAdultos} adultos): R$ ${valorPorPessoa}`;

    if (c.convidados.criancas > 0) {
        const valorComCriancas = c.totalPessoas > 0 ? formatarMoeda(c.valorTotal / c.totalPessoas) : '0,00';
        texto += `\nse incluir Crianças:\n🧾 Valor estimado por pessoa (${c.totalPessoas} no total): R$ ${valorComCriancas}`;
    }

    Swal.fire({
        title: 'Detalhes do Churrasco',
        html: `<pre style="text-align:left; font-family:inherit; white-space: pre-wrap; font-size:14px; background: rgba(0,0,0,0.2); padding: 16px; border-radius: 8px; color: var(--admin-text-primary); margin:0;">${texto}</pre>`,
        width: '600px',
        confirmButtonColor: 'var(--admin-accent)',
        confirmButtonText: 'Fechar'
    });
}

function setupFilters() {
    const filtroUser = document.getElementById('filtroUsuario');
    const filtroStatus = document.getElementById('filtroStatus');

    const aplicarFiltros = () => carregarChurrascos(1);

    filtroUser.addEventListener('change', aplicarFiltros);
    filtroStatus.addEventListener('change', aplicarFiltros);
}

function fecharModal(modal) {
    if (modal) modal.classList.remove('active');
}

function setupModals() {
    const overlays = document.querySelectorAll('.admin-modal-overlay');

    document.querySelectorAll('.close-modal').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const modalId = e.currentTarget.getAttribute('data-modal');
            fecharModal(document.getElementById(modalId));
        });
    });

    overlays.forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) fecharModal(overlay);
        });
    });

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        overlays.forEach(overlay => {
            if (overlay.classList.contains('active')) fecharModal(overlay);
        });
    });

    document.getElementById('editUserNome').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') document.getElementById('btnSalvarUsuario').click();
    });
    document.getElementById('editUserEmail').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') document.getElementById('btnSalvarUsuario').click();
    });
    document.getElementById('novaSenhaInput').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') document.getElementById('btnSalvarSenha').click();
    });

    document.getElementById('btnSalvarUsuario').addEventListener('click', async () => {
        const id = document.getElementById('editUserId').value;
        const nome = document.getElementById('editUserNome').value;
        const email = document.getElementById('editUserEmail').value;

        if (!nome || !email) {
            Swal.fire('Aviso', 'Preencha nome e e-mail', 'warning');
            return;
        }

        try {
            await fetchAdmin(`/usuarios/${id}`, {
                method: 'PUT',
                body: JSON.stringify({ nome, email })
            });
            document.getElementById('modalEditarUsuario').classList.remove('active');
            Swal.fire('Sucesso', 'Usuário atualizado!', 'success');
            carregarUsuarios();
            carregarChurrascos();
        } catch (error) {
            Swal.fire('Erro', error.message, 'error');
        }
    });

    document.getElementById('btnSalvarSenha').addEventListener('click', async () => {
        const id = document.getElementById('senhaUserId').value;
        const novaSenha = document.getElementById('novaSenhaInput').value;

        if (!novaSenha || novaSenha.length < 6) {
            Swal.fire('Aviso', 'A senha deve ter pelo menos 6 caracteres', 'warning');
            return;
        }

        try {
            await fetchAdmin(`/usuarios/${id}/senha`, {
                method: 'PUT',
                body: JSON.stringify({ novaSenha })
            });
            document.getElementById('modalAlterarSenha').classList.remove('active');
            Swal.fire('Sucesso', 'Senha alterada com sucesso!', 'success');
            carregarUsuarios();
        } catch (error) {
            Swal.fire('Erro', error.message, 'error');
        }
    });
}

function abrirModalEditarUsuario(id, nome, email) {
    document.getElementById('editUserId').value = id;
    document.getElementById('editUserNome').value = nome;
    document.getElementById('editUserEmail').value = email;
    document.getElementById('modalEditarUsuario').classList.add('active');
    setTimeout(() => document.getElementById('editUserNome').focus(), 50);
}

async function enviarRedefinicaoSenha(id, email) {
    const result = await Swal.fire({
        title: 'Enviar redefinição de senha?',
        html: `Um e-mail com link para criar uma nova senha será enviado para <b>${escapeHtml(email)}</b>.`,
        icon: 'question',
        showCancelButton: true,
        cancelButtonText: 'Cancelar',
        confirmButtonText: 'Enviar'
    });

    if (!result.isConfirmed) return;

    try {
        const data = await fetchAdmin(`/usuarios/${id}/enviar-redefinicao-senha`, { method: 'POST' });
        Swal.fire('Enviado!', data.mensagem, 'success');
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

function abrirModalSenha(id) {
    document.getElementById('senhaUserId').value = id;
    const input = document.getElementById('novaSenhaInput');
    input.value = '';
    input.type = 'password';
    document.getElementById('admin-password-toggle-icon').textContent = 'visibility';
    document.getElementById('modalAlterarSenha').classList.add('active');
    setTimeout(() => input.focus(), 50);
}

function toggleAdminPasswordVisibility() {
    const input = document.getElementById('novaSenhaInput');
    const icon = document.getElementById('admin-password-toggle-icon');
    if (!input || !icon) return;
    if (input.type === 'password') {
        input.type = 'text';
        icon.textContent = 'visibility_off';
    } else {
        input.type = 'password';
        icon.textContent = 'visibility';
    }
}

function setupMonitor() {
    const btnRefresh = document.getElementById('btnRefreshMonitor');
    if (btnRefresh) {
        btnRefresh.addEventListener('click', () => carregarMonitor());
    }

    const btnTestarEmail = document.getElementById('btnTestarEmail');
    if (btnTestarEmail) {
        btnTestarEmail.addEventListener('click', testarEmail);
    }

    const btnForcarScraper = document.getElementById('btnForcarScraper');
    if (btnForcarScraper) {
        btnForcarScraper.addEventListener('click', forcarScrapingAgora);
    }

    const btnForcarBackup = document.getElementById('btnForcarBackup');
    if (btnForcarBackup) {
        btnForcarBackup.addEventListener('click', forcarBackupAgora);
    }

    document.querySelectorAll('.nav-item').forEach(item => {
        const alvo = item.getAttribute('data-target');
        if (alvo === 'monitor' || alvo === 'precos') {
            item.addEventListener('click', () => carregarMonitor());
        }
    });
}

async function testarEmail() {
    const btn = document.getElementById('btnTestarEmail');
    const oldText = btn.innerHTML;
    try {
        btn.innerHTML = '<span class="material-symbols-outlined spinning" style="font-size: 18px;">sync</span>Enviando...';
        btn.disabled = true;

        const data = await fetchAdmin('/testar-email', { method: 'POST', body: '{}' });

        Swal.fire({
            title: 'E-mail enviado!',
            text: data.mensagem,
            icon: 'success',
            confirmButtonColor: 'var(--admin-accent)'
        });
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    } finally {
        btn.innerHTML = oldText;
        btn.disabled = false;
    }
}

async function forcarScrapingAgora() {
    const btn = document.getElementById('btnForcarScraper');
    const oldText = btn.innerHTML;
    try {
        btn.innerHTML = '<span class="material-symbols-outlined spinning" style="font-size: 18px;">sync</span>Iniciando...';
        btn.disabled = true;

        const data = await fetchAdmin('/scraper/forcar', { method: 'POST', body: '{}' });

        Swal.fire({
            title: 'Scraping Iniciado',
            text: data.mensagem,
            icon: 'info',
            confirmButtonColor: 'var(--admin-accent)'
        });

        setTimeout(() => carregarMonitor(), 3000);

    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    } finally {
        btn.innerHTML = oldText;
        btn.disabled = false;
    }
}

async function forcarBackupAgora() {
    const btn = document.getElementById('btnForcarBackup');
    const oldText = btn.innerHTML;
    try {
        btn.innerHTML = '<span class="material-symbols-outlined spinning" style="font-size: 18px;">sync</span>Disparando...';
        btn.disabled = true;

        const data = await fetchAdmin('/monitor/backup/forcar', { method: 'POST', body: '{}' });

        Swal.fire({
            title: 'Backup disparado',
            text: data.mensagem,
            icon: 'info',
            confirmButtonColor: 'var(--admin-accent)'
        });

        setTimeout(() => carregarMonitor(), 5000);

    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    } finally {
        btn.innerHTML = oldText;
        btn.disabled = false;
    }
}

async function carregarMonitor() {
    const btnRefresh = document.getElementById('btnRefreshMonitor');
    const iconRefresh = btnRefresh?.querySelector('.material-symbols-outlined');

    if (iconRefresh) iconRefresh.classList.add('spinning');
    if (btnRefresh) btnRefresh.disabled = true;

    try {
        const data = await fetchAdmin('/monitor');

        aplicarStatusCard('Api', data.api.status, 'Online');
        document.getElementById('monUptime').textContent    = data.api.uptime;
        document.getElementById('monIniciadaEm').textContent = formatarDataHora(data.api.iniciadaEm);
        document.getElementById('monAmbiente').textContent  = data.api.ambiente;
        document.getElementById('monDotnet').textContent    = data.api.versaoDotnet;

        aplicarStatusCard('Banco', data.banco.status, data.banco.status === 'ok' ? 'Conectado' : 'Erro');
        document.getElementById('monBancoMensagem').textContent = data.banco.mensagem;

        const statusLabel = {
            ok:       'Atualizado',
            aviso:    'Desatualizado',
            erro:     'Falha',
            pendente: 'Aguardando'
        }[data.scraper.status] || data.scraper.status;

        aplicarStatusCard('Scraper', data.scraper.status, statusLabel);
        document.getElementById('monScraperDesc').textContent     = data.scraper.descricao;
        document.getElementById('monTotalPrecos').textContent     = `${data.scraper.totalProdutos} produtos`;
        document.getElementById('monUltimaColeta').textContent    = data.scraper.ultimaAtualizacao
            ? formatarDataHora(data.scraper.ultimaAtualizacao)
            : 'Nunca (aguardando)';
        document.getElementById('monProximaExecucao').textContent = formatarDataHora(data.scraper.proximaExecucaoAgendada);

        renderizarTabelaPrecos(data.precos);

        renderizarSentryCard(data.sentry);

        renderizarBackupCard(data.backup);

        const alerta = document.getElementById('alertaScraperVazio');
        if (alerta) {
            alerta.style.display = data.precos.length === 0 ? 'flex' : 'none';
        }

        const ts = document.getElementById('monitorUltimaAtualizacao');
        if (ts) ts.textContent = `Última atualização do monitor: ${new Date().toLocaleTimeString('pt-BR')}`;

    } catch (error) {
        console.error('[Monitor] Erro:', error);
        const ts = document.getElementById('monitorUltimaAtualizacao');
        if (ts) ts.textContent = `⚠️ Erro ao carregar dados: ${error.message}`;
    } finally {
        if (iconRefresh) iconRefresh.classList.remove('spinning');
        if (btnRefresh) btnRefresh.disabled = false;
    }
}

function aplicarStatusCard(nomeCard, status, labelBadge) {
    const card  = document.getElementById(`card${nomeCard}`);
    const icon  = document.getElementById(`icon${nomeCard}`);
    const badge = document.getElementById(`badge${nomeCard}`);

    const todosStatus = ['status-ok', 'status-aviso', 'status-erro', 'status-pendente'];

    if (card)  { todosStatus.forEach(s => card.classList.remove(s));  card.classList.add(`status-${status}`);  }
    if (icon)  { todosStatus.forEach(s => icon.classList.remove(s));  icon.classList.add(`status-${status}`);  }
    if (badge) {
        todosStatus.forEach(s => badge.classList.remove(s));
        badge.classList.add(`status-${status}`);
        badge.textContent = labelBadge;
    }
}

function renderizarSentryCard(sentry) {
    const container = document.getElementById('sentryIssuesLista');
    if (!container || !sentry) return;

    if (!sentry.configurado) {
        aplicarStatusCard('Sentry', 'pendente', 'Não configurado');
        container.innerHTML = '<div class="monitor-kv"><span>Configure Sentry:AuthToken, Sentry:Organization e Sentry:Project no Render pra ativar.</span></div>';
        return;
    }

    if (sentry.erro) {
        aplicarStatusCard('Sentry', 'erro', 'Erro');
        container.innerHTML = `<div class="monitor-kv"><span>${escapeHtml(sentry.erro)}</span></div>`;
        return;
    }

    const issues = sentry.issues || [];
    if (issues.length === 0) {
        aplicarStatusCard('Sentry', 'ok', 'Tudo certo');
        container.innerHTML = '<div class="monitor-kv"><span>Nenhum erro novo nas últimas 24h.</span></div>';
        return;
    }

    aplicarStatusCard('Sentry', 'aviso', `${issues.length} issue${issues.length > 1 ? 's' : ''}`);
    const botaoLimparTodos = `
        <button class="btn btn-secondary" style="display:flex; align-items:center; gap:8px; margin-bottom:12px;" onclick="resolverTodasIssuesSentry()">
            <span class="material-symbols-outlined" style="font-size:18px; vertical-align:middle;">clear_all</span>
            Limpar todos
        </button>
    `;
    container.innerHTML = botaoLimparTodos + issues.map(i => {
        const tituloHtml = escapeHtml(i.titulo);
        const tituloEl = i.link
            ? `<a href="${escapeHtml(i.link)}" target="_blank" rel="noopener noreferrer" class="sentry-issue-titulo">${tituloHtml}</a>`
            : `<div class="sentry-issue-titulo">${tituloHtml}</div>`;
        return `
            <div class="sentry-issue-item">
                <div class="sentry-issue-header">
                    <span class="sentry-issue-nivel nivel-${escapeHtml(i.nivel || 'error')}">${escapeHtml(i.nivel || 'error')}</span>
                    <span class="sentry-issue-count">${i.ocorrencias}x</span>
                    ${i.id ? `
                    <button class="btn-icon" title="Marcar como resolvido (remove da lista)" style="margin-left:auto;" onclick="resolverIssueSentry('${escapeAttr(i.id)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                    ` : ''}
                </div>
                ${tituloEl}
                ${i.culprit ? `<div class="sentry-issue-culprit">${escapeHtml(i.culprit)}</div>` : ''}
                ${i.ultimaOcorrencia ? `<div class="sentry-issue-data">${formatarDataHora(i.ultimaOcorrencia)}</div>` : ''}
            </div>
        `;
    }).join('');
}

async function resolverIssueSentry(issueId) {
    try {
        await fetchAdmin(`/monitor/sentry/${encodeURIComponent(issueId)}/resolver`, { method: 'PUT' });
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'success',
            title: 'Erro marcado como resolvido.',
            showConfirmButton: false,
            timer: 2000,
            timerProgressBar: true
        });
        carregarMonitor();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function resolverTodasIssuesSentry() {
    const resultado = await Swal.fire({
        title: 'Limpar todos os erros do Sentry?',
        text: 'Marca todos como resolvidos — eles somem da lista até acontecerem de novo.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sim, limpar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: 'var(--admin-accent)'
    });
    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin('/monitor/sentry/resolver-todos', { method: 'POST' });
        Swal.fire('Pronto!', 'Erros marcados como resolvidos.', 'success');
        carregarMonitor();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

function renderizarBackupCard(backup) {
    if (!backup) return;

    const labelPorStatus = {
        ok: 'Em dia',
        aviso: 'Atenção',
        erro: 'Falhou',
        pendente: 'Não configurado'
    };

    aplicarStatusCard('Backup', backup.status, labelPorStatus[backup.status] || backup.status);

    const descEl = document.getElementById('monBackupDesc');
    if (descEl) descEl.textContent = backup.descricao;

    const dataEl = document.getElementById('monBackupData');
    if (dataEl) dataEl.textContent = backup.ultimaExecucao ? formatarDataHora(backup.ultimaExecucao) : 'Nunca';

    const linkWrapper = document.getElementById('monBackupLinkWrapper');
    const linkEl = document.getElementById('monBackupLink');
    if (linkWrapper && linkEl) {
        if (backup.link) {
            linkEl.href = backup.link;
            linkWrapper.style.display = 'block';
        } else {
            linkWrapper.style.display = 'none';
        }
    }
}

function renderizarTabelaPrecos(precos) {
    precosAtuais = precos || [];
    renderizarLinhasPrecos();
}

let categoriaFiltroAtual = 'Todos';

function filtrarPrecosPorCategoria(categoria) {
    categoriaFiltroAtual = categoria;

    document.querySelectorAll('#filtroCategoriaPrecos .filtro-chip').forEach(btn => {
        btn.classList.toggle('ativo', btn.dataset.categoria === categoria);
    });

    renderizarLinhasPrecos();
}

function renderizarLinhasPrecos() {
    const tbody = document.getElementById('listaPrecos');
    if (!tbody) return;

    if (!precosAtuais || precosAtuais.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="6" class="table-empty-state">
                <span class="material-symbols-outlined">price_change</span>
                Nenhum preço no banco ainda. O scraper ainda não rodou.
            </td></tr>`;
        return;
    }

    const catClasse = {
        'Bovino':  'bovino',
        'Suino':   'suino',
        'Frango':  'frango',
        'Petisco': 'petisco',
        'Bebida':  'bebida',
        'Molho':    'molho',
        'Tempero':  'tempero',
        'Cordeiro': 'cordeiro',
    };

    const sufixoUnidadePadrao = ' (kg)';
    const sufixoUnidade = {
        'PaoDeAlho':    ' (pacote)',
        'QueijoCoalho': ' (pacote)',
        'Farofa':       ' (pacote 500g)',
        'Maionese':     ' (pote 500g)',
        'AbacaxiAssado': ' (unidade)',
        'Pao':          ' (unidade)',
        'Arroz':        ' (pacote 5kg)',
        'Arroz1kg':     ' (pacote 1kg)',
        'Carvão':       ' (saco 5kg)',
        'Carvao3kg':    ' (saco 3kg)',
        'Cerveja':      ' (lata 350ml)',
        'Agua':         ' (garrafa 500ml)',
        'Refrigerante': ' (garrafa 2L)',
        'Suco':         ' (garrafa 1L)',
        'Vinho':        ' (garrafa 750ml)',
        'AguaDeCoco':   ' (garrafa 1L)',
        'Coxinha':      ' (pacote)',
        'Kibe':            ' (pacote)',
        'PimentaBiquinho': ' (pote)',
        'AlhoFrito':       ' (pacote)',
        'Isotonico':       ' (garrafa 500ml)',
        'Energetico':      ' (lata 250ml)',
        'Gelo':                   ' (saco 5kg)',
        'CopoDescartavel':        ' (pacote)',
        'PratoDescartavel':       ' (pacote)',
        'Guardanapo':             ' (pacote)',
        'PapelAluminio':          ' (rolo)',
        'PalitoDeChurrasco':      ' (pacote)',
        'Energetico2L': ' (garrafa 2L)',
        'AguaGalao':    ' (galão 5L)',
        'BatataFrita':      ' (kg)',
        'AneisDeCebola':    ' (kg)',
        'PolentaFrita':     ' (kg)',
        'MolhoBarbecue':    ' (garrafa)',
        'MolhoChimichurri': ' (garrafa)',
        'PimentaDoReino':   ' (pote)',
        'SalGrosso':        ' (kg)',
        'Vinagrete':        ' (kg)',
        'CebolaAssada':     ' (kg)',
        'PimentaoAssado':   ' (kg)',
        'Croquete':         ' (pacote)',
        'BolinhoDeQueijo':  ' (pacote)',
        'BolinhoDeBacalhau': ' (pacote)',
        'MolhoDeAlho':      ' (garrafa)',
        'MolhoDePimenta':   ' (garrafa)',
        'Ketchup':          ' (garrafa)',
        'Mostarda':         ' (pote)',
        'MaioneseVerde':    ' (pote)',
        'Paprica':          ' (pote)',
        'Alecrim':          ' (pote)',
        'Oregano':          ' (pote)',
        'Cominho':          ' (pote)',
        'AlhoPicado':       ' (kg)',
        'TemperoProntoParaCarne': ' (pacote)',
        'MolhoIngles':      ' (garrafa)',
        'Limao':            ' (kg)',
        'TemperoVerde':     ' (pacote)',
        'SalDeParrilla':    ' (pacote)',
        'AzeiteDeOliva':    ' (garrafa)',
        'MostardaComMel':   ' (garrafa)',
        'Alcool':           ' (frasco)',
        'FosforoIsqueiro':  ' (unidade)',
        'SacoDeLixo':       ' (pacote)',
        'ToalhaDePapel':    ' (pacote)',
        'GarfoDescartavel': ' (pacote)',
        'FacaDescartavel':  ' (pacote)',
        'CervejaSemAlcool': ' (lata 350ml)',
        'ChaGelado':        ' (garrafa 1,5L)',
        'Ice':              ' (lata 269ml)',
        'AguaComGas':       ' (garrafa 500ml)',
        'Chopp':            ' (garrafa 1,5L)',
        'Beats':            ' (269ml)',
    };

    const nomeBaseExibicao = {
        'Arroz1kg':  'Arroz',
        'Carvao3kg': 'Carvão',
        'CoxaoMole': 'Coxão Mole',
        'CoxaoDuro': 'Coxão Duro',
        'BistecaSuina': 'Bisteca Suína',
        'JoelhoSuino': 'Joelho Suíno',
        'FrangoInteiro': 'Frango Inteiro',
        'LinguicaCalabresa': 'Linguiça Calabresa',
        'LinguicaToscana': 'Linguiça Toscana',
        'LinguicaSuina': 'Linguiça Suína',
        'LinguicaCuiabana': 'Linguiça Cuiabana',
        'PaoDeQueijo': 'Pão de Queijo',
        'MilhoAssado': 'Milho Assado',
        'Agua': 'Água',
        'BifeAncho': 'Bife Ancho',
        'BifeChorizo': 'Bife Chorizo',
        'FrangoPassarinho': 'Frango a Passarinho',
        'AguaDeCoco': 'Água de Coco',
        'LinguaBovina': 'Língua Bovina',
        'Leitao': 'Leitão',
        'PapadaSuina': 'Papada Suína',
        'PaletaBovina': 'Paleta Bovina',
        'PaletaSuina': 'Paleta Suína',
        'FileDeCoxa': 'Filé de Coxa',
        'MeioDaAsa': 'Meio da Asa',
        'PeitoComOsso': 'Peito com Osso',
        'BananaAssada': 'Banana Assada',
        'BolinhoDeAipim': 'Bolinho de Aipim',
        'PimentaBiquinho': 'Pimenta Biquinho',
        'AlhoFrito': 'Alho Frito',
        'Isotonico': 'Isotônico',
        'Energetico': 'Energético',
        'CopoDescartavel': 'Copo Descartável',
        'PratoDescartavel': 'Prato Descartável',
        'PapelAluminio': 'Papel Alumínio',
        'PalitoDeChurrasco': 'Palito de Churrasco',
        'Energetico2L': 'Energético',
        'AguaGalao': 'Água',
        'AneisDeCebola': 'Anéis de Cebola',
        'BatataFrita': 'Batata Frita',
        'PolentaFrita': 'Polenta Frita',
        'MolhoBarbecue': 'Molho Barbecue',
        'MolhoChimichurri': 'Molho Chimichurri',
        'PimentaDoReino': 'Pimenta do Reino',
        'SalGrosso': 'Sal Grosso',
        'CebolaAssada': 'Cebola Assada',
        'PimentaoAssado': 'Pimentão Assado',
        'BolinhoDeQueijo': 'Bolinho de Queijo',
        'BolinhoDeBacalhau': 'Bolinho de Bacalhau',
        'MolhoDeAlho': 'Molho de Alho',
        'MolhoDePimenta': 'Molho de Pimenta',
        'MaioneseVerde': 'Maionese Verde',
        'Paprica': 'Páprica',
        'Oregano': 'Orégano',
        'AlhoPicado': 'Alho Picado',
        'TemperoProntoParaCarne': 'Tempero Pronto para Carne',
        'MolhoIngles': 'Molho Inglês',
        'Limao': 'Limão',
        'Alcool': 'Álcool',
        'FosforoIsqueiro': 'Fósforo/Isqueiro',
        'SacoDeLixo': 'Saco de Lixo',
        'ToalhaDePapel': 'Toalha de Papel',
        'GarfoDescartavel': 'Garfo Descartável',
        'FacaDescartavel': 'Faca Descartável',
        'CervejaSemAlcool': 'Cerveja Sem Álcool',
        'ChaGelado': 'Chá Gelado',
        'AguaComGas': 'Água com Gás',
        'MaioneseDeBatata': 'Maionese de Batata',
        'CostelaDeCordeiro': 'Costela de Cordeiro',
        'PernilDeCordeiro': 'Pernil de Cordeiro',
        'PaletaDeCordeiro': 'Paleta de Cordeiro',
        'CarreDeCordeiro': 'Carré de Cordeiro',
        'TemperoVerde': 'Tempero Verde',
        'SalDeParrilla': 'Sal de Parrilla',
        'AzeiteDeOliva': 'Azeite de Oliva',
        'MostardaComMel': 'Mostarda e Mel',
        'ContraFile': 'Contra Filé',
        'FileMignon': 'Filé Mignon',
        'PicanhaSuina': 'Picanha Suína',
        'CopaLombo': 'Copa Lombo',
        'FileMignonSuino': 'Filé Mignon Suíno',
        'CoxinhaDaAsa': 'Coxinha da Asa',
        'FileDePeito': 'Filé de Peito',
        'PaoDeAlho': 'Pão de Alho',
        'Pao': 'Pão',
        'QueijoCoalho': 'Queijo Coalho',
        'Coracaozinho': 'Coraçãozinho',
        'Salsichao': 'Salsichão',
        'Linguica': 'Linguiça',
        'BatataAssada': 'Batata Assada',
        'AbacaxiAssado': 'Abacaxi Assado',
    };

    const nomeComUnidade = p => (nomeBaseExibicao[p.nomeProduto] ?? p.nomeProduto) + (sufixoUnidade[p.nomeProduto] ?? sufixoUnidadePadrao);
    const termo = termoDaBusca('buscaPrecos');
    const precos = precosAtuais.filter(p =>
        (categoriaFiltroAtual === 'Todos' || p.categoria === categoriaFiltroAtual)
        && contemBusca(termo, nomeComUnidade(p)));

    if (precos.length === 0) {
        const naCategoria = categoriaFiltroAtual === 'Todos' ? '' : ` na categoria "${escapeHtml(categoriaFiltroAtual)}"`;
        const paraBusca = termo ? ` para "${escapeHtml(termo)}"` : '';
        tbody.innerHTML = `
            <tr><td colspan="6" class="table-empty-state">
                <span class="material-symbols-outlined">filter_list</span>
                Nenhum item${paraBusca}${naCategoria}.
            </td></tr>`;
        return;
    }

    tbody.innerHTML = precos.map(p => {
        const classe = catClasse[p.categoria] || 'outros';
        const valor  = `R$ ${formatarMoeda(Number(p.valorPorKg))}`;
        const data   = formatarDataHora(p.dataAtualizacao);
        const nomeExibido = escapeHtml(nomeComUnidade(p));
        const manualBadge = p.ajustadoManualmente
            ? `<span class="badge" style="background:rgba(255,180,161,0.15); color:var(--admin-accent); margin-left:8px;" title="Preço travado — o scraper não sobrescreve">Manual</span>`
            : '';
        return `
            <tr>
                <td data-label="Produto"><strong>${nomeExibido}</strong>${manualBadge}</td>
                <td data-label="Categoria"><span class="cat-badge ${classe}">${escapeHtml(p.categoria)}</span></td>
                <td data-label="Valor" style="font-weight:700; color: var(--admin-accent);">${valor}</td>
                <td data-label="Atualizado em" style="color:var(--admin-text-secondary); font-size:13px;">${data}</td>
                <td data-label="Travar">
                    <label class="preco-lock-switch" title="${p.ajustadoManualmente ? 'Travado no valor atual — clique pra deixar o scraper atualizar de novo' : 'Clique pra travar o preço no valor atual (o scraper para de mexer nele)'}">
                        <input type="checkbox" ${p.ajustadoManualmente ? 'checked' : ''} onchange="alternarTravaPreco('${escapeAttr(p.nomeProduto)}', this.checked)">
                        <span class="preco-lock-slider"></span>
                    </label>
                </td>
                <td data-label="Ações">
                    <div class="action-buttons">
                        <button class="btn-icon" title="Editar preço" onclick="editarPrecoManual('${escapeAttr(p.nomeProduto)}')">
                            <span class="material-symbols-outlined">edit</span>
                        </button>
                        <button class="btn-icon" title="Excluir registro" onclick="excluirPreco('${escapeAttr(p.nomeProduto)}')">
                            <span class="material-symbols-outlined">delete</span>
                        </button>
                    </div>
                </td>
            </tr>`;
    }).join('');
}

let precosAtuais = [];

async function editarPrecoManual(nomeProduto) {
    const preco = precosAtuais.find(p => p.nomeProduto === nomeProduto);
    if (!preco) return;

    const { value: novoValor } = await Swal.fire({
        title: `Editar preço — ${preco.nomeProduto}`,
        html: 'Defina o novo valor por kg (ou unidade). O scraper não vai mais sobrescrever esse preço automaticamente.',
        input: 'number',
        inputValue: preco.valorPorKg,
        inputAttributes: { step: '0.01', min: '0.01' },
        showCancelButton: true,
        confirmButtonText: 'Salvar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: 'var(--admin-accent)',
        inputValidator: (value) => {
            if (!value || Number(value) <= 0) return 'Informe um valor maior que zero.';
        }
    });

    if (novoValor === undefined) return;

    try {
        await fetchAdmin(`/precos/${encodeURIComponent(nomeProduto)}`, {
            method: 'PUT',
            body: JSON.stringify({ novoValor: Number(novoValor), categoria: preco.categoria })
        });
        Swal.fire('Salvo!', 'Preço atualizado com sucesso.', 'success');
        carregarMonitor();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function alternarTravaPreco(nomeProduto, travar) {
    const preco = precosAtuais.find(p => p.nomeProduto === nomeProduto);
    if (!preco) return;

    try {
        if (travar) {
            await fetchAdmin(`/precos/${encodeURIComponent(nomeProduto)}`, {
                method: 'PUT',
                body: JSON.stringify({ novoValor: preco.valorPorKg, categoria: preco.categoria })
            });
        } else {
            await fetchAdmin(`/precos/${encodeURIComponent(nomeProduto)}/automatico`, { method: 'PUT' });
        }
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'success',
            title: travar ? 'Preço travado no valor atual.' : 'Scraper vai voltar a atualizar esse item.',
            showConfirmButton: false,
            timer: 2200,
            timerProgressBar: true
        });
        carregarMonitor();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
        carregarMonitor();
    }
}

async function excluirPreco(nomeProduto) {
    const resultado = await Swal.fire({
        title: 'Excluir registro de preço?',
        html: `O registro de "${escapeHtml(nomeProduto)}" será apagado permanentemente.<br><br>Se esse produto ainda fizer parte da busca automática do scraper, ele será recriado na próxima execução.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sim, excluir',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252'
    });

    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(`/precos/${encodeURIComponent(nomeProduto)}`, { method: 'DELETE' });
        Swal.fire('Excluído!', 'Registro removido com sucesso.', 'success');
        carregarMonitor();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function carregarDicas() {
    const tbody = document.getElementById('listaDicas');
    if (!tbody) return;

    try {
        const dicas = await fetchAdmin('/dicas');
        renderizarTabelaDicas(dicas);
    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="2" style="text-align:center; padding:32px; color:var(--admin-text-secondary);">Erro ao carregar dicas: ${escapeHtml(error.message)}</td></tr>`;
    }
}

let dicasAtuais = [];

function renderizarTabelaDicas(dicas) {
    const tbody = document.getElementById('listaDicas');
    if (!tbody) return;

    dicasAtuais = dicas;

    if (!dicas || dicas.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="2" class="table-empty-state">
                <span class="material-symbols-outlined">lightbulb</span>
                Nenhuma dica cadastrada ainda.
            </td></tr>`;
        return;
    }

    const termo = termoDaBusca('buscaDicas');
    const visiveis = dicas.filter(d => contemBusca(termo, d.texto));
    if (visiveis.length === 0) {
        tbody.innerHTML = linhaBuscaVazia(2);
        return;
    }

    tbody.innerHTML = visiveis.map(d => `
        <tr>
            <td data-label="Texto">${escapeHtml(d.texto)}</td>
            <td data-label="Ações">
                <div class="action-buttons">
                    <button class="btn-icon" title="Editar dica" onclick="editarDica('${escapeAttr(d.id)}')">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button class="btn-icon" title="Excluir dica" onclick="excluirDica('${escapeAttr(d.id)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </td>
        </tr>`).join('');
}

async function adicionarDica() {
    const { value: texto } = await Swal.fire({
        title: 'Adicionar nova dica',
        input: 'textarea',
        inputPlaceholder: 'Digite o texto da dica...',
        showCancelButton: true,
        confirmButtonText: 'Adicionar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: 'var(--admin-accent)',
        inputValidator: (value) => {
            if (!value || !value.trim()) return 'O texto não pode ficar vazio.';
        }
    });

    if (texto === undefined) return;

    try {
        await fetchAdmin('/dicas', {
            method: 'POST',
            body: JSON.stringify({ texto: texto.trim() })
        });
        Swal.fire('Adicionada!', 'Dica criada com sucesso.', 'success');
        carregarDicas();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function editarDica(id) {
    const dica = dicasAtuais.find(d => d.id === id);
    if (!dica) return;

    const { value: novoTexto } = await Swal.fire({
        title: 'Editar dica',
        input: 'textarea',
        inputValue: dica.texto,
        showCancelButton: true,
        confirmButtonText: 'Salvar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: 'var(--admin-accent)',
        inputValidator: (value) => {
            if (!value || !value.trim()) return 'O texto não pode ficar vazio.';
        }
    });

    if (novoTexto === undefined) return;

    try {
        await fetchAdmin(`/dicas/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify({ texto: novoTexto.trim() })
        });
        Swal.fire('Salvo!', 'Dica atualizada com sucesso.', 'success');
        carregarDicas();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function excluirDica(id) {
    const resultado = await Swal.fire({
        title: 'Excluir dica?',
        text: 'Essa dica será apagada permanentemente e não vai mais aparecer no sorteio da tela inicial.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sim, excluir',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252'
    });

    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(`/dicas/${encodeURIComponent(id)}`, { method: 'DELETE' });
        Swal.fire('Excluída!', 'Dica removida com sucesso.', 'success');
        carregarDicas();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

let combosAtuais = [];

async function carregarCombos() {
    const tbody = document.getElementById('listaCombos');
    if (!tbody) return;

    try {
        combosAtuais = await fetchAdmin('/combos');
        renderizarTabelaCombos();
    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:32px; color:var(--admin-text-secondary);">Erro ao carregar combos: ${escapeHtml(error.message)}</td></tr>`;
    }
}

function renderizarTabelaCombos() {
    const tbody = document.getElementById('listaCombos');
    if (!tbody) return;

    if (combosAtuais.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="4" class="table-empty-state">
                <span class="material-symbols-outlined">bookmarks</span>
                Nenhum combo geral cadastrado. Os usuários só verão a opção "Personalizado".
            </td></tr>`;
        return;
    }

    tbody.innerHTML = combosAtuais.map(c => `
        <tr class="${c.oculto ? 'combo-linha-oculta' : ''}">
            <td data-label="Ordem">${c.ordem}</td>
            <td data-label="Nome">${escapeHtml(c.nome)}${c.oculto ? '<span class="combo-oculto-badge">Oculto</span>' : ''}</td>
            <td data-label="Itens">${c.totalItens}</td>
            <td data-label="Ações">
                <div class="action-buttons">
                    <button class="btn-icon" title="Editar combo" onclick="abrirEditorCombo('${escapeAttr(c.id)}')">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button class="btn-icon" title="${c.oculto ? 'Mostrar para todos os usuários' : 'Ocultar de todos os usuários'}" onclick="alternarOcultoCombo('${escapeAttr(c.id)}')">
                        <span class="material-symbols-outlined">${c.oculto ? 'visibility' : 'visibility_off'}</span>
                    </button>
                    <button class="btn-icon" title="Excluir combo" onclick="excluirCombo('${escapeAttr(c.id)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </td>
        </tr>`).join('');
}

async function abrirEditorCombo(id) {
    const existente = id ? combosAtuais.find(c => c.id === id) : null;
    if (id && !existente) return;
    // Posição = lugar na lista (a API já devolve ordenado); novo combo começa na última posição.
    const totalPosicoes = combosAtuais.length + (existente ? 0 : 1);
    const posicaoAtual = existente ? combosAtuais.indexOf(existente) + 1 : totalPosicoes;
    const opcoesPosicao = Array.from({ length: totalPosicoes }, (_, i) => {
        const n = i + 1;
        const rotulo = totalPosicoes === 1 ? '1º (único)' : n === 1 ? '1º (primeiro)' : n === totalPosicoes ? `${n}º (último)` : `${n}º`;
        return `<option value="${n}"${n === posicaoAtual ? ' selected' : ''}>${rotulo}</option>`;
    }).join('');

    const resultado = await Swal.fire({
        title: existente ? 'Editar combo' : 'Novo combo',
        width: 'min(760px, 96vw)',
        html: `
            <div class="combo-editor-campos">
                <label>Nome
                    <input type="text" id="combo-nome" maxlength="40" value="${escapeHtml(existente ? existente.nome : '')}" placeholder="Ex: Churrasco simples">
                </label>
                <label>Posição na lista
                    <select id="combo-ordem">${opcoesPosicao}</select>
                </label>
            </div>
            <div class="combo-editor-scroll" id="combo-seletor">${htmlSeletorCombo(existente, produtosAtuais)}</div>`,
        showCancelButton: true,
        confirmButtonText: 'Salvar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: 'var(--admin-accent)',
        focusConfirm: false,
        preConfirm: () => {
            const nome = document.getElementById('combo-nome').value.trim();
            if (!nome) { Swal.showValidationMessage('Informe um nome para o combo.'); return false; }
            const itens = lerSeletorCombo(document.getElementById('combo-seletor'));
            if (Object.values(itens).every(lista => lista.length === 0)) {
                Swal.showValidationMessage('Selecione pelo menos um item.');
                return false;
            }
            const ordem = parseInt(document.getElementById('combo-ordem').value, 10);
            return { nome, ordem: Number.isFinite(ordem) ? ordem : undefined, ...itens };
        }
    });

    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(existente ? `/combos/${encodeURIComponent(existente.id)}` : '/combos', {
            method: existente ? 'PUT' : 'POST',
            body: JSON.stringify(resultado.value)
        });
        Swal.fire('Salvo!', existente ? 'Combo atualizado.' : 'Combo criado.', 'success');
        carregarCombos();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function alternarOcultoCombo(id) {
    const combo = combosAtuais.find(c => c.id === id);
    if (!combo) return;
    const ocultar = !combo.oculto;

    if (ocultar) {
        const resultado = await Swal.fire({
            title: 'Ocultar combo?',
            text: `O combo "${combo.nome}" deixa de aparecer para todos os usuários. Você continua vendo ele aqui e pode mostrar de novo quando quiser.`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Sim, ocultar',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: 'var(--admin-accent)'
        });
        if (!resultado.isConfirmed) return;
    }

    try {
        await fetchAdmin(`/combos/${encodeURIComponent(id)}/oculto`, {
            method: 'PUT',
            body: JSON.stringify({ oculto: ocultar })
        });
        Swal.fire(ocultar ? 'Oculto!' : 'Visível!', ocultar ? 'O combo saiu do app.' : 'O combo voltou pro app.', 'success');
        carregarCombos();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function excluirCombo(id) {
    const combo = combosAtuais.find(c => c.id === id);
    if (!combo) return;

    const resultado = await Swal.fire({
        title: 'Excluir combo?',
        text: `O combo "${combo.nome}" deixa de aparecer para todos os usuários. Churrascos já salvos não mudam.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sim, excluir',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252'
    });

    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(`/combos/${encodeURIComponent(id)}`, { method: 'DELETE' });
        Swal.fire('Excluído!', 'Combo removido.', 'success');
        carregarCombos();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

let produtosAtuais = [];

const PRODUTO_CATEGORIAS = [[3, 'Petisco'], [5, 'Bebida'], [6, 'Molho'], [7, 'Tempero'], [4, 'Outros']];
const PRODUTO_UNIDADES = [[0, 'kg'], [1, 'litro'], [2, 'unidade'], [3, 'pacote']];
const rotuloProduto = (pares, valor) => (pares.find(([v]) => v === valor) || [0, '?'])[1];

function textoRendimentoProduto(p) {
    const n = Number(p.rendimento).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
    const unidade = rotuloProduto(PRODUTO_UNIDADES, p.unidade);
    if (p.unidade <= 1) return `${n} ${unidade} por pessoa`;
    return `1 ${unidade} serve ${n} ${Number(p.rendimento) === 1 ? 'pessoa' : 'pessoas'}`;
}

async function carregarProdutos() {
    const tbody = document.getElementById('listaProdutos');
    if (!tbody) return;

    try {
        produtosAtuais = await fetchAdmin('/produtos');
        renderizarTabelaProdutos();
    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:32px; color:var(--admin-text-secondary);">Erro ao carregar produtos: ${escapeHtml(error.message)}</td></tr>`;
    }
}

function renderizarTabelaProdutos() {
    const tbody = document.getElementById('listaProdutos');
    if (!tbody) return;

    if (produtosAtuais.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5" class="table-empty-state">
                <span class="material-symbols-outlined">inventory_2</span>
                Nenhum produto novo cadastrado. A seção "Outros produtos" não aparece para os usuários enquanto não houver um ativo.
            </td></tr>`;
        return;
    }

    const termo = termoDaBusca('buscaProdutos');
    const visiveis = produtosAtuais.filter(p => contemBusca(termo, p.nome, rotuloProduto(PRODUTO_CATEGORIAS, p.categoria)));
    if (visiveis.length === 0) {
        tbody.innerHTML = linhaBuscaVazia(5);
        return;
    }

    tbody.innerHTML = visiveis.map(p => `
        <tr class="${p.ativo ? '' : 'combo-linha-oculta'}">
            <td data-label="Nome">${escapeHtml(p.nome)}${p.alcoolico ? '<span class="combo-oculto-badge">Alcoólica</span>' : ''}${p.ativo ? '' : '<span class="combo-oculto-badge">Desativado</span>'}</td>
            <td data-label="Categoria">${escapeHtml(rotuloProduto(PRODUTO_CATEGORIAS, p.categoria))}</td>
            <td data-label="Rendimento">${escapeHtml(textoRendimentoProduto(p))}</td>
            <td data-label="Preço">R$ ${formatarMoeda(Number(p.preco))} / ${escapeHtml(rotuloProduto(PRODUTO_UNIDADES, p.unidade))}</td>
            <td data-label="Ações">
                <div class="action-buttons">
                    <button class="btn-icon" title="Editar produto" onclick="abrirEditorProduto('${escapeAttr(p.id)}')">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button class="btn-icon" title="${p.ativo ? 'Desativar (tira do formulário dos usuários)' : 'Ativar (volta pro formulário dos usuários)'}" onclick="alternarAtivoProduto('${escapeAttr(p.id)}')">
                        <span class="material-symbols-outlined">${p.ativo ? 'visibility_off' : 'visibility'}</span>
                    </button>
                    <button class="btn-icon" title="Excluir produto" onclick="excluirProduto('${escapeAttr(p.id)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </td>
        </tr>`).join('');
}

function lerNumeroProduto(texto) {
    const n = parseFloat(String(texto).trim().replace(',', '.'));
    return Number.isFinite(n) ? n : null;
}

async function abrirEditorProduto(id) {
    const existente = id ? produtosAtuais.find(p => p.id === id) : null;
    if (id && !existente) return;
    const opcoes = (pares, atual) => pares.map(([v, r]) => `<option value="${v}"${v === atual ? ' selected' : ''}>${r}</option>`).join('');
    const numeroTexto = n => (n === undefined || n === null ? '' : String(n).replace('.', ','));

    const resultado = await Swal.fire({
        title: existente ? 'Editar produto' : 'Novo produto',
        width: 'min(620px, 96vw)',
        html: `
            <div class="produto-form">
                <label class="pf-campo pf-cheio">
                    <span>Nome</span>
                    <input type="text" id="produto-nome" maxlength="40" autocomplete="off" value="${escapeHtml(existente ? existente.nome : '')}">
                </label>
                <label class="pf-campo">
                    <span>Categoria</span>
                    <select id="produto-categoria">${opcoes(PRODUTO_CATEGORIAS, existente ? existente.categoria : 3)}</select>
                </label>
                <label class="pf-campo">
                    <span>Unidade de compra</span>
                    <select id="produto-unidade">${opcoes(PRODUTO_UNIDADES, existente ? existente.unidade : 2)}</select>
                </label>
                <label class="pf-check pf-cheio" id="produto-alcool-campo" style="display:none;">
                    <input type="checkbox" id="produto-alcoolico"${existente && existente.categoria === 5 && existente.alcoolico ? ' checked' : ''}>
                    <span>
                        Bebida alcoólica
                        <small>Conta só homens e mulheres e divide o valor só entre quem bebe.</small>
                    </span>
                </label>
                <label class="pf-campo">
                    <span id="produto-rendimento-rotulo"></span>
                    <div class="pf-entrada">
                        <input type="text" id="produto-rendimento" inputmode="decimal" autocomplete="off" value="${numeroTexto(existente ? existente.rendimento : '')}">
                        <em id="produto-rendimento-sufixo"></em>
                    </div>
                </label>
                <label class="pf-campo">
                    <span id="produto-preco-rotulo"></span>
                    <div class="pf-entrada pf-entrada-prefixo">
                        <em>R$</em>
                        <input type="text" id="produto-preco" inputmode="decimal" autocomplete="off" value="${numeroTexto(existente ? Number(existente.preco).toFixed(2) : '')}">
                    </div>
                </label>
            </div>`,
        didOpen: () => {
            const selUnidade = document.getElementById('produto-unidade');
            const atualizar = () => {
                const unidade = parseInt(selUnidade.value, 10);
                const nomeUnidade = rotuloProduto(PRODUTO_UNIDADES, unidade);
                const porPessoa = unidade <= 1;
                document.getElementById('produto-rendimento-rotulo').textContent = porPessoa ? 'Consumo por pessoa' : 'Serve quantas pessoas';
                document.getElementById('produto-rendimento-sufixo').textContent = porPessoa ? (unidade === 0 ? 'kg' : 'L') : 'pessoas';
                document.getElementById('produto-preco-rotulo').textContent = `Preço por ${nomeUnidade}`;
            };
            selUnidade.addEventListener('change', atualizar);
            atualizar();

            const selCategoria = document.getElementById('produto-categoria');
            const campoAlcool = document.getElementById('produto-alcool-campo');
            const mostrarPergunta = () => { campoAlcool.style.display = parseInt(selCategoria.value, 10) === 5 ? '' : 'none'; };
            selCategoria.addEventListener('change', mostrarPergunta);
            mostrarPergunta();
            if (!existente) document.getElementById('produto-nome').focus();
        },
        showCancelButton: true,
        confirmButtonText: 'Salvar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: 'var(--admin-accent)',
        focusConfirm: false,
        preConfirm: () => {
            const nome = document.getElementById('produto-nome').value.trim();
            if (!nome) { Swal.showValidationMessage('Informe o nome do produto.'); return false; }
            const rendimento = lerNumeroProduto(document.getElementById('produto-rendimento').value);
            if (rendimento === null || rendimento <= 0) { Swal.showValidationMessage('Informe o rendimento (maior que zero).'); return false; }
            const preco = lerNumeroProduto(document.getElementById('produto-preco').value);
            if (preco === null || preco < 0) { Swal.showValidationMessage('Informe o preço.'); return false; }
            const categoria = parseInt(document.getElementById('produto-categoria').value, 10);
            return {
                nome,
                categoria,
                alcoolico: categoria === 5 ? document.getElementById('produto-alcoolico').checked : undefined,
                unidade: parseInt(document.getElementById('produto-unidade').value, 10),
                rendimento,
                preco
            };
        }
    });

    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(existente ? `/produtos/${encodeURIComponent(existente.id)}` : '/produtos', {
            method: existente ? 'PUT' : 'POST',
            body: JSON.stringify(resultado.value)
        });
        Swal.fire('Salvo!', existente ? 'Produto atualizado.' : 'Produto cadastrado.', 'success');
        carregarProdutos();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function alternarAtivoProduto(id) {
    const produto = produtosAtuais.find(p => p.id === id);
    if (!produto) return;
    const ativar = !produto.ativo;

    if (!ativar) {
        const resultado = await Swal.fire({
            title: 'Desativar produto?',
            text: `"${produto.nome}" deixa de aparecer no formulário dos usuários. Você pode ativar de novo quando quiser; churrascos já salvos mantêm a lista até serem editados.`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'Sim, desativar',
            cancelButtonText: 'Cancelar',
            confirmButtonColor: 'var(--admin-accent)'
        });
        if (!resultado.isConfirmed) return;
    }

    try {
        await fetchAdmin(`/produtos/${encodeURIComponent(id)}/ativo`, {
            method: 'PUT',
            body: JSON.stringify({ ativo: ativar })
        });
        Swal.fire(ativar ? 'Ativado!' : 'Desativado!', ativar ? 'O produto voltou pro formulário.' : 'O produto saiu do formulário.', 'success');
        carregarProdutos();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function excluirProduto(id) {
    const produto = produtosAtuais.find(p => p.id === id);
    if (!produto) return;

    const resultado = await Swal.fire({
        title: 'Excluir produto?',
        text: `"${produto.nome}" some do formulário e de qualquer churrasco que for editado depois. Churrascos já salvos mantêm a lista de compras até serem editados. Se for voltar a usar, prefira desativar.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sim, excluir',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252'
    });
    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(`/produtos/${encodeURIComponent(id)}`, { method: 'DELETE' });
        Swal.fire('Excluído!', 'Produto removido.', 'success');
        carregarProdutos();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

let novidadesAtuais = [];
let totalUsuariosNovidades = 0;

const DESTINOS_NOVIDADE = {
    '': 'Nenhuma (só informativa)',
    home: 'Início',
    calculadora: 'Novo churrasco',
    historico: 'Histórico',
    perfil: 'Perfil',
    combos: 'Meus combos'
};

async function carregarNovidades() {
    const tbody = document.getElementById('listaNovidades');
    if (!tbody) return;

    try {
        const dados = await fetchAdmin('/novidades');
        novidadesAtuais = dados.itens;
        totalUsuariosNovidades = dados.totalUsuarios;
        renderizarTabelaNovidades();
    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:var(--admin-text-secondary);">Erro ao carregar novidades: ${escapeHtml(error.message)}</td></tr>`;
    }
}

function htmlAlcanceNovidade(n) {
    if (n.agendada) return '<span class="novidade-alcance-info">Ainda não publicada</span>';
    const pct = totalUsuariosNovidades ? Math.round((n.lidas / totalUsuariosNovidades) * 100) : 0;
    const removidas = n.removidas ? ` · ${n.removidas} ${n.removidas === 1 ? 'removeu' : 'removeram'} do sino` : '';
    return `<span class="novidade-alcance"><span class="novidade-alcance-linha"><strong>${n.lidas}</strong> de ${totalUsuariosNovidades} leram</span><span class="novidade-alcance-info">${pct}%${removidas}</span></span>`;
}

function renderizarTabelaNovidades() {
    const tbody = document.getElementById('listaNovidades');
    if (!tbody) return;

    if (novidadesAtuais.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="6" class="table-empty-state">
                <span class="material-symbols-outlined">celebration</span>
                Nenhuma novidade publicada ainda.
            </td></tr>`;
        return;
    }

    tbody.innerHTML = novidadesAtuais.map(n => `
        <tr>
            <td data-label="Título">${escapeHtml(n.titulo)}</td>
            <td data-label="Texto">${escapeHtml(n.texto)}</td>
            <td data-label="Leva para" class="novidade-nowrap">${escapeHtml(DESTINOS_NOVIDADE[n.destino || ''] || '—')}</td>
            <td data-label="Publicação"><span class="novidade-data-cell">${n.agendada ? '<span class="novidade-agendada-badge">Agendada</span>' : ''}<span class="novidade-nowrap">${formatarDataHora(n.data)}</span></span></td>
            <td data-label="Alcance">${htmlAlcanceNovidade(n)}</td>
            <td data-label="Ações">
                <div class="action-buttons">
                    <button class="btn-icon" title="Editar novidade" onclick="abrirEditorNovidade('${escapeAttr(n.id)}')">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button class="btn-icon" title="Excluir novidade" onclick="excluirNovidade('${escapeAttr(n.id)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </td>
        </tr>`).join('');
}

// Rótulos de ação iguais aos do sino do app (DESTINOS_NOTIFICACAO em app.js).
const ACOES_PREVIA_NOVIDADE = { home: 'Ver Início', calculadora: 'Criar churrasco', historico: 'Ver histórico', perfil: 'Ver perfil', combos: 'Ver Meus combos' };

function atualizarPreviaNovidade() {
    const tituloEl = document.getElementById('previa-titulo');
    const textoEl = document.getElementById('previa-texto');
    const acaoEl = document.getElementById('previa-acao');
    if (!tituloEl || !textoEl || !acaoEl) return;

    const titulo = document.getElementById('novidade-titulo').value.trim();
    const texto = document.getElementById('novidade-texto').value.trim();
    tituloEl.textContent = titulo || 'Título da novidade';
    tituloEl.classList.toggle('novidade-previa-vazio', !titulo);
    textoEl.textContent = texto || 'Texto da novidade';
    textoEl.classList.toggle('novidade-previa-vazio', !texto);

    const acao = ACOES_PREVIA_NOVIDADE[document.getElementById('novidade-destino').value];
    acaoEl.hidden = !acao;
    acaoEl.innerHTML = acao ? `${escapeHtml(acao)}<span class="material-symbols-outlined">chevron_right</span>` : '';

    // Mesma regra do app: o título nunca quebra, a fonte encolhe até 11px.
    tituloEl.style.fontSize = '';
    let tamanho = parseFloat(getComputedStyle(tituloEl).fontSize);
    while (tituloEl.scrollWidth > tituloEl.clientWidth && tamanho > 11) {
        tamanho -= 0.5;
        tituloEl.style.fontSize = `${tamanho}px`;
    }
}

function paraValorDatetimeLocal(iso) {
    const d = new Date(iso);
    const dois = v => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

async function abrirEditorNovidade(id) {
    const existente = id ? novidadesAtuais.find(n => n.id === id) : null;
    if (id && !existente) return;
    // Novidade já publicada não troca de data; nova ou agendada pode (campo vazio = publicar agora).
    const podeAgendar = !existente || existente.agendada;

    const opcoesDestino = Object.entries(DESTINOS_NOVIDADE).map(([valor, rotulo]) =>
        `<option value="${valor}"${(existente?.destino || '') === valor ? ' selected' : ''}>${rotulo}</option>`).join('');

    const rotuloBotao = (agendando) => {
        if (!existente) return agendando ? 'Agendar' : 'Publicar';
        return existente.agendada && !agendando ? 'Publicar agora' : 'Salvar';
    };

    const resultado = await Swal.fire({
        title: existente ? 'Editar novidade' : 'Nova novidade',
        width: 'min(520px, 96vw)',
        html: `
            <div class="combo-editor-campos novidade-campos">
                <label>Título
                    <input type="text" id="novidade-titulo" maxlength="60" value="${escapeHtml(existente ? existente.titulo : '')}">
                </label>
                <label>Texto
                    <textarea id="novidade-texto" maxlength="200" rows="3">${escapeHtml(existente ? existente.texto : '')}</textarea>
                </label>
                <label>Leva para
                    <select id="novidade-destino">${opcoesDestino}</select>
                </label>
                ${podeAgendar ? `
                <label>Publicar em
                    <input type="datetime-local" id="novidade-agendar" min="${paraValorDatetimeLocal(new Date())}" value="${existente && existente.agendada ? paraValorDatetimeLocal(existente.data) : ''}">
                    <span class="novidade-dica">Deixe em branco para publicar agora. Os apps atualizam o sino a cada 5 minutos.</span>
                </label>` : ''}
            </div>
            <div class="novidade-previa">
                <span class="novidade-previa-rotulo">Prévia no sino do usuário</span>
                <div class="novidade-previa-card">
                    <div class="sino-item sino-tipo-novidade nao-lida">
                        <span class="sino-icone"><span class="material-symbols-outlined">celebration</span></span>
                        <div class="sino-corpo">
                            <span class="sino-etiqueta">Novidade</span>
                            <div class="sino-titulo"><span class="sino-ponto"></span><span class="sino-titulo-texto" id="previa-titulo"></span></div>
                            <div class="sino-texto" id="previa-texto"></div>
                            <div class="sino-rodape-item"><span>agora</span><span class="sino-acao" id="previa-acao" hidden></span></div>
                        </div>
                        <span class="sino-remover"><span class="material-symbols-outlined">close</span></span>
                    </div>
                </div>
            </div>`,
        showCancelButton: true,
        confirmButtonText: rotuloBotao(!!(existente && existente.agendada)),
        cancelButtonText: 'Cancelar',
        confirmButtonColor: 'var(--admin-accent)',
        focusConfirm: false,
        didOpen: () => {
            ['novidade-titulo', 'novidade-texto'].forEach(campoId => document.getElementById(campoId).addEventListener('input', atualizarPreviaNovidade));
            document.getElementById('novidade-destino').addEventListener('change', atualizarPreviaNovidade);
            atualizarPreviaNovidade();
            if (document.fonts && document.fonts.ready) document.fonts.ready.then(atualizarPreviaNovidade);
            const campo = document.getElementById('novidade-agendar');
            if (campo) campo.addEventListener('input', () => { Swal.getConfirmButton().textContent = rotuloBotao(!!campo.value); });
        },
        preConfirm: () => {
            const titulo = document.getElementById('novidade-titulo').value.trim();
            const texto = document.getElementById('novidade-texto').value.trim();
            if (!titulo) { Swal.showValidationMessage('Informe o título.'); return false; }
            if (!texto) { Swal.showValidationMessage('Informe o texto.'); return false; }
            const dados = { titulo, texto, destino: document.getElementById('novidade-destino').value || null };
            const campo = document.getElementById('novidade-agendar');
            if (campo && campo.value) {
                const quando = new Date(campo.value);
                if (isNaN(quando.getTime()) || quando <= new Date()) { Swal.showValidationMessage('Escolha uma data e hora futuras.'); return false; }
                dados.publicarEm = quando.toISOString();
            }
            return dados;
        }
    });

    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(existente ? `/novidades/${encodeURIComponent(existente.id)}` : '/novidades', {
            method: existente ? 'PUT' : 'POST',
            body: JSON.stringify(resultado.value)
        });
        const agendou = !!resultado.value.publicarEm;
        Swal.fire(
            existente ? 'Salvo!' : agendou ? 'Agendada!' : 'Publicada!',
            existente ? 'Novidade atualizada.' : agendou ? 'Ela aparece para os usuários na data escolhida.' : 'Os usuários verão no sino de notificações.',
            'success');
        carregarNovidades();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

async function excluirNovidade(id) {
    const novidade = novidadesAtuais.find(n => n.id === id);
    if (!novidade) return;

    const resultado = await Swal.fire({
        title: 'Excluir novidade?',
        text: `"${novidade.titulo}" some do sino de todos os usuários.`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sim, excluir',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252'
    });

    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(`/novidades/${encodeURIComponent(id)}`, { method: 'DELETE' });
        Swal.fire('Excluída!', 'Novidade removida.', 'success');
        carregarNovidades();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

let feedbacksAtuais = [];

async function carregarFeedbacks() {
    const tbody = document.getElementById('listaFeedbacks');
    if (!tbody) return;

    try {
        feedbacksAtuais = await fetchAdmin('/feedbacks');
        renderizarTabelaFeedbacks(filtrarFeedbacks(feedbacksAtuais));
        atualizarMediaFeedback(feedbacksAtuais);
    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:32px; color:var(--admin-text-secondary);">Erro ao carregar feedbacks: ${escapeHtml(error.message)}</td></tr>`;
    }
}

function atualizarMediaFeedback(feedbacks) {
    const card = document.getElementById('feedbackMediaCard');
    if (!card) return;

    if (!feedbacks || feedbacks.length === 0) {
        card.style.display = 'none';
        return;
    }

    const media = feedbacks.reduce((soma, f) => soma + f.estrelas, 0) / feedbacks.length;
    const semConta = feedbacks.filter(f => f.semConta).length;
    const sufixoSemConta = semConta ? `, ${semConta} sem conta` : '';
    document.getElementById('feedbackMediaValor').textContent =
        `${media.toFixed(1)} ★ (${feedbacks.length} avaliaç${feedbacks.length === 1 ? 'ão' : 'ões'}${sufixoSemConta})`;
    card.style.display = '';
}

function filtrarFeedbacks(feedbacks) {
    const filtro = document.getElementById('filtroEstrelas');
    const valor = filtro ? filtro.value : '';
    const termo = termoDaBusca('buscaFeedbacks');
    return feedbacks.filter(f => (!valor || String(f.estrelas) === valor) && contemBusca(termo, f.nome, f.email, f.mensagem));
}

function renderizarEstrelas(quantidade) {
    return '★'.repeat(quantidade) + '☆'.repeat(5 - quantidade);
}

function renderizarTabelaFeedbacks(feedbacks) {
    const tbody = document.getElementById('listaFeedbacks');
    if (!tbody) return;

    if (feedbacksAtuais.length > 0 && feedbacks.length === 0) {
        tbody.innerHTML = linhaBuscaVazia(5);
        return;
    }

    if (!feedbacks || feedbacks.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="5" class="table-empty-state">
                <span class="material-symbols-outlined">rate_review</span>
                Nenhum feedback por aqui ainda.
            </td></tr>`;
        return;
    }

    tbody.innerHTML = feedbacks.map(f => {
        const badgeEditado = f.foiEditado
            ? ` <span class="badge-editado">(editado)</span>`
            : '';

        const dataTexto = f.foiEditado && f.dataAtualizacao
            ? `<span class="feedback-data-cell">${formatarDataHora(f.dataAtualizacao)}${badgeEditado}</span>`
            : `${formatarDataHora(f.dataCriacao)}`;

        const botaoOlho = f.foiEditado
            ? `<button class="btn-icon" title="Ver histórico de edições" onclick="verHistoricoFeedback('${escapeAttr(f.id)}')">
                <span class="material-symbols-outlined feedback-icone-editado">visibility</span>
               </button>`
            : '';

        return `
        <tr>
            <td data-label="Usuário">
                <div class="user-cell">
                    <div class="user-avatar">${f.semConta ? '?' : (f.nome ? f.nome.charAt(0).toUpperCase() : '?')}</div>
                    <div class="user-details">
                        <span class="user-name">${escapeHtml(f.nome)}</span>
                        <span class="user-email">${f.semConta ? 'Não criou conta' : escapeHtml(f.email)}</span>
                    </div>
                </div>
            </td>
            <td data-label="Nota"><span class="feedback-estrelas">${renderizarEstrelas(f.estrelas)}</span></td>
            <td data-label="Mensagem">${f.mensagem ? escapeHtml(f.mensagem) : '<span class="feedback-sem-mensagem">Sem mensagem</span>'}</td>
            <td data-label="Data">${dataTexto}</td>
            <td data-label="Ações">
                <div class="action-buttons">
                    ${botaoOlho}
                    <button class="btn-icon danger" title="Excluir feedback" onclick="excluirFeedback('${escapeAttr(f.id)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </td>
        </tr>`;
    }).join('');
}

async function verHistoricoFeedback(id) {
    try {
        const historico = await fetchAdmin(`/feedbacks/${encodeURIComponent(id)}/historico`);

        let htmlContent = '<div class="historico-lista">';

        historico.forEach(item => {
            const tagBadge = item.eAtual
                ? '<span class="historico-tag atual">Versão Atual</span>'
                : `<span class="historico-tag">${escapeHtml(item.rotulo)}</span>`;

            const estrelas = '★'.repeat(item.estrelas) + '☆'.repeat(5 - item.estrelas);

            htmlContent += `
                <div class="historico-item${item.eAtual ? ' atual' : ''}">
                    <div class="historico-item-header">
                        <strong>${tagBadge}</strong>
                        <small class="feedback-sem-mensagem">${formatarDataHora(item.data)}</small>
                    </div>
                    <div class="historico-estrelas">${estrelas}</div>
                    <div class="historico-mensagem">${item.mensagem ? escapeHtml(item.mensagem) : '<em>(Sem mensagem)</em>'}</div>
                </div>`;
        });

        htmlContent += '</div>';

        Swal.fire({
            title: 'Histórico de Edições',
            html: htmlContent,
            width: 520,
            confirmButtonText: 'Fechar',
            confirmButtonColor: 'var(--admin-accent)'
        });

    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

function setupFiltroFeedbacks() {
    const filtro = document.getElementById('filtroEstrelas');
    if (!filtro) return;
    filtro.addEventListener('change', () => renderizarTabelaFeedbacks(filtrarFeedbacks(feedbacksAtuais)));
}

async function excluirFeedback(id) {
    const resultado = await Swal.fire({
        title: 'Excluir feedback?',
        text: 'Esse feedback será apagado permanentemente.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Sim, excluir',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252'
    });

    if (!resultado.isConfirmed) return;

    try {
        await fetchAdmin(`/feedbacks/${encodeURIComponent(id)}`, { method: 'DELETE' });
        Swal.fire('Excluído!', 'Feedback removido com sucesso.', 'success');
        carregarFeedbacks();
    } catch (error) {
        Swal.fire('Erro', error.message, 'error');
    }
}

let logsAtuais = [];

const LOG_CATEGORIA_LABEL = {
    Login: 'Login',
    Usuarios: 'Usuários',
    Churrascos: 'Churrascos',
    Precos: 'Preços',
    Dicas: 'Dicas',
    Combos: 'Combos',
    Produtos: 'Produtos',
    Novidades: 'Novidades',
    Feedback: 'Feedback',
    Sistema: 'Sistema'
};

async function carregarLogs() {
    const tbody = document.getElementById('listaLogs');
    if (!tbody) return;

    try {
        logsAtuais = await fetchAdmin('/logs');
        renderizarTabelaLogs(filtrarLogs(logsAtuais));
    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:32px; color:var(--admin-text-secondary);">Erro ao carregar logs: ${escapeHtml(error.message)}</td></tr>`;
    }
}

function filtrarLogs(logs) {
    const filtro = document.getElementById('filtroCategoriaLog');
    const valor = filtro ? filtro.value : '';
    const termo = termoDaBusca('buscaLogs');
    return logs.filter(l => (!valor || l.categoria === valor)
        && contemBusca(termo, l.atorNome, l.atorEmail, l.dispositivo, l.ip, l.acao));
}

function renderizarTabelaLogs(logs) {
    const tbody = document.getElementById('listaLogs');
    if (!tbody) return;

    if (logsAtuais.length > 0 && logs.length === 0) {
        tbody.innerHTML = linhaBuscaVazia(4);
        return;
    }

    if (!logs || logs.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="4" class="table-empty-state">
                <span class="material-symbols-outlined">history</span>
                Nenhum log registrado ainda.
            </td></tr>`;
        return;
    }

    // Log de auditoria não tem botão de excluir de propósito -- não reintroduzir esse endpoint/botão.
    tbody.innerHTML = logs.map(l => `
        <tr>
            <td data-label="Quem / Dispositivo">
                <div class="user-cell">
                    <div class="user-avatar">${l.atorNome ? l.atorNome.charAt(0).toUpperCase() : '?'}</div>
                    <div class="user-details">
                        <span class="user-name">${escapeHtml(l.atorNome)}${l.souVoce ? ' <span class="log-voce-tag">(você)</span>' : ''}</span>
                        <span class="user-email">${escapeHtml(l.dispositivo)} · ${escapeHtml(l.ip)}</span>
                    </div>
                </div>
            </td>
            <td data-label="Categoria"><span class="log-categoria-pill">${escapeHtml(LOG_CATEGORIA_LABEL[l.categoria] || l.categoria)}</span></td>
            <td data-label="Ação">${escapeHtml(l.acao)}</td>
            <td data-label="Data">${formatarDataHora(l.dataHora)}</td>
        </tr>`).join('');
}

function setupFiltroLogs() {
    const filtro = document.getElementById('filtroCategoriaLog');
    if (!filtro) return;
    filtro.addEventListener('change', () => renderizarTabelaLogs(filtrarLogs(logsAtuais)));
}

function formatarDataHora(isoStr) {
    if (!isoStr) return '--';
    try {
        const d = new Date(isoStr);
        return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch { return isoStr; }
}

(function habilitarArrastarParaRolar() {
    let elementoArrastando = null;
    let inicioX = 0, inicioY = 0, scrollInicialX = 0, scrollInicialY = 0;
    let houveArrasto = false;

    const SELETOR_IGNORAR = 'input, textarea, select, button, a, .icon-btn, .btn, [contenteditable="true"]';

    function encontrarContainerRolavel(el) {
        let atual = el;
        while (atual && atual !== document.body && atual !== document.documentElement) {
            const style = getComputedStyle(atual);
            const rolavelY = (style.overflowY === 'auto' || style.overflowY === 'scroll') && atual.scrollHeight > atual.clientHeight;
            const rolavelX = (style.overflowX === 'auto' || style.overflowX === 'scroll') && atual.scrollWidth > atual.clientWidth;
            if (rolavelY || rolavelX) return atual;
            atual = atual.parentElement;
        }
        return null;
    }

    document.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        if (e.target.closest(SELETOR_IGNORAR)) return;

        const container = encontrarContainerRolavel(e.target);
        if (!container) return;

        elementoArrastando = container;
        inicioX = e.clientX;
        inicioY = e.clientY;
        scrollInicialX = container.scrollLeft;
        scrollInicialY = container.scrollTop;
        houveArrasto = false;
    });

    document.addEventListener('pointermove', (e) => {
        if (!elementoArrastando || e.pointerType !== 'mouse') return;

        const deltaX = e.clientX - inicioX;
        const deltaY = e.clientY - inicioY;
        if (!houveArrasto && Math.abs(deltaX) < 4 && Math.abs(deltaY) < 4) return;

        if (!houveArrasto) document.body.classList.add('arrastando-scroll-ativo');
        houveArrasto = true;

        elementoArrastando.scrollLeft = scrollInicialX - deltaX;
        elementoArrastando.scrollTop = scrollInicialY - deltaY;
        e.preventDefault();
    });

    function pararArrasto() {
        elementoArrastando = null;
        document.body.classList.remove('arrastando-scroll-ativo');
    }
    document.addEventListener('pointerup', pararArrasto);
    document.addEventListener('pointercancel', pararArrasto);
    window.addEventListener('blur', pararArrasto);

    document.addEventListener('click', (e) => {
        if (houveArrasto) {
            e.preventDefault();
            e.stopPropagation();
            houveArrasto = false;
        }
    }, true);
})();
