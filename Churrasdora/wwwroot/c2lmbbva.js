const API_BASE_URL = '/api';

// Rede de segurança: qualquer erro assíncrono que escape de um try/catch ainda avisa o
// Super Admin em vez de falhar em silêncio.
window.addEventListener('unhandledrejection', (event) => {
    console.error('Erro não tratado:', event.reason);
    if (typeof Swal !== 'undefined') {
        Swal.fire('Erro inesperado', 'Ocorreu um erro inesperado. Tente novamente.', 'error');
    }
});

// --- SANITIZAÇÃO CONTRA XSS ---
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Escapa texto de usuário para uso dentro de onclick="fn('...')" (atributo com aspas
// duplas contendo um literal JS entre aspas simples).
function escapeAttr(str) {
    return String(str ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

// Bug achado pelo dono (2026-09-22): valor.toFixed(2).replace('.', ',') só troca o separador
// decimal, nunca teve separador de milhar -- em valores grandes (ex: dashboard de investimento
// total) virava "136649,36" em vez de "136.649,36". Mesmo fix aplicado em app.js.
function formatarMoeda(valor) {
    return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

document.addEventListener('DOMContentLoaded', () => {
    verificarAcesso();
});

// Achado num QA externo (2026-09-22): antes, essa função só checava o localStorage (que
// qualquer um falsifica no DevTools) e chamava window.location.href pra redirecionar -- mas isso
// NÃO interrompe a execução do resto do script, então setupNavigation/carregarDashboard/etc
// (ver iniciarPainel abaixo) rodavam de qualquer jeito enquanto o redirect ainda nem tinha
// completado, deixando a estrutura inteira do painel visível por uma fração de segundo pra
// QUALQUER visitante. Agora: nada do painel roda até o backend confirmar de verdade (token real,
// role SuperAdmin de verdade) -- o localStorage aqui é só uma saída rápida/barata pra quem
// claramente nunca logou, não é a prova real. Ver #admin-loading-gate em c2lmbbva.html, que cobre
// a tela inteira até essa confirmação passar.
async function verificarAcesso() {
    const token = localStorage.getItem('churras_token');
    const isSuperAdmin = localStorage.getItem('isSuperAdmin');

    if (!token || isSuperAdmin !== 'true') {
        window.location.href = 'index.html';
        return;
    }

    try {
        // Reaproveita o dashboard como "prova de vida" -- é o endpoint mais barato que já exige
        // [Authorize(Roles = "SuperAdmin")], e o resultado é cacheado pra carregarDashboard() não
        // precisar buscar de novo.
        dashboardCache = await fetchAdmin('/dashboard');
    } catch (error) {
        // fetchAdmin já limpa o localStorage e redireciona sozinho em 401/403. Pra qualquer outro
        // erro (rede instável, servidor acordando, etc.) mostra o motivo real em vez de deixar o
        // Super Admin de verdade preso num "Verificando..." pra sempre, sem nunca revelar o painel.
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
    carregarDicas();
    carregarFeedbacks();
    carregarLogs();
    setupFilters();
    setupBuscaUsuarios();
    setupFiltroFeedbacks();
    setupFiltroLogs();
    setupNotificacoes();
    setupModals();
    setupMonitor();

    const btnAdicionarDica = document.getElementById('btnAdicionarDica');
    if (btnAdicionarDica) btnAdicionarDica.addEventListener('click', adicionarDica);
}

// Fallback quando o servidor não manda um "mensagem" próprio no corpo do erro.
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
        // fetch() só lança exceção quando a requisição nem chega a sair (sem internet,
        // servidor fora do ar, DNS, CORS) — nunca por causa de um status de erro HTTP.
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

// Usado pelos cards clicáveis do Dashboard: dispara o clique real do item do menu (evita
// duplicar a lógica de trocar de seção/marcar ativo/fechar sidebar) e, pra churrascos,
// também aplica o filtro de status (futuro/passado).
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

    const fecharSidebarMobile = () => {
        sidebar.classList.remove('open');
        if (overlay) overlay.classList.remove('active');
    };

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
        btnMenuMobile.addEventListener('click', () => {
            sidebar.classList.toggle('open');
            if (overlay) overlay.classList.toggle('active');
        });
    }

    if (overlay) {
        overlay.addEventListener('click', fecharSidebarMobile);
    }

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

// Ajuste de fonte dos valores do dashboard: encolhe até caber em vez de truncar com "...",
// e sempre define um title com o valor completo (tooltip no hover).
const METRICA_FONTE_MAX_PX = 24; // valor original definido em .metric-info .value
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

// Dashboard
async function carregarDashboard() {
    try {
        // Reaproveita a resposta já buscada por verificarAcesso() (mesma chamada usada como
        // "prova de vida" de SuperAdmin) só na primeira vez -- evita um fetch duplicado logo na
        // entrada do painel. Zera em seguida pra cliques em "Atualizar" sempre buscarem de novo.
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

// Usuários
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

// Reaplica o termo de busca já digitado após recarregar a lista (ex: depois de editar/excluir).
function filtrarUsuarios(usuarios) {
    const busca = document.getElementById('buscaUsuarios');
    const termo = busca ? busca.value.trim().toLowerCase() : '';
    if (!termo) return usuarios;

    return usuarios.filter(u =>
        (u.nome && u.nome.toLowerCase().includes(termo)) ||
        (u.email && u.email.toLowerCase().includes(termo))
    );
}

function renderizarTabelaUsuarios(usuarios) {
    const tbody = document.getElementById('listaUsuarios');
    tbody.innerHTML = '';

    if (usuarios.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="4" class="table-empty-state">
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

function setupBuscaUsuarios() {
    const busca = document.getElementById('buscaUsuarios');
    if (!busca) return;

    busca.addEventListener('input', () => {
        renderizarTabelaUsuarios(filtrarUsuarios(usuariosAtuais));
    });
}

// Contas que se autoexcluíram (sinal de churn) — carregado à parte porque, ao contrário
// dos usuários, o registro de origem já foi apagado do banco e não existe mais em nenhuma
// lista já carregada pela tela; precisa de um endpoint (GET /admin/contas-excluidas) dedicado.
let contasExcluidasAtuais = [];

async function carregarContasExcluidas() {
    try {
        contasExcluidasAtuais = await fetchAdmin('/contas-excluidas');
        atualizarBadgeNotificacoes();
    } catch (error) {
        console.error(error);
    }
}

// --- Sino de notificações (novos cadastros + exclusões de conta) ---
// Reaproveita os dados já carregados de usuários e contas excluídas. Um corte inicial
// (localStorage) evita que tudo que já existia antes apareça como "novo" de uma vez;
// a partir daí, cada notificação some da lista só quando o admin remove ela mesmo
// (lixeira individual ou "Limpar tudo") — não desaparece sozinha ao abrir o painel.
const NOTIF_LAST_SEEN_KEY = 'admin_notif_last_seen';
const NOTIF_DISMISSED_KEY = 'admin_notif_dismissed';

function obterUltimaVisualizacaoNotificacoes() {
    let valor = localStorage.getItem(NOTIF_LAST_SEEN_KEY);
    if (!valor) {
        // Primeiro uso desse recurso: não retroage marcando tudo que já existia como "novo".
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

// Remove só essa notificação da lista (não apaga o usuário nem o registro de exclusão).
// stopPropagation é necessário porque o innerHTML do painel é recriado durante o clique —
// sem isso, o listener de "clicar fora fecha o painel" vê um target já desconectado do DOM
// (panel.contains() dá falso) e fecha o painel sozinho.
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

    // Reconfere periodicamente, já que o admin pode deixar a aba aberta por horas sem recarregar.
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

// Churrascos
let todosChurrascos = [];

async function carregarChurrascos() {
    try {
        todosChurrascos = await fetchAdmin('/churrascos');
        renderizarChurrascos(todosChurrascos);
    } catch (error) {
        console.error(error);
        Swal.fire('Erro', error.message || 'Não foi possível carregar a lista de churrascos.', 'error');
    }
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
                <div style="font-size: 12px; color: var(--admin-text-secondary);">${c.localEvento ? escapeHtml(c.localEvento) : 'Local não definido'}</div>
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
                carregarUsuarios(); // Atualiza contador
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
            const un = item.unidadeMedida ? ` ${item.unidadeMedida}` : '';
            cardapio += `- ${item.nome} (${item.quantidade.toFixed(1).replace('.', ',')}${un})${val}\n`;
        });
    } else {
        cardapio = 'Nenhum item registrado.\n';
    }

    const totalAdultos = c.convidados.homens + c.convidados.mulheres + c.convidados.adultosSemAlcool;
    const valorPorPessoa = totalAdultos > 0 ? formatarMoeda(c.valorTotal / totalAdultos) : '0,00';

    const pessoasArr = [];
    if (c.convidados.homens > 0) pessoasArr.push(`${c.convidados.homens} Homens`);
    if (c.convidados.mulheres > 0) pessoasArr.push(`${c.convidados.mulheres} Mulheres`);
    if (c.convidados.criancas > 0) pessoasArr.push(`${c.convidados.criancas} Crianças`);
    if (c.convidados.adultosSemAlcool > 0) pessoasArr.push(`${c.convidados.adultosSemAlcool} não bebem álcool`);

    let texto = `🔥 ${escapeHtml(c.nomeEvento)} 🔥\n
📅 Data: ${dataFormatada}
⏰ Horário: ${horario}
📍 Local: ${c.localEvento ? escapeHtml(c.localEvento) : 'Não definido'}\n
👥 Pessoas: ${pessoasArr.join(', ')}\n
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

// Filtros
function setupFilters() {
    const filtroUser = document.getElementById('filtroUsuario');
    const filtroStatus = document.getElementById('filtroStatus');

    const aplicarFiltros = () => {
        const userVal = filtroUser.value;
        const statusVal = filtroStatus.value;
        const hoje = new Date().toISOString().split('T')[0];

        let filtrados = todosChurrascos;

        if (userVal) {
            filtrados = filtrados.filter(c => c.usuarioId === userVal);
        }

        if (statusVal) {
            if (statusVal === 'futuro') {
                filtrados = filtrados.filter(c => c.dataEvento && c.dataEvento >= hoje);
            } else if (statusVal === 'passado') {
                filtrados = filtrados.filter(c => c.dataEvento && c.dataEvento < hoje);
            }
        }

        renderizarChurrascos(filtrados);
    };

    filtroUser.addEventListener('change', aplicarFiltros);
    filtroStatus.addEventListener('change', aplicarFiltros);
}

// Modais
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

    // Fechar clicando fora (no overlay escurecido), sem fechar ao clicar dentro do card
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
            carregarChurrascos(); // Para atualizar nomes nas tabelas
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

// =============================================
// MONITOR DO SISTEMA
// =============================================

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
        
        // O scraping roda em background; atualiza a tela após alguns segundos pra refletir
        // o novo status (pendente/rodando).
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

        // O workflow do GitHub Actions demora um pouco pra sair do estado "queued" e
        // aparecer aqui — atualiza depois de alguns segundos pra já refletir o "rodando agora".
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

        // --- Card: API ---
        aplicarStatusCard('Api', data.api.status, 'Online');
        document.getElementById('monUptime').textContent    = data.api.uptime;
        document.getElementById('monIniciadaEm').textContent = formatarDataHora(data.api.iniciadaEm);
        document.getElementById('monAmbiente').textContent  = data.api.ambiente;
        document.getElementById('monDotnet').textContent    = data.api.versaoDotnet;

        // --- Card: Banco ---
        aplicarStatusCard('Banco', data.banco.status, data.banco.status === 'ok' ? 'Conectado' : 'Erro');
        document.getElementById('monBancoMensagem').textContent = data.banco.mensagem;

        // --- Card: Scraper ---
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
        // formatarDataHora já converte pro horário local do navegador (toLocaleString) -- o " UTC"
        // que tinha aqui antes era rótulo errado sobrando de quando o valor cru (sem conversão) era
        // mostrado direto. Achado junto do bug de "Última atualização" adiantada 3h (fuso).
        document.getElementById('monProximaExecucao').textContent = formatarDataHora(data.scraper.proximaExecucaoAgendada);

        // --- Tabela de preços ---
        renderizarTabelaPrecos(data.precos);

        // --- Card: Sentry ---
        renderizarSentryCard(data.sentry);

        // --- Card: Backup do Banco ---
        renderizarBackupCard(data.backup);

        // --- Alerta de banco vazio ---
        const alerta = document.getElementById('alertaScraperVazio');
        if (alerta) {
            alerta.style.display = data.precos.length === 0 ? 'flex' : 'none';
        }

        // Timestamp da última atualização do monitor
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

/**
 * Aplica classes de status (ok/aviso/erro/pendente) nos elementos de um card de monitor.
 * @param {string} nomeCard  - Sufixo dos IDs: 'Api', 'Banco', 'Scraper'
 * @param {string} status    - 'ok' | 'aviso' | 'erro' | 'pendente'
 * @param {string} labelBadge - Texto exibido no badge
 */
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

/**
 * Preenche o card de erros do Sentry com os dados retornados pelo /monitor.
 * @param {{configurado: boolean, erro: string|null, issues: Array}} sentry
 */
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
            ? `<a href="${escapeAttr(i.link)}" target="_blank" rel="noopener noreferrer" class="sentry-issue-titulo">${tituloHtml}</a>`
            : `<div class="sentry-issue-titulo">${tituloHtml}</div>`;
        return `
            <div class="sentry-issue-item">
                <div class="sentry-issue-header">
                    <span class="sentry-issue-nivel nivel-${escapeAttr(i.nivel || 'error')}">${escapeHtml(i.nivel || 'error')}</span>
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

/**
 * Preenche o card de status do backup semanal do banco com os dados do /monitor.
 * @param {{configurado: boolean, status: string, descricao: string, ultimaExecucao: string|null, link: string|null}} backup
 */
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

/**
 * Preenche a tabela de preços com os dados retornados pelo /monitor.
 * @param {Array} precos
 */
function renderizarTabelaPrecos(precos) {
    // Guarda a lista COMPLETA (sem filtro) — editar/travar/excluir precisam achar qualquer
    // item por nome, mesmo um escondido pelo filtro de categoria no momento.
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

/** Desenha as linhas da tabela de preços a partir de precosAtuais, aplicando categoriaFiltroAtual. */
function renderizarLinhasPrecos() {
    const tbody = document.getElementById('listaPrecos');
    if (!tbody) return;

    const precos = categoriaFiltroAtual === 'Todos'
        ? precosAtuais
        : precosAtuais.filter(p => p.categoria === categoriaFiltroAtual);

    if (!precosAtuais || precosAtuais.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="6" class="table-empty-state">
                <span class="material-symbols-outlined">price_change</span>
                Nenhum preço no banco ainda. O scraper ainda não rodou.
            </td></tr>`;
        return;
    }

    if (precos.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="6" class="table-empty-state">
                <span class="material-symbols-outlined">filter_list</span>
                Nenhum item na categoria "${escapeHtml(categoriaFiltroAtual)}".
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

    // Sufixo mostrando a unidade real usada no cálculo (pedido do dono: deixar claro se o preço
    // é por kg, por unidade, ou por pacote/saco fechado de um tamanho específico). A maioria das
    // carnes e alguns petiscos são vendidos a granel por kg (padrão); os que só existem em
    // embalagem fechada (não dá pra comprar "meio pacote") têm o tamanho exato do pacote.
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
        // Card #59 fase 1 (2026-09-21)
        'BatataFrita':      ' (kg)',
        'AneisDeCebola':    ' (kg)',
        'PolentaFrita':     ' (kg)',
        'MolhoBarbecue':    ' (garrafa)',
        'MolhoChimichurri': ' (garrafa)',
        'PimentaDoReino':   ' (pote)',
        'SalGrosso':        ' (kg)',
        // Card #59 fase 2 (2026-09-21)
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
        // (PimentaBiquinho/AlhoFrito já têm sufixo definido acima -- valor idêntico, só mudou de
        // categoria pra Tempero)
        'Paprica':          ' (pote)',
        'Alecrim':          ' (pote)',
        'Oregano':          ' (pote)',
        'Cominho':          ' (pote)',
        'AlhoPicado':       ' (kg)',
        'TemperoProntoParaCarne': ' (pacote)',
        'MolhoIngles':      ' (garrafa)',
        'Limao':            ' (kg)',
        // Ajuste de ingredientes (2026-09-21)
        'TemperoVerde':     ' (pacote)',
        'SalDeParrilla':    ' (pacote)',
        'AzeiteDeOliva':    ' (garrafa)',
        'MostardaComMel':   ' (garrafa)',
        'Alcool':           ' (frasco)',
        'FosforoIsqueiro':  ' (unidade)',
        'SacoDeLixo':       ' (pacote)',
        'ToalhaDePapel':    ' (pacote)',
        'CervejaSemAlcool': ' (lata 350ml)',
        'ChaGelado':        ' (garrafa 1,5L)',
        'Ice':              ' (lata 269ml)',
        'AguaComGas':       ' (garrafa 500ml)',
    };

    // "Arroz1kg"/"Carvao3kg" são chaves internas (usadas pra achar o preço certo no cálculo),
    // não nomes de exibição — sem isso aparecia "Arroz1kg (pacote 1kg)" pro admin, redundante e feio.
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
        // Card #59 (2026-09-21)
        'AneisDeCebola': 'Anéis de Cebola',
        'BatataFrita': 'Batata Frita',
        'PolentaFrita': 'Polenta Frita',
        'MolhoBarbecue': 'Molho Barbecue',
        'MolhoChimichurri': 'Molho Chimichurri',
        'PimentaDoReino': 'Pimenta do Reino',
        'SalGrosso': 'Sal Grosso',
        // Card #59 fase 2 (2026-09-21)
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
        'CervejaSemAlcool': 'Cerveja Sem Álcool',
        'ChaGelado': 'Chá Gelado',
        'AguaComGas': 'Água com Gás',
        'MaioneseDeBatata': 'Maionese de Batata',
        'CostelaDeCordeiro': 'Costela de Cordeiro',
        'PernilDeCordeiro': 'Pernil de Cordeiro',
        'PaletaDeCordeiro': 'Paleta de Cordeiro',
        'CarreDeCordeiro': 'Carré de Cordeiro',
        // Ajuste de ingredientes (2026-09-21)
        'TemperoVerde': 'Tempero Verde',
        'SalDeParrilla': 'Sal de Parrilla',
        'AzeiteDeOliva': 'Azeite de Oliva',
        'MostardaComMel': 'Mostarda e Mel',
    };

    tbody.innerHTML = precos.map(p => {
        const classe = catClasse[p.categoria] || 'outros';
        const valor  = `R$ ${formatarMoeda(Number(p.valorPorKg))}`;
        const data   = formatarDataHora(p.dataAtualizacao);
        const nomeBase = nomeBaseExibicao[p.nomeProduto] ?? p.nomeProduto;
        const nomeExibido = escapeHtml(nomeBase) + escapeHtml(sufixoUnidade[p.nomeProduto] ?? sufixoUnidadePadrao);
        const manualBadge = p.ajustadoManualmente
            ? `<span class="badge" style="background:rgba(255,180,161,0.15); color:var(--admin-accent); margin-left:8px;" title="Preço travado — o scraper não sobrescreve">Manual</span>`
            : '';
        return `
            <tr>
                <td data-label="Produto"><strong>${nomeExibido}</strong>${manualBadge}</td>
                <td data-label="Categoria"><span class="cat-badge ${classe}">${escapeHtml(p.categoria)}</span></td>
                <td data-label="Valor / kg" style="font-weight:700; color: var(--admin-accent);">${valor}</td>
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

    if (novoValor === undefined) return; // cancelado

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

// Liga = trava o preço no valor JÁ exibido (sem abrir modal, sem mudar o valor).
// Desliga = volta a deixar o scraper atualizar esse item na próxima rodada.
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
        carregarMonitor(); // recarrega pra desfazer visualmente o switch se a chamada falhou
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

// --- Dicas do Dia ---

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

    tbody.innerHTML = dicas.map(d => `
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

    if (texto === undefined) return; // cancelado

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

    if (novoTexto === undefined) return; // cancelado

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

// --- Feedback dos usuários ---
let feedbacksAtuais = [];

async function carregarFeedbacks() {
    const tbody = document.getElementById('listaFeedbacks');
    if (!tbody) return;

    try {
        feedbacksAtuais = await fetchAdmin('/feedbacks');
        renderizarTabelaFeedbacks(filtrarFeedbacks(feedbacksAtuais));
    } catch (error) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:32px; color:var(--admin-text-secondary);">Erro ao carregar feedbacks: ${escapeHtml(error.message)}</td></tr>`;
    }
}

function filtrarFeedbacks(feedbacks) {
    const filtro = document.getElementById('filtroEstrelas');
    const valor = filtro ? filtro.value : '';
    if (!valor) return feedbacks;
    return feedbacks.filter(f => String(f.estrelas) === valor);
}

function renderizarEstrelas(quantidade) {
    return '★'.repeat(quantidade) + '☆'.repeat(5 - quantidade);
}

function renderizarTabelaFeedbacks(feedbacks) {
    const tbody = document.getElementById('listaFeedbacks');
    if (!tbody) return;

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

        // Envolve data+badge num único elemento: numa célula com display:flex (visão mobile),
        // texto solto e um <span> viram itens de flex separados e empilham em linhas distintas.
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
                    <div class="user-avatar">${f.nome ? f.nome.charAt(0).toUpperCase() : '?'}</div>
                    <div class="user-details">
                        <span class="user-name">${escapeHtml(f.nome)}</span>
                        <span class="user-email">${escapeHtml(f.email)}</span>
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

// --- Logs de auditoria ---
let logsAtuais = [];

const LOG_CATEGORIA_LABEL = {
    Login: 'Login',
    Usuarios: 'Usuários',
    Churrascos: 'Churrascos',
    Precos: 'Preços',
    Dicas: 'Dicas',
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
    if (!valor) return logs;
    return logs.filter(l => l.categoria === valor);
}

function renderizarTabelaLogs(logs) {
    const tbody = document.getElementById('listaLogs');
    if (!tbody) return;

    if (!logs || logs.length === 0) {
        tbody.innerHTML = `
            <tr><td colspan="4" class="table-empty-state">
                <span class="material-symbols-outlined">history</span>
                Nenhum log registrado ainda.
            </td></tr>`;
        return;
    }

    // Log de auditoria não tem botão de excluir de propósito: perderia o sentido de
    // auditoria se desse pra apagar rastro pelo próprio painel.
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

/** Formata uma string ISO 8601 para dd/mm/aaaa HH:MM no fuso local. */
function formatarDataHora(isoStr) {
    if (!isoStr) return '--';
    try {
        const d = new Date(isoStr);
        return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch { return isoStr; }
}

// ---- ARRASTAR PRA ROLAR NO MOUSE (PC) ----
// Mesma função de wwwroot/app.js (pedido do dono, "faz isso em todos os scroll que tem no PC") --
// cobre as tabelas de Preços/Usuários/Logs do painel, que também tinham só scroll de rodinha.
// Ver comentários completos na versão do app.js.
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
