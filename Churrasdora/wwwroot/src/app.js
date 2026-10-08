const API_URL = '/api';

// No plano grátis a instância pode estar acordando (ou acabou de subir um deploy): se uma chamada à API passa de
// 5 s, mostra o aviso até que nenhuma chamada fique pendente.
(function instalarAvisoServidorLento() {
    const ATRASO_MS = 5000;
    const fetchOriginal = window.fetch.bind(window);
    let pendentes = 0;
    let timer = null;
    const aviso = () => document.getElementById('aviso-servidor-lento');

    window.fetch = function (entrada, opcoes) {
        const url = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || '';
        if (!url.includes('/api/')) return fetchOriginal(entrada, opcoes);

        pendentes++;
        if (!timer) timer = setTimeout(() => aviso()?.classList.add('visivel'), ATRASO_MS);
        return fetchOriginal(entrada, opcoes).finally(() => {
            pendentes--;
            if (pendentes > 0) return;
            clearTimeout(timer);
            timer = null;
            aviso()?.classList.remove('visivel');
        });
    };
})();

window.addEventListener('unhandledrejection', (event) => {
    console.error('Erro não tratado:', event.reason);
    if (typeof showToast === 'function') {
        showToast('Ocorreu um erro inesperado. Tente novamente.', 'error');
    }
});

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Escapa pra uso dentro de onclick="fn('...')" -- precisa escapar o literal JS (aspa simples/barra invertida) antes do atributo HTML (aspa dupla), nunca na ordem inversa.
function escapeAttr(str) {
    return String(str ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

const FONTE_EMAIL_MAX_PX = 18;
const FONTE_EMAIL_MIN_PX = 11;
function ajustarFonteEmail(el) {
    if (!el) return;
    el.style.fontSize = FONTE_EMAIL_MAX_PX + 'px';
    let tamanho = FONTE_EMAIL_MAX_PX;
    while (el.scrollWidth > el.clientWidth && tamanho > FONTE_EMAIL_MIN_PX) {
        tamanho -= 1;
        el.style.fontSize = tamanho + 'px';
    }
}
window.addEventListener('resize', function () {
    ajustarFonteEmail(document.getElementById('profile-email'));
});

function toggleTheme() {
    const isLight = document.body.classList.toggle('light-theme');
    localStorage.setItem('churras_theme', isLight ? 'light' : 'dark');
    atualizarCheckboxTema(isLight);
    if (typeof renderGoogleButton === 'function') renderGoogleButton();
}

function atualizarCheckboxTema(isLight) {
    document.querySelectorAll('#theme-checkbox, .theme-toggle-input').forEach(checkbox => {
        checkbox.checked = isLight;
    });
}

const savedTheme = localStorage.getItem('churras_theme') || 'dark';
if (savedTheme === 'light') {
    document.body.classList.add('light-theme');
} else {
    document.body.classList.remove('light-theme');
}

let churrascosCarregados = [];
let churrascoEditandoId = null;
let churrascoExibindoModal = null;
let churrascoChecklistAtual = null;
let detalhesDesatualizados = false;
let telaVoltarDetalhes = 'history-section';
let telaVoltarChecklist = 'history-section';

let currentToken = localStorage.getItem('churras_token') || null;
let currentEmail = localStorage.getItem('churras_email') || null;
let currentAuthMode = 'login';

const ACCORDION_SECOES = ['bovino', 'suino', 'frango', 'cordeiro', 'petisco', 'molho', 'tempero', 'bebida', 'outros', 'generico'];

const FECHAR_MODAL_POR_ID = {
    'export-modal': () => fecharExportacao(),
    'confirm-modal': () => fecharConfirmacao(),
    'confirm-remover-item-modal': () => fecharRemoverItem(),
    'forgot-password-modal': () => fecharEsqueciSenha(),
    'logout-modal': () => fecharConfirmacaoLogout(),
    'delete-account-modal': () => fecharExclusaoConta(),
    'ajustar-peso-modal': () => fecharAjustarPeso(),
    'ajustar-quantidade-modal': () => fecharAjustarQuantidade(),
    'redefinir-item-modal': () => fecharRedefinirItem(),
    'alterar-nome-modal': () => fecharAlterarNome(),
    'alterar-senha-modal': () => fecharAlterarSenha(),
    'combo-editor-modal': () => fecharEditorCombo(),
    'combo-excluir-modal': () => fecharExcluirCombo(),
    'combo-salvar-modal': () => fecharSalvarCombo(),
    'link-enviado-modal': () => fecharLinkEnviado(),
    'feedback-modal': () => fecharFeedback(),
    'feedback-obrigado-modal': () => fecharObrigadoFeedback(),
    'convidado-editar-modal': () => fecharEditarConvidado(),
    'convidados-limpar-modal': () => fecharLimparConvidados(),
    'convidado-adicionar-modal': () => fecharAdicionarConvidado(),
    'despesa-extra-modal': () => fecharDespesaExtra(),
    'convidado-valores-modal': () => fecharValoresConvidado(),
    'pix-modal': () => fecharPix(),
    'pix-padrao-modal': () => responderPixPadrao(false),
    'pix-remover-modal': () => responderRemoverPix(false),
    'pix-qr-modal': () => fecharQrPix(),
    'convidados-baixar-modal': () => responderBaixarCalculo(false),
    'convidados-leva-modal': () => responderLevaRepetida(false)
};

document.addEventListener('click', (event) => {
    if (!event.target.classList.contains('modal') || !event.target.classList.contains('active')) return;
    const fechar = FECHAR_MODAL_POR_ID[event.target.id];
    if (fechar) fechar();
    else event.target.classList.remove('active');
});

document.addEventListener('DOMContentLoaded', () => {
    configurarNotificacoes();
    renderizarOpcoes('grid-bovino', EnumBovino, 'bovino', OrdemExibicaoBovino);
    renderizarOpcoes('grid-suino', EnumSuino, 'suino', OrdemExibicaoSuino);
    renderizarOpcoes('grid-frango', EnumFrango, 'frango', OrdemExibicaoFrango);
    renderizarOpcoes('grid-cordeiro', EnumCordeiro, 'cordeiro');
    renderizarOpcoes('grid-petisco', EnumPetisco, 'petisco', OrdemExibicaoPetisco);
    renderizarOpcoes('grid-bebida', EnumBebida, 'bebida', OrdemExibicaoBebida);
    renderizarOpcoes('grid-outros', EnumOutros, 'outros');
    renderizarOpcoes('grid-molho', EnumMolho, 'molho', OrdemExibicaoMolho);
    renderizarOpcoes('grid-tempero', EnumTempero, 'tempero', OrdemExibicaoTempero);

    document.getElementById('btn-confirmar-excluir').addEventListener('click', confirmarDeletar);

    document.getElementById('delete-account-confirmacao').addEventListener('input', atualizarBotaoExcluirConta);

    const authForm = document.getElementById('auth-form');
    if (authForm) {
        authForm.addEventListener('input', salvarRascunhoAuth);
    }

    // Enter em campo comum só fecha o teclado (blur), não envia -- exclui BUTTON/TEXTAREA de
    // propósito p/ manter acessibilidade via teclado no botão de enviar.
    const churrascoForm = document.getElementById('churrasco-form');
    if (churrascoForm) {
        churrascoForm.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || event.target.tagName === 'BUTTON' || event.target.tagName === 'TEXTAREA') return;
            event.preventDefault();
            event.target.blur();
        });
        churrascoForm.addEventListener('change', (event) => {
            if (!event.target.matches('input[type="checkbox"][name^="chk_"]')) return;
            atualizarContadorAccordion(event.target.name.replace('chk_', ''));
            if (event.target.name === 'chk_generico') sincronizarSelecaoGenericos();
        });
    }

    document.querySelectorAll('#feedback-star-rating .material-symbols-outlined').forEach(estrela => {
        estrela.addEventListener('click', () => selecionarEstrelasFeedback(Number(estrela.dataset.estrela)));
        estrela.addEventListener('mouseenter', () => {
            const valor = Number(estrela.dataset.estrela);
            atualizarEstrelasFeedback(valor);
            atualizarLabelEstrelasFeedback(valor);
        });
    });
    const feedbackStarRating = document.getElementById('feedback-star-rating');
    if (feedbackStarRating) {
        feedbackStarRating.addEventListener('mouseleave', () => {
            atualizarEstrelasFeedback(feedbackEstrelasSelecionadas);
            atualizarLabelEstrelasFeedback(feedbackEstrelasSelecionadas);
        });
    }

    atualizarMargemExtra(document.getElementById('margemExtra'));
    montarMarcasDuracao();
    atualizarDuracaoEvento(document.getElementById('duracaoEvento'));

    atualizarCheckboxTema(savedTheme === 'light');

    checkAuth();
});

function renderizarOpcoes(containerId, opcoesArray, prefixo, ordemExibicao) {
    const container = document.getElementById(containerId);
    const indices = ordemExibicao || opcoesArray.map((_, i) => i);
    container.innerHTML = indices.map(index => `
        <label class="md-checkbox">
            <input type="checkbox" name="chk_${prefixo}" value="${index}">
            <span class="checkmark"></span>
            ${opcoesArray[index].replace(/\//g, '/<wbr>')}
        </label>
    `).join('');
}

function formatarMoeda(valor) {
    return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// dataEvento às vezes vem num formato que new Date() não reconhece (ex: digitado direto no campo
// texto antes de virar type=date) -- sem essa checagem, toLocaleDateString() devolve a string
// literal "Invalid Date" pro usuário em vez de cair no fallback.
function formatarDataEvento(dataEvento) {
    if (!dataEvento) return null;
    const data = new Date(dataEvento + 'T00:00:00');
    return isNaN(data.getTime()) ? null : data;
}

function formatarQuantidade(quantidade, unidadeMedida) {
    const casasDecimais = unidadeMedida === 'kg' ? 1 : 0;
    return quantidade.toFixed(casasDecimais);
}

// Normaliza pro singular antes de pluralizar -- churrascos salvos antes desse fix guardaram a
// unidade já no plural ("potes"), sem isso viraria "potess" pra quantidade > 1.
function formatarUnidade(quantidade, unidadeMedida) {
    if (unidadeMedida === 'kg') return unidadeMedida;
    const partes = unidadeMedida.split(' ');
    let primeira = partes[0];
    const jaEstaPlural = primeira.toLowerCase().endsWith('s');
    if (quantidade === 1 && jaEstaPlural) primeira = primeira.slice(0, -1);
    else if (quantidade !== 1 && !jaEstaPlural) primeira += 's';
    partes[0] = primeira;
    return partes.join(' ');
}

function obterSelecionados(prefixo) {
    const checkboxes = document.querySelectorAll(`input[name="chk_${prefixo}"]:checked`);
    // Produtos genéricos têm Guid como valor: parseInt devolveria só o começo numérico dele.
    return Array.from(checkboxes).map(cb => prefixo === 'generico' ? cb.value : parseInt(cb.value));
}

function toggleAccordionSection(nome) {
    const card = document.getElementById(`accordion-${nome}`);
    if (card) card.classList.toggle('open');
}

function definirAberturaAccordion(nome, aberto) {
    const card = document.getElementById(`accordion-${nome}`);
    if (card) card.classList.toggle('open', aberto);
}

function atualizarContadorAccordion(nome) {
    const badge = document.getElementById(`count-${nome}`);
    if (!badge) return;
    const total = obterSelecionados(nome).length;
    badge.textContent = total;
    badge.classList.toggle('visible', total > 0);
}

function resetarAccordion() {
    ACCORDION_SECOES.forEach(nome => {
        definirAberturaAccordion(nome, false);
        atualizarContadorAccordion(nome);
    });
    definirAberturaAccordion('margem', false);
}

function showView(viewId) {
    console.log(`[showView] showing view: ${viewId}`);
    const target = document.getElementById(viewId);
    if (!target) {
        console.error(`[showView] view element not found: ${viewId}`);
        return;
    }
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    target.classList.add('active');
}

function telaAtiva() {
    return document.querySelector('.content-section.active')?.id || 'history-section';
}

// Histórico do navegador: cada tela do app é uma entrada, então o Voltar (do navegador e do Android) volta uma tela em vez de sair do site.
// A entrada 0 é só uma base: chegar nela com o Voltar quer dizer "sair do app".
let pilhaTelas = [];
let trocandoAba = false;
let restaurandoHistorico = false;

// O endereço mostra só o nome da tela (#history, #profile...), sem o "-section" do id.
function hashDaTela(secao) {
    return '#' + secao.replace(/-section$/, '');
}

const TELAS_DE_CHURRASCO = ['divisao-section', 'convidados-section', 'checklist-section', 'detalhes-section'];

function churrascoDaTela(secao) {
    return {
        'divisao-section': churrascoDivisaoAtual,
        'convidados-section': churrascoConvidadosAtual,
        'checklist-section': churrascoChecklistAtual,
        'detalhes-section': churrascoExibindoModal
    }[secao] || null;
}

function registrarNoHistorico(secao) {
    if (restaurandoHistorico) return;
    try {
        const estado = history.state;
        const novo = { secao, idx: 1, churrascoId: churrascoDaTela(secao)?.id ?? null };
        if (!estado || typeof estado.idx !== 'number') {
            history.replaceState({ secao: '__base', idx: 0 }, '');
            history.pushState(novo, '', hashDaTela(secao));
            pilhaTelas = ['__base', secao];
        } else if (estado.secao === '__base') {
            history.pushState(novo, '', hashDaTela(secao));
            pilhaTelas = ['__base', secao];
        } else if (estado.secao === secao || trocandoAba) {
            novo.idx = estado.idx;
            history.replaceState(novo, '', hashDaTela(secao));
            pilhaTelas[estado.idx] = secao;
        } else {
            novo.idx = estado.idx + 1;
            history.pushState(novo, '', hashDaTela(secao));
            pilhaTelas.length = novo.idx;
            pilhaTelas[novo.idx] = secao;
        }
    } catch (e) { /* sem History API: o app funciona sem o Voltar */ }
}

// Seta de voltar da tela: se a tela de origem é a entrada anterior, usa o Voltar do navegador para o histórico não crescer em círculo.
function voltarPara(destino) {
    const idx = history.state?.idx;
    if (typeof idx === 'number' && idx > 1 && pilhaTelas[idx - 1] === destino) history.back();
    else navigate(destino);
}

function atualizarTelaAoVoltar(secao) {
    if (secao === 'divisao-section' && churrascoDivisaoAtual) renderizarDivisao();
    else if (secao === 'convidados-section' && churrascoConvidadosAtual) renderizarConvidados();
    else if (secao === 'checklist-section' && churrascoChecklistAtual) renderizarChecklist();
}

// Mostra a tela de uma entrada do histórico; telas de churrasco reabrem o churrasco da entrada se ele não for o que está na memória.
function mostrarEntradaDoHistorico(estado) {
    let secao = estado.secao;
    if (TELAS_DE_CHURRASCO.includes(secao)) {
        const atual = churrascoDaTela(secao);
        if (!atual || atual.id !== estado.churrascoId) {
            const churras = churrascosCarregados.find(c => c.id === estado.churrascoId);
            if (!churras) {
                secao = 'history-section';
            } else {
                if (secao === 'divisao-section') abrirDivisao(churras, 'history-section');
                else if (secao === 'convidados-section') abrirConvidados(churras, 'history-section');
                else if (secao === 'checklist-section') abrirChecklist(churras, 'history-section');
                else {
                    abrirDetalhes(churras);
                    telaVoltarDetalhes = 'history-section';
                }
                return;
            }
        }
    } else if (!document.getElementById(secao)) {
        secao = 'history-section';
    }
    navigate(secao);
    atualizarTelaAoVoltar(secao);
}

window.addEventListener('popstate', evento => {
    if (!currentToken) return;
    const estado = evento.state;

    const modal = Array.from(document.querySelectorAll('.modal.active')).pop();
    if (modal) {
        const fechar = FECHAR_MODAL_POR_ID[modal.id];
        if (fechar) fechar();
        else modal.classList.remove('active');
        const tela = telaAtiva();
        const idx = (estado?.idx ?? 0) + 1;
        try {
            history.pushState({ secao: tela, idx, churrascoId: churrascoDaTela(tela)?.id ?? null }, '', hashDaTela(tela));
            pilhaTelas.length = idx;
            pilhaTelas[idx] = tela;
        } catch (e) { /* ignora */ }
        return;
    }

    if (!estado) return;
    if (estado.secao === '__base') {
        history.back();
        return;
    }

    restaurandoHistorico = true;
    try {
        mostrarEntradaDoHistorico(estado);
    } finally {
        restaurandoHistorico = false;
    }
    pilhaTelas[estado.idx] = telaAtiva();
});

function navigate(sectionId) {
    console.log(`[navigate] navigating to section: ${sectionId}`);
    const target = document.getElementById(sectionId);
    if (!target) {
        console.warn(`[navigate] section element not found: ${sectionId}`);
        if (sectionId === 'home-section') {
            console.log(`[navigate] home-section not found, falling back to calculator-section`);
            navigate('calculator-section');
        }
        return;
    }
    
    if (sectionId === 'detalhes-section' && detalhesDesatualizados && churrascoExibindoModal) {
        detalhesDesatualizados = false;
        const voltar = telaVoltarDetalhes;
        abrirDetalhes(churrascoExibindoModal);
        telaVoltarDetalhes = voltar;
        return;
    }

    document.querySelectorAll('.content-section').forEach(s => s.classList.remove('active'));
    target.classList.add('active');
    registrarNoHistorico(sectionId);

    const mainContent = document.querySelector('.main-content');
    if (mainContent) {
        mainContent.scrollTop = 0;
        // Fallback para mobile/Safari e transições de layout
        setTimeout(() => {
            mainContent.scrollTop = 0;
        }, 50);
    }
    
    atualizarNavegacao(sectionId);
    if (sectionId === 'profile-section') ajustarFonteEmail(document.getElementById('profile-email'));
    if (sectionId === 'calculator-section' || sectionId === 'combos-section') carregarCombos();
    if (sectionId === 'calculator-section' || sectionId === 'combos-section') carregarProdutosGenericos();
}

// Detalhes e Checklist abrem a partir do Histórico, então mantêm a aba dele ativa.
const SECAO_PARA_ABA = {
    'home-section': 'home-section',
    'calculator-section': 'calculator-section',
    'history-section': 'history-section',
    'detalhes-section': 'history-section',
    'checklist-section': 'history-section',
    'convidados-section': 'history-section',
    'divisao-section': 'history-section',
    'profile-section': 'profile-section',
    'combos-section': 'profile-section'
};

function atualizarNavegacao(sectionId) {
    const aba = SECAO_PARA_ABA[sectionId];
    try { sessionStorage.setItem('churras_secao', aba); } catch (e) { /* sem sessionStorage: abre no Início */ }
    document.querySelectorAll('.top-nav-item, .avatar-btn, .tabbar-item[data-section]').forEach(btn => {
        const ativo = btn.dataset.section === aba;
        btn.classList.toggle('active', ativo);
        if (ativo) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
    });

    const tabbar = document.getElementById('bottom-tabbar');
    const indice = tabbar ? Array.from(tabbar.querySelectorAll('.tabbar-item[data-section]')).findIndex(btn => btn.dataset.section === aba) : -1;
    if (indice >= 0) tabbar.style.setProperty('--tabbar-indice', indice);
    atualizarTituloTela(sectionId);
}

const TITULO_TELA = {
    'home-section': 'Início',
    'calculator-section': 'Novo churrasco',
    'history-section': 'Histórico',
    'detalhes-section': 'Detalhes',
    'checklist-section': 'Lista de compras',
    'convidados-section': 'Convidados',
    'divisao-section': 'Divisão',
    'profile-section': 'Perfil',
    'combos-section': 'Meus combos'
};

function atualizarTituloTela(sectionId = telaAtiva()) {
    const el = document.getElementById('top-titulo-tela');
    if (!el) return;
    const titulo = sectionId === 'calculator-section' && churrascoEditandoId ? 'Editar churrasco' : (TITULO_TELA[sectionId] || '');
    if (el.textContent === titulo) return;
    el.textContent = titulo;
    el.classList.remove('troca');
    void el.offsetWidth;
    el.classList.add('troca');
}

// A Política de Privacidade (e qualquer link pra outra página) recarrega o app ao voltar; sem isso o app
// sempre reabriria no Início em vez da tela de onde a pessoa saiu.
function secaoSalva() {
    let salva = null;
    try { salva = sessionStorage.getItem('churras_secao'); } catch (e) { /* ignora */ }
    return ['calculator-section', 'history-section', 'profile-section'].includes(salva) ? salva : 'home-section';
}

function esquecerSecaoSalva() {
    try { sessionStorage.removeItem('churras_secao'); } catch (e) { /* ignora */ }
}

function atualizarAvatar() {
    const foto = localStorage.getItem('churras_foto');
    const fotoValida = foto && /^https:\/\//i.test(foto) ? foto : null;
    document.querySelectorAll('.avatar').forEach(avatar => {
        const img = avatar.querySelector('.avatar-img');
        img.onerror = () => {
            avatar.classList.remove('com-foto');
            img.removeAttribute('src');
        };
        if (fotoValida) {
            img.src = fotoValida;
            avatar.classList.add('com-foto');
        } else {
            img.removeAttribute('src');
            avatar.classList.remove('com-foto');
        }
    });
}

// Teclado virtual aberto: esconde a barra pra ela não subir junto com o teclado e roubar espaço.
const INPUT_COM_TECLADO = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]), textarea';
document.addEventListener('focusin', e => {
    if (e.target.matches?.(INPUT_COM_TECLADO)) document.body.classList.add('teclado-aberto');
});
document.addEventListener('focusout', e => {
    if (e.relatedTarget?.matches?.(INPUT_COM_TECLADO)) return;
    document.body.classList.remove('teclado-aberto');
});

async function carregarHistorico() {
    const listEl = document.getElementById('historico-list');
    listEl.innerHTML = '<div class="empty-state">Carregando histórico...</div>';

    try {
        const res = await fetch(`${API_URL}/churrasco`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return false;
        }

        const data = await res.json();
        churrascosCarregados = data;

        atualizarDashboardHome(data);
        carregarNotificacoes();

        if (data.length === 0) {
            listEl.innerHTML = '<div class="empty-state">Nenhum evento encontrado.<br>Crie sua primeira lista no menu!</div>';
            return true;
        }

        listEl.innerHTML = data.map(churras => {
            const dataCriacao = churras.dataCriacao ? new Date(churras.dataCriacao).toLocaleDateString('pt-BR') : 'Data não informada';
            return `
                <div class="history-item" data-churrasco-id="${churras.id}">
                    <div class="history-left">
                        <div class="history-icon-badge">
                            <span class="material-symbols-outlined">restaurant</span>
                        </div>
                        <div class="history-info">
                            <h4>${escapeHtml(churras.nomeEvento)}</h4>
                            <div class="history-meta">
                                <span class="meta-item">
                                    <span class="material-symbols-outlined">calendar_month</span> ${dataCriacao}
                                </span>
                                <span class="meta-item">
                                    <span class="material-symbols-outlined">kebab_dining</span> ${churras.totalCarneKg.toFixed(1)}kg
                                </span>
                                <span class="meta-item cost">
                                    <span class="material-symbols-outlined">payments</span> R$\u00A0${formatarMoeda(churras.valorTotal)}
                                </span>
                            </div>
                        </div>
                    </div>
                    <div class="history-actions">
                        <button type="button" class="icon-btn view-btn" onclick='abrirDetalhes(${escapeHtml(JSON.stringify(churras))})' title="Ver Lista">
                            <span class="material-symbols-outlined">visibility</span>
                        </button>
                        <button type="button" class="icon-btn checklist-btn" onclick='abrirChecklist(${escapeHtml(JSON.stringify(churras))})' title="Lista de compras">
                            <span class="material-symbols-outlined">check_circle</span>
                        </button>
                        <button type="button" class="icon-btn convidados-btn" onclick='abrirConvidados(${escapeHtml(JSON.stringify(churras))})' title="Convidados">
                            <span class="material-symbols-outlined">groups</span>
                        </button>
                        <button type="button" class="icon-btn edit-btn" onclick="editarChurrasco('${churras.id}')" title="Editar">
                            <span class="material-symbols-outlined">edit</span>
                        </button>
                        <button type="button" class="icon-btn delete-btn danger" onclick="abrirConfirmacao('${churras.id}', '${escapeAttr(churras.nomeEvento)}')" title="Apagar">
                            <span class="material-symbols-outlined">delete</span>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        return true;

    } catch (err) {
        listEl.innerHTML = '<div class="empty-state">Erro ao carregar histórico.</div>';
        atualizarDashboardHome([]);
        return true;
    }
}

function animarNumero(elemento, valorFinal, formatarFn, duracaoMs = 800) {
    if (!elemento) return;
    const inicioTempo = performance.now();
    function passo(agora) {
        const progresso = Math.min((agora - inicioTempo) / duracaoMs, 1);
        const facilitado = 1 - Math.pow(1 - progresso, 3);
        elemento.textContent = formatarFn(valorFinal * facilitado);
        if (progresso < 1) requestAnimationFrame(passo);
    }
    requestAnimationFrame(passo);
}

// Depois do horário, o churrasco continua como "Acontecendo agora" por esse tempo e então sai do card.
const JANELA_EVENTO_EM_ANDAMENTO_MS = 6 * 60 * 60 * 1000;

// Data e horário do churrasco são "hora de relógio de parede" (sem fuso): valem no relógio de quem está vendo.
function instanteDoEvento(churras) {
    const dia = formatarDataEvento(churras.dataEvento);
    if (!dia) return null;
    const partes = /^(\d{1,2}):(\d{2})$/.exec(churras.horarioEvento || '');
    if (!partes) return { dia, instante: null };
    const instante = new Date(dia);
    instante.setHours(Number(partes[1]), Number(partes[2]), 0, 0);
    return { dia, instante };
}

function textoQuandoEvento(evento, agora, hoje) {
    if (evento.instante) {
        const ms = evento.instante - agora;
        if (ms <= 0) return 'Acontecendo agora!';
        const diffDias = Math.round((evento.dia - hoje) / 86400000);
        if (diffDias === 0) {
            const minutos = Math.ceil(ms / 60000);
            if (minutos < 60) return minutos <= 1 ? 'Daqui a 1 minuto' : `Daqui a ${minutos} minutos`;
            const horas = Math.floor(minutos / 60);
            return horas === 1 ? 'Daqui a 1 hora' : `Daqui a ${horas} horas`;
        }
    }
    const diffDias = Math.round((evento.dia - hoje) / 86400000);
    if (diffDias === 0) return 'É hoje!';
    if (diffDias === 1) return 'É amanhã!';
    return `Daqui a ${diffDias} dias`;
}

function atualizarProximoEvento(data) {
    const container = document.getElementById('home-proximo-evento');
    if (!container) return;

    const agora = new Date();
    const hoje = new Date(agora);
    hoje.setHours(0, 0, 0, 0);

    const futuros = data
        .map(c => ({ churras: c, ...instanteDoEvento(c) }))
        .filter(e => e.dia)
        .filter(e => e.instante ? agora - e.instante <= JANELA_EVENTO_EM_ANDAMENTO_MS : e.dia >= hoje)
        .sort((a, b) => (a.instante || a.dia) - (b.instante || b.dia));

    if (futuros.length === 0) {
        container.style.display = 'none';
        return;
    }

    const proximo = futuros[0];
    const quando = textoQuandoEvento(proximo, agora, hoje);
    const horario = proximo.instante ? ` às ${proximo.churras.horarioEvento}h` : '';

    document.getElementById('proximo-evento-nome').textContent = proximo.churras.nomeEvento;
    // Data e horário ficam juntos (nowrap): se não couber na linha, quebra antes deles, nunca no meio.
    document.getElementById('proximo-evento-quando').innerHTML =
        `${escapeHtml(quando)} — <span style="white-space: nowrap;">${escapeHtml(proximo.dia.toLocaleDateString('pt-BR') + horario)}</span>`;
    container.style.display = 'flex';
    container.onclick = () => {
        try {
            abrirDetalhes(proximo.churras);
        } catch (err) {
            console.error('Erro ao abrir detalhes do próximo evento:', err);
            showToast('Não foi possível abrir os detalhes deste churrasco.', 'error');
        }
    };
}

async function definirDicaDoDia() {
    const el = document.getElementById('home-dica-texto');
    if (!el || !currentToken) return;

    try {
        const res = await fetch(`${API_URL}/churrasco/dicas`, {
            headers: { 'Authorization': `Bearer ${currentToken}` }
        });
        if (!res.ok) return;

        const dicas = await res.json();
        if (Array.isArray(dicas) && dicas.length > 0) {
            el.textContent = dicas[Math.floor(Math.random() * dicas.length)];
        }
    } catch (error) {
        console.error('Erro ao carregar dica do dia:', error);
    }
}

function atualizarEstatisticasPerfil(data) {
    const convidados = data.reduce((acc, c) => {
        const g = c.convidados || {};
        return acc + (g.homens || 0) + (g.mulheres || 0) + (g.criancas || 0);
    }, 0);
    const carneKg = data.reduce((acc, c) => acc + (c.totalCarneKg || 0), 0);
    const definir = (id, texto) => {
        const el = document.getElementById(id);
        if (el) el.textContent = texto;
    };
    definir('profile-stat-churras', data.length.toLocaleString('pt-BR'));
    definir('profile-stat-carne', `${carneKg.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kg`);
    definir('profile-stat-convidados', convidados.toLocaleString('pt-BR'));
}

function atualizarDashboardHome(data) {
    const totalChurras = data.length;
    const totalCost = data.reduce((acc, c) => acc + (c.valorTotal || 0), 0);
    const totalMeat = data.reduce((acc, c) => acc + (c.totalCarneKg || 0), 0);

    animarNumero(document.getElementById('stat-total-churras'), totalChurras, v => Math.round(v).toString());
    animarNumero(document.getElementById('stat-total-cost'), totalCost,
        v => `R$\u00A0${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    animarNumero(document.getElementById('stat-total-meat'), totalMeat,
        v => `${v.toFixed(1).replace('.', ',')} kg`);

    atualizarEstatisticasPerfil(data);
    atualizarProximoEvento(data);

    const recentListEl = document.getElementById('home-recent-list');
    if (!recentListEl) return;

    if (data.length === 0) {
        recentListEl.innerHTML = `
            <div class="recent-empty-state">
                <span class="material-symbols-outlined">restaurant_menu</span>
                <p>Nenhum evento recente. Crie um novo churrasco para ver sua atividade aqui!</p>
            </div>
        `;
        return;
    }

    const sortedData = [...data].sort((a, b) => new Date(b.dataCriacao) - new Date(a.dataCriacao));
    const recentItems = sortedData.slice(0, 2);

    recentListEl.innerHTML = recentItems.map(churras => {
        const dataCriacao = churras.dataCriacao ? new Date(churras.dataCriacao).toLocaleDateString('pt-BR') : 'Data não informada';
        return `
            <div class="recent-activity-item" onclick='abrirDetalhes(${escapeHtml(JSON.stringify(churras))})'>
                <div class="activity-left">
                    <div class="activity-icon-indicator">
                        <span class="material-symbols-outlined">celebration</span>
                    </div>
                    <div class="activity-details">
                        <h4>${escapeHtml(churras.nomeEvento)}</h4>
                        <span>${dataCriacao}</span>
                    </div>
                </div>
                <div class="activity-right">
                    <span class="activity-cost">R$\u00A0${formatarMoeda(churras.valorTotal)}</span>
                    <span class="material-symbols-outlined chevron">chevron_right</span>
                </div>
            </div>
        `;
    }).join('');
}

function atualizarMargemExtra(input) {
    const pct = Math.min(100, Math.max(0, parseFloat(input.value) || 0));
    const valorEl = document.getElementById('margemExtraValor');
    if (valorEl) valorEl.textContent = `${pct}%`;
    const badgeEl = document.getElementById('count-margem');
    if (badgeEl) badgeEl.textContent = `${pct}%`;

    input.style.setProperty('--pct', `${pct}%`);
}

// Degraus do controle de duração: finos nas primeiras horas, espaçados depois (um slider linear de 1 a 72 não deixa escolher 4h x 8h no celular).
const DURACOES_EVENTO = [1, 2, 3, 4, 5, 6, 8, 10, 12, 24, 48, 72];

// Um rótulo por degrau, todos à mesma distância (o slider anda em passos iguais).
function montarMarcasDuracao() {
    const marcas = document.getElementById('duracaoMarcas');
    if (!marcas || marcas.childElementCount) return;
    DURACOES_EVENTO.forEach((h, i) => {
        const marca = document.createElement('span');
        marca.textContent = `${h}h`;
        marca.style.setProperty('--p', i / (DURACOES_EVENTO.length - 1));
        marcas.appendChild(marca);
    });
}

function duracaoDoSlider() {
    const input = document.getElementById('duracaoEvento');
    return DURACOES_EVENTO[parseInt(input.value, 10)] || 4;
}

function atualizarDuracaoEvento(input) {
    const horas = DURACOES_EVENTO[parseInt(input.value, 10)] || 4;
    const texto = `${horas} ${horas === 1 ? 'hora' : 'horas'}`;
    document.getElementById('duracaoEventoValor').textContent = texto;
    input.setAttribute('aria-valuetext', texto);

    const pct = (parseInt(input.value, 10) / (DURACOES_EVENTO.length - 1)) * 100;
    input.style.setProperty('--pct', `${pct}%`);
}

function definirDuracaoEvento(horas) {
    const alvo = Number(horas) || 4;
    let melhor = 0;
    DURACOES_EVENTO.forEach((h, i) => {
        if (Math.abs(h - alvo) < Math.abs(DURACOES_EVENTO[melhor] - alvo)) melhor = i;
    });
    const input = document.getElementById('duracaoEvento');
    input.value = melhor;
    atualizarDuracaoEvento(input);
}

let salvandoChurrasco = false;

const GRUPO_CONVIDADOS = ['qtdHomens', 'qtdMulheres', 'qtdCriancas'];

function limparErrosFormulario() {
    document.querySelectorAll('#churrasco-form .campo-erro').forEach(el => el.remove());
    document.querySelectorAll('#churrasco-form .input-erro').forEach(el => {
        el.classList.remove('input-erro');
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
    });
}

// Marca os campos com problema e põe a frase embaixo de "ancora" (o bloco que contém os campos).
function marcarErroFormulario(chave, campos, ancora, mensagem) {
    campos.forEach(campo => {
        campo.classList.add('input-erro');
        campo.setAttribute('aria-invalid', 'true');
        campo.setAttribute('aria-describedby', `erro-${chave}`);
    });
    const aviso = document.createElement('p');
    aviso.className = 'campo-erro';
    aviso.id = `erro-${chave}`;
    aviso.setAttribute('role', 'alert');
    aviso.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">error</span><span></span>`;
    aviso.lastElementChild.textContent = mensagem;
    ancora.appendChild(aviso);
    return { campos, aviso };
}

// Devolve true se está tudo certo. Se não, marca TODOS os problemas e rola até o primeiro.
function validarFormularioChurrasco(payload, totalPessoas) {
    limparErrosFormulario();
    const erros = [];
    const porId = id => document.getElementById(id);

    const nome = porId('nomeEvento');
    if (!(payload.nomeEvento || '').trim()) {
        erros.push(marcarErroFormulario('nome', [nome], nome.closest('.input-field'), 'Informe o nome do churrasco.'));
    }

    const camposGrupo = GRUPO_CONVIDADOS.map(porId);
    const cartaoConvidados = porId('qtdHomens').closest('.section-card');
    if (totalPessoas === 0) {
        erros.push(marcarErroFormulario('convidados', camposGrupo, cartaoConvidados, 'Informe pelo menos 1 convidado.'));
    } else if (totalPessoas > 1000) {
        erros.push(marcarErroFormulario('convidados', camposGrupo, cartaoConvidados, 'O máximo é 1.000 convidados.'));
    }

    if (erros.length === 0) return true;

    const primeiro = erros[0];
    primeiro.aviso.scrollIntoView({ behavior: 'smooth', block: 'center' });
    primeiro.campos[0].focus({ preventScroll: true });
    return false;
}

function limparErroFormulario(chave) {
    document.querySelectorAll(`#churrasco-form [aria-describedby="erro-${chave}"]`).forEach(el => {
        el.classList.remove('input-erro');
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
    });
    document.getElementById(`erro-${chave}`)?.remove();
}

// Corrigir um campo tira a marca de erro dele (mexer nos convidados também limpa o aviso do total).
document.getElementById('churrasco-form')?.addEventListener('input', evento => {
    const campo = evento.target;
    if (GRUPO_CONVIDADOS.includes(campo.id)) {
        limparErroFormulario('convidados');
        return;
    }
    const aviso = campo.getAttribute && campo.getAttribute('aria-describedby');
    if (aviso && aviso.startsWith('erro-')) limparErroFormulario(aviso.slice(5));
});

async function criarChurrasco(e) {
    e.preventDefault();
    
    const homens = parseInt(document.getElementById('qtdHomens').value) || 0;
    const mulheres = parseInt(document.getElementById('qtdMulheres').value) || 0;
    const criancas = parseInt(document.getElementById('qtdCriancas').value) || 0;
    const anteriores = churrascosCarregados.find(c => c.id === churrascoEditandoId)?.convidados;
    const manter = (campo, maximo) => Math.min(anteriores?.[campo] || 0, maximo);
    const payload = {
        nomeEvento: document.getElementById('nomeEvento').value,
        dataEvento: document.getElementById('dataEvento').value || null,
        localEvento: document.getElementById('localEvento').value || null,
        horarioEvento: normalizarHora(document.getElementById('horarioEvento').value) || null,
        duracaoHoras: duracaoDoSlider(),
        convidados: {
            homens,
            mulheres,
            criancas,
            naoBebemHomens: manter('naoBebemHomens', homens),
            naoBebemMulheres: manter('naoBebemMulheres', mulheres),
            naoComemCarneHomens: manter('naoComemCarneHomens', homens),
            naoComemCarneMulheres: manter('naoComemCarneMulheres', mulheres),
            naoComemCarneCriancas: manter('naoComemCarneCriancas', criancas)
        },
        configuracao: {
            cortesBovinos: obterSelecionados('bovino'),
            cortesSuinos: obterSelecionados('suino'),
            cortesFrango: obterSelecionados('frango'),
            cortesCordeiro: obterSelecionados('cordeiro'),
            petiscos: obterSelecionados('petisco'),
            calcularCarvao: document.getElementById('calcCarvao').checked,
            bebidas: obterSelecionados('bebida'),
            itensExtras: obterSelecionados('outros'),
            molhos: obterSelecionados('molho'),
            temperos: obterSelecionados('tempero'),
            produtosGenericos: obterSelecionados('generico'),
            margemExtra: Math.min(100, Math.max(0, parseFloat(document.getElementById('margemExtra').value) || 0))
        }
    };

    const comboBaseId = comboSelecionadoId;

    const btn = document.getElementById('btn-submit-churras');

    const totalPessoas = homens + mulheres + criancas;
    if (!validarFormularioChurrasco(payload, totalPessoas)) return;

    if (salvandoChurrasco) return;
    salvandoChurrasco = true;
    btn.disabled = true;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Processando...';

    const isEditing = churrascoEditandoId !== null;
    const method = isEditing ? 'PUT' : 'POST';
    const url = isEditing ? `${API_URL}/churrasco/${churrascoEditandoId}` : `${API_URL}/churrasco`;

    try {
        const res = await fetch(url, {
            method: method,
            headers: { 
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify(payload)
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }

        if (res.ok) {
            const churras = await res.json();
            const totalAntesDeCriar = churrascosCarregados.length;
            if (!isEditing && comboBaseId) {
                comboBaseDoChurrasco[churras.id] = comboBaseId;
                registrarUsoCombo(comboBaseId);
            }
            cancelarEdicao();
            carregarHistorico();
            abrirDetalhes(churras);
            if (!isEditing) {
                considerarPopupAvaliacao(totalAntesDeCriar);
            }
        } else {
            const erroApi = await res.json().catch(() => null);
            console.error(erroApi);
            let mensagem = "Erro ao processar o churrasco. Verifique sua conexão ou tente novamente mais tarde.";
            if (erroApi) {
                if (erroApi.mensagem || erroApi.message) {
                    mensagem = erroApi.mensagem || erroApi.message;
                } else if (Array.isArray(erroApi) && erroApi.length > 0 && erroApi[0].description) {
                    mensagem = erroApi[0].description;
                } else if (typeof erroApi === 'string') {
                    mensagem = erroApi;
                }
            }
            showToast(mensagem, 'error');
        }
    } catch (err) {
        console.error(err);
        showToast("Erro de conexão ao salvar/atualizar churrasco.", "error");
    } finally {
        salvandoChurrasco = false;
        btn.disabled = false;
        const icon = churrascoEditandoId ? 'update' : 'check_circle';
        const text = churrascoEditandoId ? 'Atualizar Evento' : 'Calcular & Salvar';
        btn.innerHTML = `<span class="material-symbols-outlined">${icon}</span> ${text}`;
    }
}

function editarChurrasco(id) {
    const churras = churrascosCarregados.find(c => c.id === id);
    if (!churras) return;

    navigate('calculator-section');

    churrascoEditandoId = churras.id;
    document.getElementById('churrasco-form').classList.add('modo-edicao');
    atualizarTituloTela('calculator-section');
    document.getElementById('nomeEvento').value = churras.nomeEvento;
    document.getElementById('localEvento').value = churras.localEvento || '';
    const dataEl = document.getElementById('dataEvento');
    if (churras.dataEvento) {
        dataEl.type = 'date';
        dataEl.value = churras.dataEvento;
    } else {
        dataEl.type = 'text';
        dataEl.value = '';
    }
    
    const horaEl = document.getElementById('horarioEvento');
    horaEl.value = churras.horarioEvento || '';
    definirDuracaoEvento(churras.duracaoHoras);

    document.getElementById('qtdHomens').value = churras.convidados.homens || '';
    document.getElementById('qtdMulheres').value = churras.convidados.mulheres || '';
    document.getElementById('qtdCriancas').value = churras.convidados.criancas || '';

    document.querySelectorAll('#churrasco-form input[type="checkbox"]').forEach(cb => cb.checked = false);

    churras.configuracao.cortesBovinos.forEach(v => {
        const cb = document.querySelector(`input[name="chk_bovino"][value="${v}"]`);
        if (cb) cb.checked = true;
    });
    churras.configuracao.cortesSuinos.forEach(v => {
        const cb = document.querySelector(`input[name="chk_suino"][value="${v}"]`);
        if (cb) cb.checked = true;
    });
    churras.configuracao.cortesFrango.forEach(v => {
        const cb = document.querySelector(`input[name="chk_frango"][value="${v}"]`);
        if (cb) cb.checked = true;
    });
    (churras.configuracao.cortesCordeiro || []).forEach(v => {
        const cb = document.querySelector(`input[name="chk_cordeiro"][value="${v}"]`);
        if (cb) cb.checked = true;
    });
    churras.configuracao.petiscos.forEach(v => {
        const cb = document.querySelector(`input[name="chk_petisco"][value="${v}"]`);
        if (cb) cb.checked = true;
    });
    (churras.configuracao.bebidas || []).forEach(v => {
        const cb = document.querySelector(`input[name="chk_bebida"][value="${v}"]`);
        if (cb) cb.checked = true;
    });
    (churras.configuracao.itensExtras || []).forEach(v => {
        const cb = document.querySelector(`input[name="chk_outros"][value="${v}"]`);
        if (cb) cb.checked = true;
    });
    (churras.configuracao.molhos || []).forEach(v => {
        const cb = document.querySelector(`input[name="chk_molho"][value="${v}"]`);
        if (cb) cb.checked = true;
    });
    (churras.configuracao.temperos || []).forEach(v => {
        const cb = document.querySelector(`input[name="chk_tempero"][value="${v}"]`);
        if (cb) cb.checked = true;
    });

    definirSelecaoGenericos(churras.configuracao.produtosGenericos || []);

    ACCORDION_SECOES.forEach(nome => {
        atualizarContadorAccordion(nome);
        definirAberturaAccordion(nome, obterSelecionados(nome).length > 0);
    });

    document.getElementById('calcCarvao').checked = churras.configuracao.calcularCarvao;
    const margemInput = document.getElementById('margemExtra');
    margemInput.value = churras.configuracao.margemExtra || 0;
    atualizarMargemExtra(margemInput);
    definirAberturaAccordion('margem', (churras.configuracao.margemExtra || 0) > 0);

    const btn = document.getElementById('btn-submit-churras');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined">update</span> Atualizar Evento';
    document.getElementById('btn-cancelar-edicao').style.display = 'inline-flex';
    
    const mainContent = document.querySelector('.main-content');
    if (mainContent) {
        mainContent.scrollTop = 0;
        setTimeout(() => {
            mainContent.scrollTop = 0;
        }, 50);
    }
}

function cancelarEdicao() {
    churrascoEditandoId = null;
    document.getElementById('churrasco-form').classList.remove('modo-edicao');
    const horarioInput = document.getElementById('horarioEvento');
    if (horarioInput) {
        horarioInput.value = '';
    }
    document.getElementById('churrasco-form').reset();
    limparErrosFormulario();
    document.getElementById('dataEvento').type = 'text';
    atualizarMargemExtra(document.getElementById('margemExtra'));
    definirDuracaoEvento(4);
    definirSelecaoGenericos([]);
    resetarAccordion();
    resetarCombosFormulario();
    const btn = document.getElementById('btn-submit-churras');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined">check_circle</span> Calcular & Salvar';
    document.getElementById('btn-cancelar-edicao').style.display = 'none';
}


// Separa os dígitos digitados em hora e minutos: 3-9 no começo já é hora de 1 dígito (930 = 9:30),
// e 24-29 no começo também (2 seguido de 4-9 = hora 2).
function separarHoraMinutos(digitos) {
    const d = digitos.slice(0, 4);
    if (!d) return null;
    const umDigito = d[0] >= '3' || (d[0] === '2' && d.length > 1 && d[1] > '3');
    const tamanhoHora = umDigito ? 1 : Math.min(2, d.length);
    return { hora: d.slice(0, tamanhoHora), minutos: d.slice(tamanhoHora, tamanhoHora + 2), horaCompleta: umDigito || d.length >= 2 };
}

function normalizarHora(valor) {
    const partes = separarHoraMinutos(String(valor || '').replace(/\D/g, ''));
    if (!partes) return '';
    const h = parseInt(partes.hora, 10);
    const m = partes.minutos ? parseInt(partes.minutos.padEnd(2, '0'), 10) : 0;
    if (h > 23 || m > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function mascararHora(valor) {
    const partes = separarHoraMinutos(String(valor || '').replace(/\D/g, ''));
    if (!partes) return '';
    return partes.minutos ? `${partes.hora}:${partes.minutos}` : partes.hora;
}

document.addEventListener('input', (event) => {
    const el = event.target;
    if (el.matches('[data-so-numeros]')) {
        const limpo = el.value.replace(/\D/g, '');
        if (limpo !== el.value) el.value = limpo;
    } else if (el.matches('[data-mascara-hora]')) {
        el.value = mascararHora(el.value);
    }
});

document.addEventListener('focusout', (event) => {
    const el = event.target;
    if (!el.matches || !el.matches('[data-mascara-hora]') || !el.value) return;
    const hora = normalizarHora(el.value);
    if (hora === null) {
        el.value = '';
        showToast('Horário inválido. Use o formato 23:30.', 'error');
    } else {
        el.value = hora;
    }
});

// type="number" aceita "e", "+" e "-" (notação científica); nos campos de valor só faz sentido número positivo.
document.addEventListener('keydown', (event) => {
    if (event.target.matches && event.target.matches('input[type="number"]') && ['e', 'E', '+', '-'].includes(event.key)) {
        event.preventDefault();
    }
});

let produtosGenericosCache = null;
let produtosGenericosCarregadosEm = 0;
let selecaoGenericos = new Set();

async function carregarProdutosGenericos(forcar = false) {
    if (!currentToken) return;
    if (!forcar && produtosGenericosCache && Date.now() - produtosGenericosCarregadosEm < COMBOS_CACHE_MS) {
        renderizarProdutosGenericos();
        return;
    }
    try {
        const res = await fetch(`${API_URL}/produtos`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }
        if (!res.ok) return;
        produtosGenericosCache = await res.json();
        produtosGenericosCarregadosEm = Date.now();
    } catch (err) {
        return;
    }
    renderizarProdutosGenericos();
}

// A seção "Outros produtos" só aparece quando o admin tem pelo menos um produto ativo.
function renderizarProdutosGenericos() {
    const card = document.getElementById('accordion-generico');
    const grid = document.getElementById('grid-generico');
    if (!card || !grid) return;
    const produtos = produtosGenericosCache || [];
    card.style.display = produtos.length ? '' : 'none';
    grid.innerHTML = produtos.map(p => `
        <label class="md-checkbox">
            <input type="checkbox" name="chk_generico" value="${escapeHtml(p.id)}"${selecaoGenericos.has(p.id) ? ' checked' : ''}>
            <span class="checkmark"></span>
            ${escapeHtml(p.nome)}
        </label>`).join('');
    atualizarContadorAccordion('generico');
}

function sincronizarSelecaoGenericos() {
    selecaoGenericos = new Set(obterSelecionados('generico'));
}

function definirSelecaoGenericos(ids) {
    selecaoGenericos = new Set(ids);
    renderizarProdutosGenericos();
}

let combosCache = null;
let comboSelecionadoId = '';
let combosCarregadosEm = 0;
const COMBOS_CACHE_MS = 5 * 60 * 1000;

async function carregarCombos(forcar = false) {
    if (!currentToken) return;
    if (!forcar && combosCache && Date.now() - combosCarregadosEm < COMBOS_CACHE_MS) {
        renderizarChipsCombos();
        renderizarMeusCombos();
        atualizarBotaoSalvarCombo();
        return;
    }
    try {
        const res = await fetch(`${API_URL}/combos`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }
        if (!res.ok) return;
        combosCache = await res.json();
        combosCarregadosEm = Date.now();
    } catch (err) {
        return;
    }
    renderizarChipsCombos();
    renderizarMeusCombos();
    atualizarBotaoSalvarCombo();
}

function todosCombos() {
    return combosCache ? [...combosCache.gerais, ...combosCache.pessoais] : [];
}

let combosChipsExpandido = false;

// Favoritos primeiro; o resto, do usado mais recentemente pro menos (combo nunca usado conta pela data de criação).
function ordenarPessoais(lista) {
    // A API devolve datas UTC sem o "Z"; sem ele o navegador lê como horário local e a comparação com a data local do uso erra.
    const chave = c => {
        const texto = String(c.ultimoUsoEm || c.dataCriacao || '');
        return new Date(/(Z|[+-]\d\d:?\d\d)$/.test(texto) ? texto : texto + 'Z').getTime() || 0;
    };
    return [...lista].sort((a, b) => (Number(b.favorito) - Number(a.favorito)) || (chave(b) - chave(a)));
}

function renderizarChipsCombos() {
    const el = document.getElementById('combo-chips');
    if (!el) return;
    const visivel = c => !c.oculto || c.id === comboSelecionadoId;
    const gerais = combosCache ? combosCache.gerais.filter(visivel) : [];
    const pessoais = combosCache ? combosCache.pessoais.filter(visivel) : [];
    const chip = (id, nome, classes, icone) => `<button type="button" class="combo-chip${classes}${id === comboSelecionadoId ? ' ativo' : ''}" data-combo="${escapeHtml(id)}" aria-pressed="${id === comboSelecionadoId}">${icone ? `<span class="material-symbols-outlined">${icone}</span>` : ''}<span class="combo-chip-nome">${escapeHtml(nome)}</span></button>`;

    let html = chip('', 'Personalizado', ' combo-chip-zero', 'edit');
    const pessoaisOrdenados = ordenarPessoais(pessoais);
    html += pessoaisOrdenados.filter(c => c.favorito).map(c => chip(c.id, c.nome, ' combo-chip-favorito', 'star')).join('');
    html += gerais.map(c => chip(c.id, c.nome, '', '')).join('');
    html += pessoaisOrdenados.filter(c => !c.favorito).map(c => chip(c.id, c.nome, ' combo-chip-pessoal', 'bookmarks')).join('');
    el.innerHTML = html;
    ajustarRecolhimentoChips();
}

// Mostra no máximo 2 linhas de chips; o que passar disso fica atrás de "Ver mais". Só aparece quando há chips escondidos,
// e o chip escolhido nunca fica escondido.
function ajustarRecolhimentoChips() {
    const el = document.getElementById('combo-chips');
    const mais = document.getElementById('combo-chips-mais');
    if (!el || !mais) return;

    el.classList.remove('recolhido');
    el.style.maxHeight = '';
    const linhas = [...new Set([...el.children].map(c => c.offsetTop))].sort((a, b) => a - b);
    if (linhas.length <= 2) {
        mais.hidden = true;
        return;
    }

    const inicioTerceiraLinha = linhas[2];
    const ativo = el.querySelector('.ativo');
    if (ativo && ativo.offsetTop >= inicioTerceiraLinha) combosChipsExpandido = true;
    if (!combosChipsExpandido) {
        el.classList.add('recolhido');
        el.style.maxHeight = `${inicioTerceiraLinha - 6}px`;
    }
    const escondidos = [...el.children].filter(c => c.offsetTop >= inicioTerceiraLinha).length;
    mais.hidden = false;
    mais.textContent = combosChipsExpandido ? 'Ver menos' : `Ver mais (${escondidos})`;
}

let temporizadorRecolhimentoChips = null;
window.addEventListener('resize', () => {
    clearTimeout(temporizadorRecolhimentoChips);
    temporizadorRecolhimentoChips = setTimeout(ajustarRecolhimentoChips, 150);
});

function selecionarCombo(id) {
    if (id === comboSelecionadoId) return;
    if (id === '') {
        document.querySelectorAll('#churrasco-form input[type="checkbox"][name^="chk_"]').forEach(cb => { cb.checked = false; });
    } else {
        const combo = todosCombos().find(c => c.id === id);
        if (!combo) return;
        CATALOGO_COMBO.forEach(g => {
            const marcados = new Set(combo[g.campo] || []);
            document.querySelectorAll(`input[name="chk_${g.prefixo}"]`).forEach(cb => { cb.checked = marcados.has(parseInt(cb.value, 10)); });
        });
        definirSelecaoGenericos(combo.produtosGenericos || []);
    }
    ACCORDION_SECOES.forEach(nome => {
        atualizarContadorAccordion(nome);
        definirAberturaAccordion(nome, obterSelecionados(nome).length > 0);
    });
    comboSelecionadoId = id;
    sincronizarSelecaoGenericos();
    renderizarChipsCombos();
}

function resetarCombosFormulario() {
    comboSelecionadoId = '';
    renderizarChipsCombos();
}

function nomeSugeridoCombo() {
    const usados = new Set((combosCache ? combosCache.pessoais : []).map(c => c.nome.trim().toLowerCase()));
    let n = (combosCache ? combosCache.pessoais.length : 0) + 1;
    while (usados.has(`meu combo ${n}`)) n++;
    return `Meu combo ${n}`;
}

const comboBaseDoChurrasco = {};
const SUFIXO_COMBO_MODIFICADO = ' modificado';
const LIMITE_NOME_COMBO = 40;

function mesmosItens(x, y) {
    const a = new Set(x || []);
    const b = new Set(y || []);
    return a.size === b.size && [...a].every(v => b.has(v));
}

function combosIguais(combo, itens) {
    return CATALOGO_COMBO.every(g => mesmosItens(combo[g.campo], itens[g.campo])) && mesmosItens(combo.produtosGenericos, itens.produtosGenericos);
}

// Descarta ids de produtos que o admin já desativou ou excluiu (quando a lista dos ativos já foi carregada).
function produtosGenericosVigentes(ids) {
    const lista = ids || [];
    if (!produtosGenericosCache) return lista;
    const ativos = new Set(produtosGenericosCache.map(p => p.id));
    return lista.filter(id => ativos.has(id));
}

function itensDoChurrasco(churras) {
    const itens = {};
    CATALOGO_COMBO.forEach(g => { itens[g.campo] = (churras.configuracao && churras.configuracao[g.campo]) || []; });
    itens.produtosGenericos = produtosGenericosVigentes(churras.configuracao && churras.configuracao.produtosGenericos);
    return itens;
}

function comboPessoalIgual(churras) {
    if (!combosCache || !churras || !churras.configuracao) return null;
    const itens = itensDoChurrasco(churras);
    return combosCache.pessoais.find(c => combosIguais(c, itens)) || null;
}

// Três estados do botão: já salvo (verde), mexeu num combo seu (Atualizar) ou salvar um novo.
function atualizarBotaoSalvarCombo() {
    const btn = document.getElementById('btn-detalhes-salvar-combo');
    if (!btn) return;
    const churras = churrascoExibindoModal;
    const salvo = comboPessoalIgual(churras);
    const baseId = churras ? comboBaseDoChurrasco[churras.id] : null;
    const base = !salvo && baseId && combosCache ? combosCache.pessoais.find(c => c.id === baseId) : null;

    btn.classList.toggle('btn-combo-salvo', !!salvo);
    btn.classList.toggle('btn-combo-atualizar', !!base);
    let icone = 'bookmark_add';
    let texto = 'Salvar como combo';
    let dica = '';
    if (salvo) {
        icone = 'check_circle';
        texto = 'Combo salvo';
        dica = `Salvo como "${salvo.nome}"`;
    } else if (base) {
        icone = 'update';
        texto = 'Atualizar combo';
        dica = `Atualizar "${base.nome}"`;
    }
    btn.innerHTML = `<span class="material-symbols-outlined" style="font-size: 20px;">${icone}</span> ${texto}`;
    btn.title = dica;
}

function nomeUnicoCombo(base) {
    const usados = new Set(todosCombos().map(c => c.nome.trim().toLowerCase()));
    let nome = base.slice(0, LIMITE_NOME_COMBO).trim();
    let n = 2;
    while (usados.has(nome.toLowerCase())) {
        const sufixo = ` ${n++}`;
        nome = base.slice(0, LIMITE_NOME_COMBO - sufixo.length).trim() + sufixo;
    }
    return nome;
}

function nomeSugeridoModificado(nomeBase) {
    const raiz = nomeBase.replace(/\s+modificado(\s+\d+)?$/i, '').trim();
    return nomeUnicoCombo(raiz.slice(0, LIMITE_NOME_COMBO - SUFIXO_COMBO_MODIFICADO.length).trim() + SUFIXO_COMBO_MODIFICADO);
}

let salvarComboCtx = null;
let salvandoComboDetalhes = false;

async function abrirSalvarComoCombo() {
    const churras = churrascoExibindoModal;
    if (!churras || !churras.configuracao) return;
    if (!combosCache) await carregarCombos(true);
    if (!combosCache) {
        showToast('Não foi possível carregar seus combos. Tente de novo.', 'error');
        return;
    }

    const itens = {};
    let total = 0;
    CATALOGO_COMBO.forEach(g => {
        itens[g.campo] = churras.configuracao[g.campo] || [];
        total += itens[g.campo].length;
    });
    itens.produtosGenericos = produtosGenericosVigentes(churras.configuracao.produtosGenericos);
    total += itens.produtosGenericos.length;
    if (total === 0) {
        showToast('Esse churrasco não tem itens para salvar como combo.', 'error');
        return;
    }

    const jaSalvo = comboPessoalIgual(churras);
    if (jaSalvo) {
        showToast(`Já salvo como o combo "${jaSalvo.nome}".`, 'success');
        return;
    }

    const baseId = comboBaseDoChurrasco[churras.id];
    const base = baseId ? todosCombos().find(c => c.id === baseId) : null;
    if (base && combosIguais(base, itens)) {
        showToast(`Essa seleção já é o combo "${base.nome}".`, 'success');
        return;
    }

    const limite = combosCache.limitePessoais;
    const atingiu = combosCache.pessoais.length >= limite;
    const basePessoal = base && combosCache.pessoais.some(c => c.id === base.id) ? base : null;
    salvarComboCtx = { itens, basePessoal, atingiu, churrascoId: churras.id };

    document.getElementById('combo-salvar-nome').value = base ? nomeSugeridoModificado(base.nome) : nomeSugeridoCombo();
    document.getElementById('combo-salvar-erro').textContent = '';
    const btnNovo = document.getElementById('btn-combo-salvar-novo');
    const btnAtualizar = document.getElementById('btn-combo-atualizar');
    btnNovo.disabled = atingiu;
    btnAtualizar.style.display = basePessoal ? '' : 'none';
    // Mexendo num combo seu, "Atualizar" é a ação principal (em cima); "Salvar como novo" vira a alternativa.
    btnAtualizar.className = 'btn primary-btn';
    btnAtualizar.style.order = '1';
    btnNovo.className = basePessoal ? 'btn secondary-btn' : 'btn primary-btn';
    btnNovo.style.order = '2';
    if (basePessoal) btnAtualizar.textContent = 'Atualizar este combo';
    document.querySelector('label[for="combo-salvar-nome"]').textContent = basePessoal ? 'Nome, se salvar como novo' : 'Nome do combo';

    const partes = [];
    if (base) partes.push(`Baseado em "${base.nome}".`);
    if (basePessoal) partes.push('Atualizar troca os itens desse combo e mantém o nome dele.');
    if (atingiu) partes.push(`Você já tem ${limite} combos salvos${basePessoal ? '.' : '. Exclua um em Perfil › Meus combos para salvar outro.'}`);
    document.getElementById('combo-salvar-ajuda').textContent = partes.join(' ');
    document.getElementById('combo-salvar-modal').classList.add('active');
}

function fecharSalvarCombo() {
    document.getElementById('combo-salvar-modal').classList.remove('active');
    salvarComboCtx = null;
}

async function confirmarSalvarCombo(modo) {
    if (salvandoComboDetalhes || !salvarComboCtx) return;
    const ctx = salvarComboCtx;
    const erroEl = document.getElementById('combo-salvar-erro');
    erroEl.textContent = '';

    let nome;
    let url = `${API_URL}/combos`;
    let metodo = 'POST';
    if (modo === 'atualizar') {
        nome = ctx.basePessoal.nome;
        url = `${API_URL}/combos/${encodeURIComponent(ctx.basePessoal.id)}`;
        metodo = 'PUT';
    } else {
        nome = document.getElementById('combo-salvar-nome').value.trim();
        if (!nome) {
            erroEl.textContent = 'Informe um nome para o combo.';
            return;
        }
    }

    const botoes = document.querySelectorAll('#combo-salvar-modal .combo-salvar-rodape .btn');
    salvandoComboDetalhes = true;
    botoes.forEach(b => { b.disabled = true; });
    try {
        const res = await fetch(url, {
            method: metodo,
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ nome, ...ctx.itens })
        });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }
        if (!res.ok) {
            const erro = await res.json().catch(() => null);
            erroEl.textContent = (erro && erro.mensagem) || 'Não foi possível salvar o combo.';
            return;
        }
        const combo = await res.json();
        comboBaseDoChurrasco[ctx.churrascoId] = combo.id;
        fecharSalvarCombo();
        showToast(modo === 'atualizar' ? `Combo "${nome}" atualizado.` : `Combo "${nome}" salvo.`, 'success');
        carregarCombos(true);
    } catch (err) {
        erroEl.textContent = 'Erro de conexão. Tente novamente.';
    } finally {
        salvandoComboDetalhes = false;
        botoes.forEach(b => { b.disabled = false; });
        document.getElementById('btn-combo-salvar-novo').disabled = ctx.atingiu;
    }
}

// A API devolve datas UTC com "Z"; sem ele (cache antigo) o navegador leria como horário local.
function lerDataUtc(texto) {
    const s = String(texto || '');
    return new Date(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z');
}

function textoPlural(n, singular, plural) {
    return `${n} ${n === 1 ? singular : plural}`;
}

function textoUltimoUso(combo) {
    if (!combo.ultimoUsoEm) return 'Nunca usado';
    const dias = Math.floor((Date.now() - lerDataUtc(combo.ultimoUsoEm).getTime()) / 86400000);
    if (dias <= 0) return 'Usado hoje';
    if (dias === 1) return 'Usado ontem';
    if (dias < 30) return `Usado há ${dias} dias`;
    const meses = Math.floor(dias / 30);
    return meses === 1 ? 'Usado há 1 mês' : `Usado há ${meses} meses`;
}

function etiquetasCombo(c) {
    const carnes = c.cortesBovinos.length + c.cortesSuinos.length + c.cortesFrango.length + c.cortesCordeiro.length;
    return [
        [carnes, 'carne', 'carnes'],
        [c.petiscos.length, 'acompanhamento', 'acompanhamentos'],
        [c.molhos.length + c.temperos.length, 'molho ou tempero', 'molhos e temperos'],
        [c.bebidas.length, 'bebida', 'bebidas'],
        [c.itensExtras.length, 'extra', 'extras']
    ].filter(p => p[0] > 0).map(p => textoPlural(p[0], p[1], p[2]));
}

function botaoIcone(acao, id, icone, titulo, extraClasse = '', pressionado = null) {
    const aria = pressionado === null ? '' : ` aria-pressed="${pressionado}"`;
    return `<button type="button" class="icon-btn${extraClasse}" data-combo-acao="${acao}" data-combo-id="${id}" title="${titulo}" aria-label="${titulo}"${aria}><span class="material-symbols-outlined">${icone}</span></button>`;
}

function cartaoCombo(c, pessoal) {
    const id = escapeHtml(c.id);
    const nome = escapeHtml(c.nome);
    const sub = pessoal ? textoUltimoUso(c) : textoPlural(c.totalItens, 'item', 'itens');
    const estrela = pessoal
        ? botaoIcone('favoritar', id, 'star', c.favorito ? 'Remover dos favoritos' : 'Favoritar', c.favorito ? ' favorito-ativo' : '', !!c.favorito)
        : '';
    const tags = etiquetasCombo(c).map(t => `<span class="combo-tag">${t}</span>`).join('');
    const ocultar = c.oculto
        ? botaoIcone('mostrar', id, 'visibility', 'Mostrar de novo nos chips')
        : botaoIcone('ocultar', id, 'visibility_off', 'Ocultar dos chips');
    const acoes = pessoal
        ? `${botaoIcone('editar', id, 'edit', 'Editar combo')}${ocultar}${botaoIcone('excluir', id, 'delete', 'Excluir combo')}`
        : `<button type="button" class="combo-acao-texto" data-combo-acao="copiar" data-combo-id="${id}" title="Criar uma cópia sua pra ajustar"><span class="material-symbols-outlined">content_copy</span>Copiar</button>${ocultar}`;
    return `
        <div class="combo-card">
            <div class="combo-card-topo">
                <div class="combo-card-info">
                    <strong>${nome}</strong>
                    <span class="combo-card-sub">${sub}</span>
                </div>
                ${estrela}
            </div>
            <div class="combo-tags">${tags}</div>
            <div class="combo-card-acoes">
                <button type="button" class="combo-usar-btn" data-combo-acao="usar" data-combo-id="${id}">Usar</button>
                ${acoes}
            </div>
        </div>`;
}

let combosOcultosAberto = false;

function renderizarMeusCombos() {
    const listaPessoais = document.getElementById('meus-combos-lista');
    if (!listaPessoais) return;
    const listaApp = document.getElementById('combos-app-lista');
    const blocoOcultos = document.getElementById('combos-ocultos-bloco');
    const listaOcultos = document.getElementById('combos-ocultos-lista');
    const toggleOcultos = document.getElementById('combos-ocultos-toggle');
    const resumo = document.getElementById('meus-combos-resumo');

    const pessoais = combosCache ? ordenarPessoais(combosCache.pessoais) : [];
    const gerais = combosCache ? combosCache.gerais : [];
    const limite = combosCache ? combosCache.limitePessoais : 15;
    const pessoaisVisiveis = pessoais.filter(c => !c.oculto);
    const geraisVisiveis = gerais.filter(c => !c.oculto);
    const ocultos = [...pessoais.filter(c => c.oculto).map(c => [c, true]), ...gerais.filter(c => c.oculto).map(c => [c, false])];

    document.getElementById('combos-app-resumo').textContent = textoPlural(gerais.length, 'combo', 'combos');
    const favoritos = pessoais.filter(c => c.favorito).length;
    resumo.textContent = `${pessoais.length} de ${limite} combos${favoritos ? ` · ${textoPlural(favoritos, 'favorito', 'favoritos')}` : ''}${ocultos.length ? ` · ${textoPlural(ocultos.length, 'oculto', 'ocultos')}` : ''}`;

    if (pessoais.length === 0) {
        listaPessoais.innerHTML = `
            <div class="combo-vazio-card">
                <span class="material-symbols-outlined">bookmarks</span>
                <div>Você ainda não tem combos seus.<br>Monte um churrasco e salve a seleção na tela do resultado, ou copie um combo do app abaixo e ajuste do seu jeito.</div>
                <button type="button" class="combo-usar-btn" data-combo-acao="novo-churrasco">Montar meu primeiro churrasco</button>
            </div>`;
    } else if (pessoaisVisiveis.length === 0) {
        listaPessoais.innerHTML = '<div class="combos-lista-aviso">Todos os seus combos estão ocultos.</div>';
    } else {
        listaPessoais.innerHTML = pessoaisVisiveis.map(c => cartaoCombo(c, true)).join('');
    }

    listaApp.innerHTML = geraisVisiveis.length
        ? geraisVisiveis.map(c => cartaoCombo(c, false)).join('')
        : '<div class="combos-lista-aviso">Nenhum combo do app visível.</div>';

    blocoOcultos.hidden = ocultos.length === 0;
    if (ocultos.length > 0) {
        listaOcultos.innerHTML = ocultos.map(([c, pessoal]) => cartaoCombo(c, pessoal)).join('');
        listaOcultos.hidden = !combosOcultosAberto;
        toggleOcultos.setAttribute('aria-expanded', String(combosOcultosAberto));
        toggleOcultos.innerHTML = `<span>Ocultos (${ocultos.length})</span><span class="material-symbols-outlined">expand_more</span>`;
    }
}

function usarCombo(id) {
    const combo = todosCombos().find(c => c.id === id);
    if (!combo) return;
    if (churrascoEditandoId !== null) cancelarEdicao();
    navigate('calculator-section');
    comboSelecionadoId = '';
    selecionarCombo(id);
}

async function copiarComboDoApp(id) {
    const base = combosCache && combosCache.gerais.find(c => c.id === id);
    if (!base) return;
    const limite = combosCache.limitePessoais;
    if (combosCache.pessoais.length >= limite) {
        showToast(`Você já tem ${limite} combos. Exclua um pra copiar outro.`, 'error');
        return;
    }
    const corpo = { nome: nomeUnicoCombo(`${base.nome} (personalizado)`) };
    CATALOGO_COMBO.forEach(g => { corpo[g.campo] = base[g.campo] || []; });
    corpo.produtosGenericos = base.produtosGenericos || [];
    try {
        const res = await fetch(`${API_URL}/combos`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify(corpo)
        });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }
        if (!res.ok) {
            const erro = await res.json().catch(() => null);
            showToast((erro && erro.mensagem) || 'Não foi possível copiar o combo.', 'error');
            return;
        }
        const novo = await res.json();
        await carregarCombos(true);
        showToast('Copiado para os seus combos. Ajuste do seu jeito.', 'success');
        abrirEditorCombo(novo.id);
    } catch (err) {
        showToast('Erro de conexão. Tente novamente.', 'error');
    }
}

async function definirOcultoCombo(id, oculto) {
    const combo = todosCombos().find(c => c.id === id);
    if (!combo) return;
    const aplicar = valor => {
        combo.oculto = valor;
        renderizarMeusCombos();
        renderizarChipsCombos();
    };
    aplicar(oculto);
    try {
        const res = await fetch(`${API_URL}/combos/${encodeURIComponent(id)}/oculto`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ oculto })
        });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }
        if (!res.ok) throw new Error('falhou');
        showToast(oculto ? `Combo "${combo.nome}" oculto. Você o encontra em "Ocultos".` : `Combo "${combo.nome}" voltou pros chips.`, 'success');
    } catch (err) {
        aplicar(!oculto);
        showToast('Não foi possível atualizar o combo. Tente de novo.', 'error');
    }
}

let comboEditandoId = null;
let salvandoCombo = false;

function abrirEditorCombo(id) {
    const combo = combosCache && combosCache.pessoais.find(c => c.id === id);
    if (!combo) return;
    comboEditandoId = id;
    document.getElementById('combo-editor-nome').value = combo.nome;
    document.getElementById('combo-editor-itens').innerHTML = htmlSeletorCombo(combo, produtosGenericosCache || []);
    document.getElementById('combo-editor-erro').textContent = '';
    document.getElementById('combo-editor-modal').classList.add('active');
}

function fecharEditorCombo() {
    document.getElementById('combo-editor-modal').classList.remove('active');
    comboEditandoId = null;
}

async function confirmarEditorCombo() {
    if (salvandoCombo || !comboEditandoId) return;
    const erroEl = document.getElementById('combo-editor-erro');
    erroEl.textContent = '';
    const nome = document.getElementById('combo-editor-nome').value.trim();
    if (!nome) {
        erroEl.textContent = 'Informe um nome para o combo.';
        return;
    }
    const itens = lerSeletorCombo(document.getElementById('combo-editor-itens'));
    if (Object.values(itens).every(lista => lista.length === 0)) {
        erroEl.textContent = 'Selecione pelo menos um item.';
        return;
    }

    const btn = document.getElementById('btn-confirmar-editor-combo');
    const textoOriginal = btn.innerHTML;
    salvandoCombo = true;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Salvando...';
    try {
        const res = await fetch(`${API_URL}/combos/${encodeURIComponent(comboEditandoId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ nome, ...itens })
        });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }
        if (!res.ok) {
            const erro = await res.json().catch(() => null);
            erroEl.textContent = (erro && erro.mensagem) || 'Não foi possível salvar o combo.';
            return;
        }
        fecharEditorCombo();
        showToast('Combo atualizado.', 'success');
        carregarCombos(true);
    } catch (err) {
        erroEl.textContent = 'Erro de conexão. Tente novamente.';
    } finally {
        salvandoCombo = false;
        btn.innerHTML = textoOriginal;
    }
}

let comboExcluindoId = null;

function abrirExcluirCombo(id) {
    const combo = combosCache && combosCache.pessoais.find(c => c.id === id);
    if (!combo) return;
    comboExcluindoId = id;
    document.getElementById('combo-excluir-texto').textContent = `Excluir o combo "${combo.nome}"? Seus churrascos já salvos não mudam.`;
    document.getElementById('combo-excluir-modal').classList.add('active');
}

function fecharExcluirCombo() {
    document.getElementById('combo-excluir-modal').classList.remove('active');
    comboExcluindoId = null;
}

async function confirmarExcluirCombo() {
    if (!comboExcluindoId) return;
    const id = comboExcluindoId;
    const btn = document.getElementById('btn-confirmar-excluir-combo');
    btn.disabled = true;
    try {
        const res = await fetch(`${API_URL}/combos/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${currentToken}` }
        });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }
        fecharExcluirCombo();
        if (!res.ok && res.status !== 404) {
            showToast('Não foi possível excluir o combo.', 'error');
            return;
        }
        if (comboSelecionadoId === id) comboSelecionadoId = '';
        showToast('Combo excluído.', 'success');
        carregarCombos(true);
    } catch (err) {
        showToast('Erro de conexão. Tente novamente.', 'error');
    } finally {
        btn.disabled = false;
    }
}

document.addEventListener('click', (event) => {
    if (event.target.closest('#combos-ocultos-toggle')) {
        combosOcultosAberto = !combosOcultosAberto;
        renderizarMeusCombos();
        return;
    }
    if (event.target.closest('#combo-chips-mais')) {
        combosChipsExpandido = !combosChipsExpandido;
        ajustarRecolhimentoChips();
        return;
    }
    const chip = event.target.closest('#combo-chips .combo-chip');
    if (chip) {
        selecionarCombo(chip.dataset.combo || '');
        return;
    }
    const acao = event.target.closest('[data-combo-acao]');
    if (!acao) return;
    if (acao.dataset.comboAcao === 'editar') abrirEditorCombo(acao.dataset.comboId);
    else if (acao.dataset.comboAcao === 'excluir') abrirExcluirCombo(acao.dataset.comboId);
    else if (acao.dataset.comboAcao === 'favoritar') alternarFavorito(acao.dataset.comboId);
    else if (acao.dataset.comboAcao === 'usar') usarCombo(acao.dataset.comboId);
    else if (acao.dataset.comboAcao === 'copiar') copiarComboDoApp(acao.dataset.comboId);
    else if (acao.dataset.comboAcao === 'ocultar') definirOcultoCombo(acao.dataset.comboId, true);
    else if (acao.dataset.comboAcao === 'mostrar') definirOcultoCombo(acao.dataset.comboId, false);
    else if (acao.dataset.comboAcao === 'novo-churrasco') {
        if (churrascoEditandoId !== null) cancelarEdicao();
        navigate('calculator-section');
    }
});

async function alternarFavorito(id) {
    const combo = combosCache && combosCache.pessoais.find(c => c.id === id);
    if (!combo) return;
    const novo = !combo.favorito;
    const aplicar = valor => {
        combo.favorito = valor;
        renderizarMeusCombos();
        renderizarChipsCombos();
    };
    aplicar(novo);
    try {
        const res = await fetch(`${API_URL}/combos/${encodeURIComponent(id)}/favorito`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ favorito: novo })
        });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }
        if (!res.ok) throw new Error('falhou');
        showToast(novo ? `Combo "${combo.nome}" favoritado.` : `Combo "${combo.nome}" desfavoritado.`, 'success');
    } catch (err) {
        aplicar(!novo);
        showToast('Não foi possível atualizar o favorito. Tente de novo.', 'error');
    }
}

function registrarUsoCombo(id) {
    const combo = combosCache && combosCache.pessoais.find(c => c.id === id);
    if (!combo) return;
    combo.ultimoUsoEm = new Date().toISOString();
    fetch(`${API_URL}/combos/${encodeURIComponent(id)}/uso`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${currentToken}` }
    }).catch(() => {});
}

let churrascoParaDeletarId = null;

function abrirConfirmacao(id, nomeEvento) {
    churrascoParaDeletarId = id;
    document.getElementById('confirm-event-name').innerText = nomeEvento;
    document.getElementById('confirm-modal').classList.add('active');
}

function fecharConfirmacao() {
    churrascoParaDeletarId = null;
    document.getElementById('confirm-modal').classList.remove('active');
}

function confirmarDeletar() {
    if (!churrascoParaDeletarId) return;
    const id = churrascoParaDeletarId;
    const nomeEvento = document.getElementById('confirm-event-name').innerText;

    fecharConfirmacao();

    const card = document.querySelector(`.history-item[data-churrasco-id="${id}"]`);
    if (card) card.style.display = 'none';

    showUndoToast(
        nomeEvento, 'excluído.',
        () => {
            if (card) card.style.display = '';
        },
        async () => {
            try {
                const res = await fetch(`${API_URL}/churrasco/${id}`, {
                    method: 'DELETE',
                    headers: {
                        'Authorization': `Bearer ${currentToken}`
                    }
                });

                if (res.status === 401) {
                    logout('Sua sessão expirou. Faça login novamente.');
                    return;
                }

                if (res.ok) {
                    carregarHistorico();
                } else {
                    if (card) card.style.display = '';
                    const erroApi = await res.json().catch(() => null);
                    showToast(erroApi?.mensagem || 'Não foi possível excluir o churrasco. Tente novamente.', 'error');
                }
            } catch (err) {
                if (card) card.style.display = '';
                showToast('Sem conexão com o servidor. Verifique sua internet e tente novamente.', 'error');
            }
        }
    );
}

function abrirDetalhes(churras) {
    telaVoltarDetalhes = telaAtiva();
    churrascoExibindoModal = churras;
    
    document.getElementById('detalhes-titulo').innerText = churras.nomeEvento;

    const dataEventoObj = formatarDataEvento(churras.dataEvento);
    let html = `
        <div class="material-card section-card detalhes-info-card">
            <div class="detalhes-info-linha">
                <span class="material-symbols-outlined">event</span>
                ${dataEventoObj ? dataEventoObj.toLocaleDateString('pt-BR') : 'Data não informada'}
                -  ${churras.horarioEvento ? escapeHtml(churras.horarioEvento) + 'h' : 'Horário não informado'}
            </div>
            <div class="detalhes-info-linha">
                <span class="material-symbols-outlined">hourglass_top</span>
                ${churras.duracaoHoras ? `${Number(churras.duracaoHoras)}h de duração` : 'Duração padrão (4h)'}
            </div>
            <div class="detalhes-info-linha">
                <span class="material-symbols-outlined">location_on</span>
                ${churras.localEvento ? escapeHtml(churras.localEvento) : 'Local não informado'}
            </div>
            <div class="detalhes-info-linha">
                <span class="material-symbols-outlined">group</span>
                ${[
                    churras.convidados.homens > 0 ? `${churras.convidados.homens} Homens` : null,
                    churras.convidados.mulheres > 0 ? `${churras.convidados.mulheres} Mulheres` : null,
                    churras.convidados.criancas > 0 ? `${churras.convidados.criancas} Crianças` : null
                ].filter(Boolean).join(', ')}${textoRestricoes(churras.convidados)}
            </div>
        </div>

        <div id="detalhes-resumo-carnes"></div>

        <div class="material-card section-card">
            <h3 class="card-title">
                <span class="material-symbols-outlined">shopping_bag</span>
                Lista de Compras
            </h3>
            <div id="modal-itens-lista"></div>
            <div class="detalhes-totais">
                <div class="total-row">
                    <span>Total Estimado</span>
                    <span id="modal-total-estimado">R$\u00A00,00</span>
                </div>
                <div class="per-person-row">
                    <div class="per-person-left">
                        <span>Por Pessoa</span>
                    </div>
                    <button type="button" id="modal-per-person-value" class="clickable" onclick="abrirDivisao(churrascoExibindoModal)">Ver divisão <span class="material-symbols-outlined per-person-chevron">chevron_right</span></button>
                </div>
            </div>
        </div>
    `;

    document.getElementById('detalhes-body').innerHTML = html;
    navigate('detalhes-section');

    renderizarResumoCarnes('detalhes-resumo-carnes', churras);
    renderizarListaComprasDetalhes();
    atualizarBotaoSalvarCombo();
    if (!combosCache) carregarCombos();
}

// Mesmos pesos médios de Resultado.PesoUnidadeKg (C#) -- itens vendidos em "unidade".
const PESO_UNIDADE_KG = { 'Frango Inteiro': 1.8, 'Leitão': 7.0 };
// Ordem de exibição; os números são o ordinal de CategoriaItem (C#): bovina, suína, frango, cordeiro.
const CATEGORIAS_CARNE = [0, 2, 1, 8];

function formatarKg(kg) {
    return kg.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

function calcularResumoCarnes(listaDeCompras) {
    return CATEGORIAS_CARNE.map(categoria => {
        const itens = listaDeCompras.filter(i => i.categoria === categoria);
        if (itens.length === 0) return null;
        const kg = itens.reduce((soma, i) =>
            soma + (i.unidadeMedida === 'kg' ? i.quantidade : (PESO_UNIDADE_KG[i.nome] || 0) * i.quantidade), 0);
        return { categoria, label: CHECKLIST_CATEGORIAS[categoria].label, kg, cortes: itens.length };
    }).filter(Boolean);
}

function renderizarResumoCarnes(containerId, churras) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const resumo = churras ? calcularResumoCarnes(churras.listaDeCompras || []) : [];
    if (resumo.length === 0) {
        container.innerHTML = '';
        return;
    }

    const totalKg = resumo.reduce((soma, r) => soma + r.kg, 0);
    container.innerHTML = `
        <div class="material-card section-card resumo-carnes">
            <h3 class="card-title">
                <span class="material-symbols-outlined">kebab_dining</span>
                Resumo de Carnes
            </h3>
            ${resumo.map(r => `
                <div class="item-row">
                    <span class="item-row-nome">${r.label}</span>
                    <b>${formatarKg(r.kg)} kg</b>
                    <button type="button" class="icon-btn item-preco-editar-btn item-editar-btn" title="Ajustar quantidade de ${escapeAttr(r.label)}"
                        onclick="abrirAjustarPeso(${r.categoria})">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                </div>
            `).join('')}
            <div class="item-row resumo-carnes-total">
                <span class="item-row-nome">Total de carne</span>
                <b>${formatarKg(totalKg)} kg</b>
            </div>
        </div>
    `;
}

let ajustandoPeso = null;
let salvandoPeso = false;

function abrirAjustarPeso(categoria) {
    const churras = telaAtiva() === 'checklist-section' ? churrascoChecklistAtual : churrascoExibindoModal;
    const resumo = churras ? calcularResumoCarnes(churras.listaDeCompras || []).find(r => r.categoria === categoria) : null;
    if (!resumo) return;

    ajustandoPeso = { churrascoId: churras.id, categoria };
    document.getElementById('ajustar-peso-nome').innerText = resumo.label;
    document.getElementById('ajustar-peso-cortes').innerText = resumo.cortes;
    document.getElementById('ajustar-peso-valor').value = Number(resumo.kg.toFixed(2));
    document.getElementById('ajustar-peso-error-msg').textContent = '';
    document.getElementById('ajustar-peso-modal').classList.add('active');
}

function fecharAjustarPeso() {
    ajustandoPeso = null;
    document.getElementById('ajustar-peso-modal').classList.remove('active');
}

function aplicarChurrascoAtualizado(atualizado) {
    if (churrascoExibindoModal?.id === atualizado.id) {
        churrascoExibindoModal.listaDeCompras = atualizado.listaDeCompras;
        renderizarResumoCarnes('detalhes-resumo-carnes', churrascoExibindoModal);
        renderizarListaComprasDetalhes();
    }
    if (churrascoChecklistAtual?.id === atualizado.id) {
        churrascoChecklistAtual.listaDeCompras = atualizado.listaDeCompras;
        renderizarChecklist();
    }
    carregarHistorico();
}

async function confirmarAjustarPeso() {
    if (!ajustandoPeso || salvandoPeso) return;
    const { churrascoId, categoria } = ajustandoPeso;

    const errorMsg = document.getElementById('ajustar-peso-error-msg');
    errorMsg.textContent = '';

    const pesoKg = parseFloat(document.getElementById('ajustar-peso-valor').value);
    if (isNaN(pesoKg) || pesoKg < 0.1 || pesoKg > 1000) {
        errorMsg.textContent = 'Digite uma quantidade entre 0,1 kg e 1.000 kg.';
        return;
    }

    salvandoPeso = true;
    const btn = document.getElementById('btn-confirmar-ajustar-peso');
    const textoOriginal = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/churrasco/${churrascoId}/carne/${categoria}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ pesoKg })
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }

        if (!res.ok) {
            const erroApi = await res.json().catch(() => null);
            errorMsg.textContent = erroApi?.mensagem || 'Não consegui salvar. Tente de novo.';
            return;
        }

        aplicarChurrascoAtualizado(await res.json());
        fecharAjustarPeso();
        showToast('Quantidade ajustada com sucesso.', 'success');
    } catch (err) {
        errorMsg.textContent = 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
    } finally {
        salvandoPeso = false;
        btn.innerHTML = textoOriginal;
        btn.disabled = false;
    }
}

function renderizarListaComprasDetalhes() {
    const churras = churrascoExibindoModal;
    if (!churras) return;

    const container = document.getElementById('modal-itens-lista');
    if (container) {
        container.innerHTML = churras.listaDeCompras.map(item => `
            <div class="item-row">
                <span class="item-row-nome">${escapeHtml(item.nome)} <b>(${formatarQuantidade(item.quantidade, item.unidadeMedida)} ${formatarUnidade(item.quantidade, item.unidadeMedida)})</b></span>
                <span>R$\u00A0${formatarMoeda(item.valorAproximado)}</span>
                <span class="item-row-acoes">${htmlBotoesAjusteItem(item)}</span>
            </div>
        `).join('');
    }

    churras.valorTotal = churras.listaDeCompras.reduce((soma, item) => soma + item.valorAproximado, 0);
    const totalEl = document.getElementById('modal-total-estimado');
    if (totalEl) totalEl.textContent = `R$\u00A0${formatarMoeda(churras.valorTotal)}`;
}

// Lápis = quantidade, saco de dinheiro = valor; coloridos quando o item já foi ajustado nesse churrasco.
// Item sem os valores originais salvos (ajustado antes do botão existir) não tem como voltar.
function itemFoiAlterado(item) {
    if (item.quantidadeOriginal == null || item.valorOriginal == null) return false;
    return Math.abs(item.quantidade - item.quantidadeOriginal) > 1e-9 || Math.abs(item.valorAproximado - item.valorOriginal) > 0.005;
}

function htmlBotoesAjusteItem(item, comIds = false) {
    const nome = escapeAttr(item.nome);
    const qtdAjustada = item.quantidadeAjustadaPeloUsuario;
    const valorAjustado = item.ajustadoPeloUsuario;
    const alterado = itemFoiAlterado(item);
    return `
        <button type="button" class="icon-btn item-reset-btn${alterado ? '' : ' oculto'}"
            ${alterado ? '' : 'tabindex="-1" aria-hidden="true"'}
            title="Redefinir para o valor calculado pelo sistema"
            aria-label="Redefinir ${nome} para o valor calculado pelo sistema"
            onclick="abrirRedefinirItem('${item.id}')">
            <span class="material-symbols-outlined">restart_alt</span>
        </button>
        <button type="button" class="icon-btn item-editar-btn${qtdAjustada ? ' item-editar-btn-ajustado' : ''}"
            title="${qtdAjustada ? 'Quantidade ajustada por você -- clique pra mudar de novo' : 'Ajustar quantidade'}"
            aria-label="Ajustar quantidade de ${nome}"
            onclick="abrirAjustarQuantidade('${item.id}')">
            <span class="material-symbols-outlined">edit</span>
        </button>
        <button type="button" class="icon-btn item-preco-editar-btn${valorAjustado ? ' item-preco-editar-btn-ajustado' : ''}"
            ${comIds ? `id="checklist-item-editar-btn-${item.id}"` : ''}
            title="${valorAjustado ? 'Valor ajustado por você -- clique pra mudar de novo' : 'Ajustar valor'}"
            aria-label="Ajustar valor de ${nome}"
            onclick="abrirAjustarPreco('${item.id}', '${nome}', ${item.valorAproximado})">
            <span class="material-symbols-outlined">money_bag</span>
        </button>`;
}

// Aplica no churrasco aberto (Detalhes e/ou Checklist) o que a API devolveu e redesenha as telas.
function aplicarItemAtualizado(itemId, dados) {
    [churrascoExibindoModal, churrascoChecklistAtual].forEach(churras => {
        const alvo = churras?.listaDeCompras?.find(i => i.id === itemId);
        if (!alvo) return;
        ['quantidade', 'valorAproximado', 'quantidadeAjustadaPeloUsuario', 'ajustadoPeloUsuario', 'comprado', 'quantidadeComprada'].forEach(campo => {
            if (dados[campo] !== undefined) alvo[campo] = dados[campo];
        });
    });

    if (churrascoExibindoModal?.listaDeCompras?.some(i => i.id === itemId)) {
        renderizarResumoCarnes('detalhes-resumo-carnes', churrascoExibindoModal);
        renderizarListaComprasDetalhes();
    }
    if (churrascoChecklistAtual?.listaDeCompras?.some(i => i.id === itemId)) renderizarChecklist();
}

let itemParaRedefinirId = null;
let redefinindoItem = false;

function abrirRedefinirItem(itemId) {
    const item = itemDaTelaAtual(itemId);
    if (!item || !itemFoiAlterado(item)) return;

    itemParaRedefinirId = itemId;
    document.getElementById('redefinir-item-nome').innerText = item.nome;
    document.getElementById('redefinir-item-padrao').innerHTML =
        `<b>${formatarQuantidade(item.quantidadeOriginal, item.unidadeMedida)} ${escapeHtml(formatarUnidade(item.quantidadeOriginal, item.unidadeMedida))}</b> por <b>R$\u00A0${formatarMoeda(item.valorOriginal)}</b>`;
    document.getElementById('redefinir-item-error-msg').textContent = '';
    document.getElementById('redefinir-item-modal').classList.add('active');
}

function fecharRedefinirItem() {
    itemParaRedefinirId = null;
    document.getElementById('redefinir-item-modal').classList.remove('active');
}

async function confirmarRedefinirItem() {
    if (!itemParaRedefinirId || redefinindoItem) return;
    const itemId = itemParaRedefinirId;
    const errorMsg = document.getElementById('redefinir-item-error-msg');
    errorMsg.textContent = '';

    redefinindoItem = true;
    const btn = document.getElementById('btn-confirmar-redefinir-item');
    const textoOriginal = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Redefinindo...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/churrasco/item/${itemId}/redefinir`, {
            method: 'PATCH',
            headers: { 'Authorization': `Bearer ${currentToken}` }
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }

        if (!res.ok) {
            const erroApi = await res.json().catch(() => null);
            errorMsg.textContent = erroApi?.mensagem || 'Não consegui redefinir. Tente de novo.';
            return;
        }

        aplicarItemAtualizado(itemId, await res.json());
        carregarHistorico();
        fecharRedefinirItem();
        showToast('Item redefinido para o valor calculado.', 'success');
    } catch (err) {
        errorMsg.textContent = 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
    } finally {
        redefinindoItem = false;
        btn.innerHTML = textoOriginal;
        btn.disabled = false;
    }
}

let itemParaAjustarQuantidadeId = null;
let salvandoQuantidade = false;
let valorUnitarioAjuste = 0;

function itemDaTelaAtual(itemId) {
    const churras = telaAtiva() === 'checklist-section' ? churrascoChecklistAtual : churrascoExibindoModal;
    return churras?.listaDeCompras?.find(i => i.id === itemId) || null;
}

function abrirAjustarQuantidade(itemId) {
    const item = itemDaTelaAtual(itemId);
    if (!item) return;

    itemParaAjustarQuantidadeId = itemId;
    const emKg = item.unidadeMedida === 'kg';
    valorUnitarioAjuste = item.quantidade > 0 ? item.valorAproximado / item.quantidade : 0;

    document.getElementById('ajustar-quantidade-nome').innerText = item.nome;
    document.getElementById('ajustar-quantidade-rotulo').textContent = emKg ? 'Nova quantidade (kg)' : `Nova quantidade (${formatarUnidade(2, item.unidadeMedida)})`;
    const input = document.getElementById('ajustar-quantidade-valor');
    input.step = emKg ? '0.1' : '1';
    input.min = emKg ? '0.1' : '1';
    input.max = '1000';
    input.setAttribute('inputmode', emKg ? 'decimal' : 'numeric');
    input.value = emKg ? Number(item.quantidade.toFixed(2)) : Math.round(item.quantidade);
    document.getElementById('ajustar-quantidade-error-msg').textContent = '';
    atualizarPreviaQuantidade();
    document.getElementById('ajustar-quantidade-modal').classList.add('active');
}

function fecharAjustarQuantidade() {
    itemParaAjustarQuantidadeId = null;
    document.getElementById('ajustar-quantidade-modal').classList.remove('active');
}

function atualizarPreviaQuantidade() {
    const item = itemParaAjustarQuantidadeId ? itemDaTelaAtual(itemParaAjustarQuantidadeId) : null;
    const previa = document.getElementById('ajustar-quantidade-previa');
    if (!item || !previa) return;
    const quantidade = parseFloat(document.getElementById('ajustar-quantidade-valor').value);
    const unidade = item.unidadeMedida === 'kg' ? 'kg' : formatarUnidade(1, item.unidadeMedida);
    previa.innerHTML = isNaN(quantidade) || quantidade <= 0
        ? `Preço atual: R$\u00A0${formatarMoeda(valorUnitarioAjuste)} por ${escapeHtml(unidade)}`
        : `Novo valor: <b>R$\u00A0${formatarMoeda(valorUnitarioAjuste * quantidade)}</b> (R$\u00A0${formatarMoeda(valorUnitarioAjuste)} por ${escapeHtml(unidade)})`;
}

async function confirmarAjustarQuantidade() {
    if (!itemParaAjustarQuantidadeId || salvandoQuantidade) return;
    const itemId = itemParaAjustarQuantidadeId;
    const item = itemDaTelaAtual(itemId);
    if (!item) return;

    const errorMsg = document.getElementById('ajustar-quantidade-error-msg');
    errorMsg.textContent = '';

    const emKg = item.unidadeMedida === 'kg';
    const quantidade = parseFloat(document.getElementById('ajustar-quantidade-valor').value);
    if (isNaN(quantidade)) {
        errorMsg.textContent = 'Digite uma quantidade.';
        return;
    }
    if (emKg ? (quantidade < 0.1 || quantidade > 1000) : (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 1000)) {
        errorMsg.textContent = emKg ? 'Digite uma quantidade entre 0,1 kg e 1.000 kg.' : 'Digite um número inteiro entre 1 e 1.000.';
        return;
    }

    salvandoQuantidade = true;
    const btn = document.getElementById('btn-confirmar-ajustar-quantidade');
    const textoOriginal = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/churrasco/item/${itemId}/quantidade`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ quantidade })
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }

        if (!res.ok) {
            const erroApi = await res.json().catch(() => null);
            errorMsg.textContent = erroApi?.mensagem || 'Não consegui salvar. Tente de novo.';
            return;
        }

        aplicarItemAtualizado(itemId, await res.json());
        carregarHistorico();
        fecharAjustarQuantidade();
        showToast('Quantidade ajustada com sucesso.', 'success');
    } catch (err) {
        errorMsg.textContent = 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
    } finally {
        salvandoQuantidade = false;
        btn.innerHTML = textoOriginal;
        btn.disabled = false;
    }
}

let itemParaAjustarPrecoId = null;

function abrirAjustarPreco(itemId, nomeItem, valorAtual) {
    itemParaAjustarPrecoId = itemId;
    document.getElementById('ajustar-preco-nome').innerText = nomeItem;
    document.getElementById('ajustar-preco-valor').value = valorAtual.toFixed(2);
    document.getElementById('ajustar-preco-error-msg').textContent = '';
    document.getElementById('ajustar-preco-modal').classList.add('active');
}

function fecharAjustarPreco() {
    itemParaAjustarPrecoId = null;
    document.getElementById('ajustar-preco-modal').classList.remove('active');
}

async function confirmarAjustarPreco() {
    if (!itemParaAjustarPrecoId) return;
    const itemId = itemParaAjustarPrecoId;

    const valorInput = document.getElementById('ajustar-preco-valor');
    const errorMsg = document.getElementById('ajustar-preco-error-msg');
    errorMsg.textContent = '';

    // 0 é valor válido de propósito -- não trocar por um truthy-check simples (0 é falsy).
    const novoValor = parseFloat(valorInput.value);
    if (isNaN(novoValor) || novoValor < 0) {
        errorMsg.textContent = 'Digite um valor válido (0 ou mais).';
        return;
    }

    const btn = document.getElementById('btn-confirmar-ajustar-preco');
    const textoOriginal = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/churrasco/item/${itemId}/preco`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ novoValor })
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }

        if (!res.ok) {
            const erroApi = await res.json().catch(() => null);
            errorMsg.textContent = erroApi?.mensagem || 'Não consegui salvar. Tente de novo.';
            return;
        }

        aplicarItemAtualizado(itemId, { valorAproximado: novoValor, ajustadoPeloUsuario: true });

        // Recarrega o Histórico em bg -- o card "Ver Lista" grava o churrasco antigo no onclick via
        // JSON.stringify no momento da renderização; sem isso o valor antigo continua lá até
        // recarregar a lista de novo.
        carregarHistorico();

        fecharAjustarPreco();
        showToast('Preço ajustado com sucesso.', 'success');
    } catch (err) {
        errorMsg.textContent = 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
    } finally {
        btn.innerHTML = textoOriginal;
        btn.disabled = false;
    }
}

// Índice de CHECKLIST_CATEGORIAS tem que bater com o ordinal do enum CategoriaItem (C#) -- nunca
// reordenar, só adicionar no final.
const CHECKLIST_CATEGORIAS = [
    { label: 'Carnes Bovinas', classe: 'bovino' },
    { label: 'Carnes de Frango', classe: 'frango' },
    { label: 'Carnes Suínas', classe: 'suino' },
    { label: 'Petiscos', classe: 'petisco' },
    { label: 'Outros', classe: 'outros' },
    { label: 'Bebidas', classe: 'bebida' },
    { label: 'Molhos', classe: 'molho' },
    { label: 'Temperos', classe: 'tempero' },
    { label: 'Cordeiro', classe: 'cordeiro' },
];

function ordenarItensPorCategoria(itens) {
    const grupos = {};
    itens.forEach(item => {
        const categoria = CHECKLIST_CATEGORIAS[item.categoria] ?? CHECKLIST_CATEGORIAS.find(c => c.classe === 'outros');
        (grupos[categoria.label] = grupos[categoria.label] || []).push(item);
    });
    const ordenados = [];
    CHECKLIST_CATEGORIAS.forEach(categoria => {
        (grupos[categoria.label] || [])
            .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
            .forEach(item => ordenados.push(item));
    });
    return ordenados;
}

const TIPOS_CONVIDADO = ['Homem', 'Mulher', 'Criança'];
const LIMITE_CONVIDADOS = 300;
const LIMITE_NOME_CONVIDADO = 60;

let telaVoltarConvidados = 'history-section';
let churrascoConvidadosAtual = null;
let convidadosLista = [];
let convidadoEditandoId = null;
let adicionandoConvidado = false;
const filaSalvarConvidado = new Map();
const convidadosRemovendo = new Set();

async function chamarConvidados(churrascoId, caminho, metodo = 'GET', corpo = null) {
    return chamarApiChurrasco(`/${churrascoId}/convidados${caminho}`, metodo, corpo);
}

async function chamarApiChurrasco(caminho, metodo = 'GET', corpo = null) {
    let res;
    try {
        res = await fetch(`${API_URL}/churrasco${caminho}`, {
            method: metodo,
            headers: { 'Authorization': `Bearer ${currentToken}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
            body: corpo ? JSON.stringify(corpo) : undefined
        });
    } catch (e) {
        throw new Error('Sem conexão. Tente de novo.');
    }
    if (res.status === 401) {
        logout('Sua sessão expirou. Faça login novamente.');
        return null;
    }
    const resposta = await res.json().catch(() => null);
    if (!res.ok) throw new Error(resposta?.mensagem || 'Não consegui concluir. Tente de novo.');
    return resposta;
}

function chaveDoItemLista(item) {
    return `${item.categoria}|${item.nome}`;
}

function itensDoChurrascoConvidados() {
    return churrascoConvidadosAtual?.listaDeCompras || [];
}

function chavesExistentesConvidados() {
    return new Set(itensDoChurrascoConvidados().map(chaveDoItemLista));
}

function nomesQueLeva(convidado) {
    const nomePorChave = new Map(itensDoChurrascoConvidados().map(i => [chaveDoItemLista(i), i.nome]));
    return convidado.leva.map(chave => nomePorChave.get(chave)).filter(Boolean);
}

function dadosDoConvidado(c) {
    const existentes = chavesExistentesConvidados();
    return {
        nome: c.nome,
        tipo: c.tipo,
        naoBebeAlcool: c.naoBebeAlcool,
        naoComeCarne: c.naoComeCarne,
        confirmouPresenca: c.confirmouPresenca,
        jaPagou: c.jaPagou,
        naoPaga: c.naoPaga,
        motivoNaoPaga: c.motivoNaoPaga ?? null,
        valorPago: c.valorPago ?? null,
        ajuda: c.ajuda || 0,
        leva: c.leva.filter(chave => existentes.has(chave))
    };
}

const cacheConvidados = new Map();

// Lista da última vez que o churrasco foi aberto: aparece na hora e a versão do servidor chega por cima.
function convidadosEmCache(churrascoId) {
    const lista = cacheConvidados.get(churrascoId);
    return lista ? lista.filter(c => !convidadosRemovendo.has(c.id)) : null;
}

function abrirConvidados(churras, voltarPara = telaAtiva()) {
    telaVoltarConvidados = voltarPara;
    churrascoConvidadosAtual = churras;
    const emCache = convidadosEmCache(churras.id);
    convidadosLista = emCache || [];
    convidadosListaPronta = !!emCache;
    restricoesLocais = null;
    restricoesAbertas = {};
    document.getElementById('convidados-restricoes').hidden = true;
    document.getElementById('convidados-titulo').innerText = churras.nomeEvento;
    limparErroConvidado();
    reiniciarFiltroConvidados();
    if (!emCache) {
        document.getElementById('convidados-resumo').innerHTML = '';
        document.getElementById('btn-limpar-convidados').hidden = true;
        document.getElementById('convidados-lista').innerHTML = '<div class="empty-state">Carregando convidados...</div>';
    }
    navigate('convidados-section');
    if (emCache) renderizarConvidados();
    carregarConvidados();
}

let filtroConvidados = 'todos';

function convidadosVisiveis() {
    return filtroConvidados === 'todos' ? convidadosLista : convidadosLista.filter(c => c.tipo === Number(filtroConvidados));
}

function aplicarFiltroConvidados() {
    filtroConvidados = document.querySelector('input[name="convidado-filtro"]:checked')?.value || 'todos';
    renderizarConvidados();
}

function reiniciarFiltroConvidados() {
    filtroConvidados = 'todos';
    document.querySelector('input[name="convidado-filtro"][value="todos"]').checked = true;
}

// Criança não bebe álcool: a marca fica ligada e travada (com cadeado) enquanto o tipo for Criança.
const CAMPOS_ALCOOL = {
    novo: { radio: 'convidado-novo-tipo', caixa: 'convidado-novo-nao-bebe' }
};

function sincronizarAlcoolConvidado(qual, reiniciar = false) {
    const { radio, caixa } = CAMPOS_ALCOOL[qual];
    const crianca = document.querySelector(`input[name="${radio}"]:checked`)?.value === '2';
    const marca = document.getElementById(caixa);
    if (reiniciar) marca.disabled = false;
    if (crianca && !marca.disabled) marca.dataset.antes = marca.checked ? '1' : '0';
    if (!crianca && marca.disabled) marca.checked = marca.dataset.antes === '1';
    if (crianca) marca.checked = true;
    marca.disabled = crianca;
    marca.closest('.convidado-opcao').classList.toggle('convidado-opcao-travada', crianca);
}

function marcasNovoConvidado(tipo) {
    return {
        naoBebeAlcool: tipo === 2 || document.getElementById('convidado-novo-nao-bebe').checked,
        naoComeCarne: document.getElementById('convidado-novo-nao-come-carne').checked
    };
}

function limparMarcasNovoConvidado() {
    document.getElementById('convidado-novo-nao-bebe').checked = false;
    document.getElementById('convidado-novo-nao-come-carne').checked = false;
}

function definirModoLoteConvidado(ativo) {
    document.getElementById('convidado-novo-nome-campo').hidden = ativo;
    document.getElementById('convidados-lote').hidden = !ativo;
    const alternar = document.getElementById('btn-lote-convidados');
    alternar.setAttribute('aria-expanded', String(ativo));
    alternar.textContent = ativo ? 'Adicionar um nome só' : 'Colar vários nomes de uma vez';
}

function abrirAdicionarConvidado() {
    if (limpezaPendenteId && limpezaPendenteId === churrascoConvidadosAtual?.id) {
        showToast('Termine a limpeza da lista ou toque em Desfazer antes de adicionar.', 'error');
        return;
    }
    limparErroConvidado();
    document.getElementById('convidado-novo-nome').value = '';
    document.getElementById('convidado-lote-nomes').value = '';
    limparMarcasNovoConvidado();
    definirModoLoteConvidado(false);
    document.querySelectorAll('input[name="convidado-novo-tipo"]').forEach(radio => {
        radio.checked = filtroConvidados !== 'todos' && radio.value === filtroConvidados;
    });
    sincronizarAlcoolConvidado('novo', true);
    document.getElementById('convidado-adicionar-modal').classList.add('active');
    document.getElementById('convidado-novo-nome').focus({ preventScroll: true });
}

function fecharAdicionarConvidado() {
    limparErroConvidado();
    document.getElementById('convidado-adicionar-modal').classList.remove('active');
}

function alternarLoteConvidados() {
    const ativar = document.getElementById('convidados-lote').hidden;
    limparErroConvidado();
    definirModoLoteConvidado(ativar);
    document.getElementById(ativar ? 'convidado-lote-nomes' : 'convidado-novo-nome').focus({ preventScroll: true });
}

function confirmarAdicionarConvidado(event) {
    event?.preventDefault();
    return document.getElementById('convidados-lote').hidden ? adicionarConvidado() : adicionarConvidadosEmLote();
}

// Devolve null (e marca o erro) se nenhum tipo foi escolhido.
function tipoNovoConvidado() {
    const escolhido = document.querySelector('input[name="convidado-novo-tipo"]:checked');
    if (escolhido) return Number(escolhido.value);
    const grupo = document.getElementById('convidado-novo-tipo-grupo');
    marcarErroConvidado(grupo, 'Escolha se é homem, mulher ou criança.', grupo.parentElement);
    return null;
}


let reparandoCalculo = false;

// Marcas de restrição na lista acima do número do cálculo (ex.: a pessoa trocou de tela antes do recálculo terminar): atualiza na hora.
async function repararRestricoesDoCalculo() {
    if (reparandoCalculo || calculosEmAndamento > 0) return;
    const restricoes = CAMPOS_CALCULO.slice(3).map(({ campo }) => campo);
    const faltando = excessosDoCalculo([], convidadosLista).filter(e => restricoes.includes(e.campo));
    if (faltando.length === 0) return;
    reparandoCalculo = true;
    try {
        await ajustarCalculoPelaLista(faltando, null, [], true);
    } finally {
        reparandoCalculo = false;
    }
}

async function carregarConvidados() {
    const churras = churrascoConvidadosAtual;
    if (!churras) return;
    try {
        const lista = await chamarConvidados(churras.id, '');
        if (lista === null || churras !== churrascoConvidadosAtual) return;
        convidadosLista = lista.filter(c => !convidadosRemovendo.has(c.id));
        convidadosListaPronta = true;
        renderizarConvidados();
        await repararRestricoesDoCalculo();
    } catch (e) {
        if (churras !== churrascoConvidadosAtual) return;
        convidadosListaPronta = true;
        document.getElementById('convidados-lista').innerHTML = `<div class="empty-state">${escapeHtml(e.message)}</div>`;
    }
}

function htmlTagsConvidado(c) {
    const restricoes = [
        c.naoBebeAlcool ? { classe: 'alcool', icone: 'no_drinks', texto: 'Não bebe álcool' } : null,
        c.naoComeCarne ? { classe: 'carne', icone: 'grass', texto: 'Não come carne' } : null,
        c.naoPaga ? { classe: 'naopaga', icone: 'money_off', texto: c.motivoNaoPaga ? `Não paga · ${escapeHtml(c.motivoNaoPaga)}` : 'Não paga' } : null
    ].filter(Boolean);
    return `<span class="convidado-tag">${TIPOS_CONVIDADO[c.tipo] ?? 'Convidado'}</span>` + restricoes.map(r =>
        `<span class="convidado-tag convidado-tag-${r.classe}"><span class="material-symbols-outlined" aria-hidden="true">${r.icone}</span>${r.texto}</span>`).join('');
}

function htmlMarcaConvidado(c, campo, icone, texto) {
    const ativa = c[campo];
    return `<button type="button" class="convidado-marca${ativa ? ' ativa' : ''}" aria-pressed="${ativa}" onclick="alternarMarcaConvidado('${c.id}', '${campo}')">
        <span class="material-symbols-outlined" aria-hidden="true">${icone}</span> ${texto}
    </button>`;
}

function htmlConvidado(c) {
    const leva = nomesQueLeva(c);
    const nome = escapeHtml(c.nome);
    return `
        <div class="convidado-card" data-convidado-id="${c.id}">
            <div class="convidado-topo">
                <div class="convidado-info">
                    <strong class="convidado-nome">${nome}</strong>
                </div>
                <div class="convidado-acoes">
                    <button type="button" class="icon-btn" onclick="abrirEditarConvidado('${c.id}')" title="Editar" aria-label="Editar ${nome}">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button type="button" class="icon-btn danger" onclick="removerConvidado('${c.id}')" title="Remover" aria-label="Remover ${nome}">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </div>
            <div class="convidado-tags">${htmlTagsConvidado(c)}</div>
            <div class="convidado-marcas">
                ${htmlMarcaConvidado(c, 'confirmouPresenca', 'check_circle', 'Confirmou presença')}
                ${htmlMarcaConvidado(c, 'jaPagou', 'payments', 'Pagou')}
            </div>
            ${leva.length ? `<div class="convidado-leva"><span class="material-symbols-outlined" aria-hidden="true">shopping_bag</span><strong class="convidado-leva-rotulo">Leva:</strong>${leva.map(n => `<span class="convidado-leva-chip">${escapeHtml(n)}</span>`).join('')}</div>` : ''}
        </div>
    `;
}

const CAMPOS_CALCULO = [
    { campo: 'homens', rotulo: 'Homens' },
    { campo: 'mulheres', rotulo: 'Mulheres' },
    { campo: 'criancas', rotulo: 'Crianças' },
    { campo: 'naoBebemHomens', rotulo: 'Homens que não bebem álcool' },
    { campo: 'naoBebemMulheres', rotulo: 'Mulheres que não bebem álcool' },
    { campo: 'naoComemCarneHomens', rotulo: 'Homens vegetarianos ou veganos' },
    { campo: 'naoComemCarneMulheres', rotulo: 'Mulheres vegetarianas ou veganas' },
    { campo: 'naoComemCarneCriancas', rotulo: 'Crianças vegetarianas ou veganas' }
];

function contagemDe(lista) {
    const contagem = Object.fromEntries(CAMPOS_CALCULO.map(({ campo }) => [campo, 0]));
    lista.forEach(c => {
        const tipo = ['Homens', 'Mulheres', 'Criancas'][c.tipo] || 'Homens';
        contagem[tipo.toLowerCase()]++;
        if (c.naoBebeAlcool && c.tipo !== 2) contagem[`naoBebem${tipo}`]++;
        if (c.naoComeCarne) contagem[`naoComemCarne${tipo}`]++;
    });
    return contagem;
}

function contagemDaLista() {
    return contagemDe(convidadosLista);
}

// Grupos da lista que passam do número do cálculo por causa da mudança de agora.
function excessosDoCalculo(listaAntes, listaDepois) {
    const antes = contagemDe(listaAntes);
    const depois = contagemDe(listaDepois);
    const noCalculo = churrascoConvidadosAtual.convidados;
    const acima = ({ campo }) => depois[campo] > (noCalculo[campo] || 0);
    if (!CAMPOS_CALCULO.some(g => acima(g) && depois[g.campo] > antes[g.campo])) return [];
    return CAMPOS_CALCULO.filter(acima).map(({ campo, rotulo }) => ({ campo, rotulo, naLista: depois[campo], noCalculo: noCalculo[campo] || 0 }));
}

function atualizarChurrascoNaMemoria(fresco) {
    [churrascoConvidadosAtual, churrascoChecklistAtual, churrascoDivisaoAtual, churrascoExibindoModal, ...churrascosCarregados].forEach(c => {
        if (c?.id === fresco.id) Object.assign(c, fresco);
    });
    if (churrascoExibindoModal?.id === fresco.id) detalhesDesatualizados = true;
    if (churrascoDivisaoAtual?.id === fresco.id && telaAtiva() === 'divisao-section') renderizarDivisao();
    if (churrascoChecklistAtual?.id === fresco.id && telaAtiva() === 'checklist-section') renderizarChecklist();
}

let filaCalculo = Promise.resolve();
let calculosEmAndamento = 0;

// Recálculo apaga e recria o churrasco no servidor: dois ao mesmo tempo dão erro 500 e um convidado salvo no meio dá 404.
// Por isso recálculos e gravações de convidado/despesa saem um de cada vez.
function executarNaFila(tarefa) {
    const feito = filaCalculo.then(tarefa);
    filaCalculo = feito.catch(() => {});
    return feito;
}

function aplicarNoCalculo(churrascoId, ajustar) {
    calculosEmAndamento++;
    return executarNaFila(() => executarAplicarNoCalculo(churrascoId, ajustar)).finally(() => { calculosEmAndamento--; });
}

async function executarAplicarNoCalculo(churrascoId, ajustar) {
    const atual = await chamarApiChurrasco(`/${churrascoId}`);
    if (!atual) return null;

    const convidados = {};
    CAMPOS_CALCULO.forEach(({ campo }) => { convidados[campo] = atual.convidados[campo] || 0; });
    const antes = { ...convidados };
    ajustar(convidados);

    const c = atual.configuracao;
    const corpo = {
        nomeEvento: atual.nomeEvento,
        localEvento: atual.localEvento,
        dataEvento: atual.dataEvento,
        isNoite: atual.isNoite,
        horarioEvento: atual.horarioEvento,
        duracaoHoras: atual.duracaoHoras,
        convidados,
        configuracao: {
            cortesBovinos: c.cortesBovinos || [],
            cortesSuinos: c.cortesSuinos || [],
            cortesFrango: c.cortesFrango || [],
            cortesCordeiro: c.cortesCordeiro || [],
            petiscos: c.petiscos || [],
            calcularCarvao: c.calcularCarvao,
            bebidas: c.bebidas || [],
            itensExtras: c.itensExtras || [],
            molhos: c.molhos || [],
            temperos: c.temperos || [],
            produtosGenericos: c.produtosGenericos || [],
            margemExtra: c.margemExtra || 0
        }
    };
    const salvo = await chamarApiChurrasco(`/${churrascoId}`, 'PUT', corpo);
    if (!salvo) return null;

    const fresco = Array.isArray(salvo.listaDeCompras) ? salvo : await chamarApiChurrasco(`/${churrascoId}`);
    if (!fresco) return null;
    atualizarChurrascoNaMemoria(fresco);
    agendarRecarregarHistorico();
    return { fresco, antes };
}

async function desfazerCalculo(churrascoId, antes, desfazerAcao) {
    try {
        if (desfazerAcao) await executarNaFila(desfazerAcao);
        if (!(await aplicarNoCalculo(churrascoId, convidados => Object.assign(convidados, antes)))) return;
        restricoesLocais = null;
        if (churrascoId === churrascoConvidadosAtual?.id) await carregarConvidados();
        showToast('Desfeito. A lista de compras voltou ao que era.');
    } catch (e) {
        showToast(`Não consegui desfazer: ${e.message}`, 'error');
    }
}

function avisarCalculoRefeito(texto, churrascoId, antes, desfazerAcao) {
    showAvisoDesfazer(texto, () => desfazerCalculo(churrascoId, antes, desfazerAcao));
}

// Restrições que ficaram com menos marcas na lista: propõe baixar o número do cálculo, nunca abaixo do que já está marcado.
function reducoesDoCalculo(listaAntes, listaDepois) {
    const antes = contagemDe(listaAntes);
    const depois = contagemDe(listaDepois);
    const noCalculo = churrascoConvidadosAtual.convidados;
    return CAMPOS_CALCULO.slice(3)
        .filter(({ campo }) => depois[campo] < antes[campo])
        .map(({ campo, rotulo }) => {
            const de = noCalculo[campo] || 0;
            return { campo, rotulo, de, para: Math.max(depois[campo], de - (antes[campo] - depois[campo])) };
        })
        .filter(r => r.para < r.de);
}

let resolverBaixarCalculo = null;

function perguntarBaixarCalculo(reducoes) {
    const lista = document.getElementById('convidados-baixar-lista');
    lista.innerHTML = '';
    reducoes.forEach(r => {
        const linha = document.createElement('p');
        linha.className = 'confirm-modal-text';
        const rotulo = document.createElement('b');
        rotulo.textContent = r.rotulo;
        linha.append(rotulo, `: de ${r.de} para ${r.para}`);
        lista.appendChild(linha);
    });
    document.getElementById('convidados-baixar-modal').classList.add('active');
    return new Promise(resolve => { resolverBaixarCalculo = resolve; });
}

function responderBaixarCalculo(sim) {
    document.getElementById('convidados-baixar-modal').classList.remove('active');
    const resolver = resolverBaixarCalculo;
    resolverBaixarCalculo = null;
    if (resolver) resolver(sim);
}

async function ajustarCalculoPelaLista(excessos, desfazerAcao, reducoes = [], semDesfazer = false) {
    const churrascoId = churrascoConvidadosAtual.id;
    try {
        const feito = await aplicarNoCalculo(churrascoId, convidados => {
            excessos.forEach(e => { convidados[e.campo] = Math.max(convidados[e.campo], e.naLista); });
            reducoes.forEach(r => { convidados[r.campo] = r.para; });
        });
        if (!feito) return;
        restricoesLocais = null;
        renderizarConvidados();
        const mudancas = [...excessos.map(e => `${e.rotulo}: de ${e.noCalculo} para ${e.naLista}`), ...reducoes.map(r => `${r.rotulo}: de ${r.de} para ${r.para}`)].join('; ');
        if (semDesfazer) showToast(`Cálculo atualizado. ${mudancas}.`);
        else avisarCalculoRefeito(`Cálculo atualizado. ${mudancas}.`, churrascoId, feito.antes, desfazerAcao);
    } catch (e) {
        showToast(`O convidado foi salvo, mas não consegui atualizar o cálculo: ${e.message}`, 'error');
    }
}

function textoRestricoes(g) {
    const partes = [
        g.naoBebemAlcool > 0 ? `${g.naoBebemAlcool} não ${g.naoBebemAlcool === 1 ? 'bebe' : 'bebem'} álcool` : null,
        g.naoComemCarne > 0 ? `${g.naoComemCarne} não ${g.naoComemCarne === 1 ? 'come' : 'comem'} carne` : null
    ].filter(Boolean);
    return partes.length ? ` (${partes.join(', ')})` : '';
}

const RESTRICOES = [
    {
        chave: 'bebe',
        pergunta: 'Tem algum adulto que não bebe álcool?',
        icone: 'no_drinks',
        campos: [
            { campo: 'naoBebemHomens', rotulo: 'Homens', tipo: 'homens' },
            { campo: 'naoBebemMulheres', rotulo: 'Mulheres', tipo: 'mulheres' }
        ]
    },
    {
        chave: 'carne',
        pergunta: 'Tem alguém vegetariano ou vegano?',
        icone: 'grass',
        campos: [
            { campo: 'naoComemCarneHomens', rotulo: 'Homens', tipo: 'homens' },
            { campo: 'naoComemCarneMulheres', rotulo: 'Mulheres', tipo: 'mulheres' },
            { campo: 'naoComemCarneCriancas', rotulo: 'Crianças', tipo: 'criancas' }
        ]
    }
];

let restricoesLocais = null;
let restricoesAbertas = {};
let timerRestricoes = null;
let salvandoRestricoes = false;
let restricoesPendentes = false;
let restricoesAgendadas = false;

function valorRestricao(campo) {
    return restricoesLocais?.[campo] ?? churrascoConvidadosAtual.convidados[campo] ?? 0;
}

function camposDaRestricao(restricao) {
    return restricao.campos.filter(({ tipo }) => (churrascoConvidadosAtual.convidados[tipo] || 0) > 0);
}

function restricaoAberta(restricao) {
    return restricoesAbertas[restricao.chave] || restricao.campos.some(({ campo }) => valorRestricao(campo) > 0);
}

function iniciarRestricoesLocais() {
    if (restricoesLocais) return;
    restricoesLocais = {};
    RESTRICOES.forEach(r => r.campos.forEach(({ campo }) => { restricoesLocais[campo] = valorRestricao(campo); }));
}

function htmlCampoRestricao({ campo, rotulo, tipo }) {
    const valor = valorRestricao(campo);
    const marcados = contagemDaLista()[campo];
    const teto = churrascoConvidadosAtual.convidados[tipo] || 0;
    return `
        <div class="restricao-campo">
            <div class="restricao-texto">
                <strong>${rotulo}</strong>
                ${marcados > 0 ? `<span class="restricao-sub">${marcados} ${marcados === 1 ? 'marcado' : 'marcados'} na lista</span>` : ''}
            </div>
            <div class="restricao-stepper">
                <button type="button" class="icon-btn" onclick="ajustarRestricao('${campo}', '${tipo}', -1)" aria-label="Diminuir: ${rotulo}" ${valor <= marcados ? 'disabled' : ''}>
                    <span class="material-symbols-outlined">remove</span>
                </button>
                <output class="restricao-valor" aria-live="polite">${valor}</output>
                <button type="button" class="icon-btn" onclick="ajustarRestricao('${campo}', '${tipo}', 1)" aria-label="Aumentar: ${rotulo}" ${valor >= teto ? 'disabled' : ''}>
                    <span class="material-symbols-outlined">add</span>
                </button>
            </div>
        </div>
    `;
}

function htmlRestricao(restricao) {
    const campos = camposDaRestricao(restricao);
    if (campos.length === 0) return '';
    const aberta = restricaoAberta(restricao);
    const opcao = (sim, texto) => `<label><input type="radio" name="restricao-${restricao.chave}" ${sim === aberta ? 'checked' : ''} onchange="definirRestricao('${restricao.chave}', ${sim})"><span>${texto}</span></label>`;
    return `
        <div class="restricao-bloco">
            <div class="restricao-pergunta">
                <span class="restricao-icone" aria-hidden="true"><span class="material-symbols-outlined">${restricao.icone}</span></span>
                <strong>${restricao.pergunta}</strong>
            </div>
            <div class="segmentado" role="radiogroup" aria-label="${restricao.pergunta}">${opcao(false, 'Não')}${opcao(true, 'Sim')}</div>
            ${aberta ? `<div class="restricao-campos">${campos.map(htmlCampoRestricao).join('')}</div>` : ''}
        </div>
    `;
}

function renderizarRestricoes() {
    const bloco = document.getElementById('convidados-restricoes');
    if (!churrascoConvidadosAtual || !convidadosListaPronta) {
        bloco.hidden = true;
        return;
    }
    const html = RESTRICOES.map(htmlRestricao).join('');
    document.getElementById('convidados-restricoes-lista').innerHTML = html;
    bloco.hidden = html === '';
}

function agendarSalvarRestricoes() {
    restricoesAgendadas = true;
    clearTimeout(timerRestricoes);
    timerRestricoes = setTimeout(salvarRestricoes, 700);
}

function definirRestricao(chave, sim) {
    const restricao = RESTRICOES.find(r => r.chave === chave);
    if (sim) {
        restricoesAbertas[chave] = true;
        renderizarRestricoes();
        return;
    }
    const marcados = contagemDaLista();
    if (restricao.campos.some(({ campo }) => marcados[campo] > 0)) {
        showToast('Há convidados marcados nessa restrição. Desmarque eles antes de responder Não.', 'error');
        renderizarRestricoes();
        return;
    }
    restricoesAbertas[chave] = false;
    if (restricao.campos.some(({ campo }) => valorRestricao(campo) > 0)) {
        iniciarRestricoesLocais();
        restricao.campos.forEach(({ campo }) => { restricoesLocais[campo] = 0; });
        agendarSalvarRestricoes();
    }
    renderizarRestricoes();
}

function ajustarRestricao(campo, tipo, passo) {
    const atual = valorRestricao(campo);
    if (passo < 0 && atual <= contagemDaLista()[campo]) return;
    if (passo > 0 && atual >= (churrascoConvidadosAtual.convidados[tipo] || 0)) return;

    iniciarRestricoesLocais();
    restricoesLocais[campo] = atual + passo;
    renderizarRestricoes();
    agendarSalvarRestricoes();
}

async function salvarRestricoes() {
    restricoesAgendadas = false;
    if (salvandoRestricoes) {
        restricoesPendentes = true;
        return;
    }
    salvandoRestricoes = true;
    const churrascoId = churrascoConvidadosAtual.id;
    try {
        let antes = null;
        do {
            restricoesPendentes = false;
            if (!restricoesLocais) break;
            const alvo = { ...restricoesLocais };
            const feito = await aplicarNoCalculo(churrascoId, convidados => Object.assign(convidados, alvo));
            if (feito) antes = antes || feito.antes;
        } while (restricoesPendentes);
        if (antes) avisarCalculoRefeito('Cálculo atualizado. A lista de compras foi refeita.', churrascoId, antes);
    } catch (e) {
        showToast(`Não consegui atualizar o cálculo: ${e.message}`, 'error');
    } finally {
        salvandoRestricoes = false;
        if (!restricoesAgendadas) restricoesLocais = null;
        renderizarRestricoes();
    }
}

function htmlEstatisticaConvidados(rotulo, valor, total, icone) {
    const percentual = total > 0 ? Math.round((valor / total) * 100) : 0;
    return `
        <div class="convidados-stat">
            <span class="convidados-stat-icone" aria-hidden="true"><span class="material-symbols-outlined">${icone}</span></span>
            <div class="convidados-stat-valor">${valor} <small>de ${total}</small></div>
            <div class="convidados-stat-rotulo">${rotulo}</div>
            <div class="checklist-progress-bar"><div class="checklist-progress-fill" style="width: ${percentual}%"></div></div>
        </div>
    `;
}

const GRUPOS_NOMEADOS = CAMPOS_CALCULO.slice(0, 3);

const TEXTO_VAZIO_POR_TIPO = [
    { campo: 'homens', singular: 'homem', plural: 'homens' },
    { campo: 'mulheres', singular: 'mulher', plural: 'mulheres' },
    { campo: 'criancas', singular: 'criança', plural: 'crianças' }
];

// Quantos nomes já foram preenchidos em cada grupo do cálculo do churrasco.
function htmlProgressoNomes() {
    const nomeados = contagemDaLista();
    const noCalculo = churrascoConvidadosAtual.convidados;
    return GRUPOS_NOMEADOS.map(({ campo, rotulo }) => {
        const previsto = noCalculo[campo] || 0;
        const feitos = nomeados[campo];
        if (previsto === 0 && feitos === 0) return '';

        let estado = 'completo';
        let texto = 'completo';
        if (feitos > previsto) {
            estado = 'acima';
            texto = `${feitos - previsto} acima do cálculo`;
        } else if (feitos < previsto) {
            estado = '';
            texto = previsto - feitos === 1 ? 'falta 1 nome' : `faltam ${previsto - feitos} nomes`;
        }
        return `<div class="convidados-prog-item ${estado}"><span class="convidados-prog-rotulo">${rotulo}</span><strong>${feitos} de ${previsto}</strong><span class="convidados-prog-status">${texto}</span></div>`;
    }).join('');
}

function textoListaVazia() {
    const noCalculo = churrascoConvidadosAtual.convidados;
    if (filtroConvidados === 'todos') {
        const total = GRUPOS_NOMEADOS.reduce((soma, { campo }) => soma + (noCalculo[campo] || 0), 0);
        const comeco = total > 0
            ? `O churrasco tem ${total} ${total === 1 ? 'convidado' : 'convidados'} no cálculo e nenhum tem nome ainda.`
            : 'Nenhum convidado ainda.';
        return `${comeco}<br>Toque em Adicionar convidado para começar.`;
    }
    const grupo = TEXTO_VAZIO_POR_TIPO[Number(filtroConvidados)];
    const previsto = noCalculo[grupo.campo] || 0;
    if (previsto === 0) return `Não há ${grupo.plural} no cálculo deste churrasco.`;
    return `O churrasco tem ${previsto} ${previsto === 1 ? grupo.singular : grupo.plural} no cálculo, mas nenhum tem nome ainda.`;
}

function atualizarResumoConvidados() {
    const total = convidadosLista.length;
    document.getElementById('convidados-resumo').innerHTML = total === 0 ? '' :
        htmlEstatisticaConvidados('Confirmaram presença', convidadosLista.filter(c => c.confirmouPresenca).length, total, 'check') +
        htmlEstatisticaConvidados('Já pagaram', convidadosLista.filter(c => c.jaPagou).length, total, 'attach_money');

    document.getElementById('btn-limpar-convidados').hidden = total === 0;

    const progresso = htmlProgressoNomes();
    document.getElementById('convidados-progresso-grade').innerHTML = progresso;
    document.getElementById('convidados-progresso').hidden = progresso === '';
    renderizarRestricoes();

    if (telaAtiva() === 'divisao-section') renderizarDivisao();
}

// Em ordem alfabética (pt-BR); o tipo aparece em cada cartão e o filtro separa por tipo.
function htmlListaOrdenada(convidados) {
    return [...convidados].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(htmlConvidado).join('');
}

function renderizarConvidados() {
    const lista = document.getElementById('convidados-lista');
    const visiveis = convidadosVisiveis();
    if (visiveis.length === 0) lista.innerHTML = `<div class="empty-state">${textoListaVazia()}</div>`;
    else lista.innerHTML = htmlListaOrdenada(visiveis);
    if (convidadosListaPronta && churrascoConvidadosAtual) cacheConvidados.set(churrascoConvidadosAtual.id, convidadosLista);
    atualizarResumoConvidados();
}


function atualizarCardConvidado(c) {
    const el = document.querySelector(`.convidado-card[data-convidado-id="${c.id}"]`);
    if (el) el.outerHTML = htmlConvidado(c);
    atualizarResumoConvidados();
}

function alternarMarcaConvidado(id, campo) {
    const c = convidadosLista.find(x => x.id === id);
    if (!c) return;
    c[campo] = !c[campo];
    if (campo === 'jaPagou') c.valorPago = c.jaPagou ? valorAPagarDe(c) : null;
    atualizarCardConvidado(c);
    salvarConvidado(c, campo);
}

function acertarConvidado(id) {
    const c = convidadosLista.find(x => x.id === id);
    if (!c) return;
    c.jaPagou = true;
    c.valorPago = valorAPagarDe(c);
    atualizarCardConvidado(c);
    salvarConvidado(c);
}

// Os envios de um mesmo convidado saem em fila: o último estado marcado na tela é o que fica salvo.
function salvarConvidado(c, campoParaReverter) {
    const churrascoId = churrascoConvidadosAtual.id;
    const anterior = filaSalvarConvidado.get(c.id) || Promise.resolve();
    const atual = anterior.then(async () => {
        try {
            await executarNaFila(() => chamarConvidados(churrascoId, `/${c.id}`, 'PUT', dadosDoConvidado(c)));
        } catch (e) {
            if (campoParaReverter && convidadosLista.includes(c)) {
                c[campoParaReverter] = !c[campoParaReverter];
                atualizarCardConvidado(c);
            } else {
                carregarConvidados();
            }
            showToast(e.message, 'error');
        }
    });
    filaSalvarConvidado.set(c.id, atual);
}

async function removerConvidadosDoServidor(churrascoId, convidados) {
    for (let i = 0; i < convidados.length; i += 10) {
        await Promise.all(convidados.slice(i, i + 10).map(c => chamarConvidados(churrascoId, `/${c.id}`, 'DELETE')));
    }
}

function marcarErroConvidado(campo, mensagem, ancora) {
    limparErroConvidado();
    campo.classList.add('input-erro');
    campo.setAttribute('aria-invalid', 'true');
    campo.setAttribute('aria-describedby', 'erro-convidado');
    const aviso = document.createElement('p');
    aviso.className = 'campo-erro';
    aviso.id = 'erro-convidado';
    aviso.setAttribute('role', 'alert');
    aviso.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">error</span><span></span>';
    aviso.lastElementChild.textContent = mensagem;
    (ancora || campo.closest('.input-field')).appendChild(aviso);
}

function limparErroConvidado() {
    document.getElementById('erro-convidado')?.remove();
    document.querySelectorAll('#convidados-section .input-erro, #convidado-editar-modal .input-erro, #convidado-adicionar-modal .input-erro, #despesa-extra-modal .input-erro, #convidado-valores-modal .input-erro, #pix-modal .input-erro').forEach(el => {
        el.classList.remove('input-erro');
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
    });
}

document.getElementById('convidados-section')?.addEventListener('input', limparErroConvidado);

function nomeValido(texto, campo) {
    const nome = texto.replace(/\s+/g, ' ').trim();
    if (!nome) {
        marcarErroConvidado(campo, 'Informe o nome do convidado.');
        campo.focus();
        return null;
    }
    if (nome.length > LIMITE_NOME_CONVIDADO) {
        marcarErroConvidado(campo, `O nome pode ter no máximo ${LIMITE_NOME_CONVIDADO} caracteres.`);
        campo.focus();
        return null;
    }
    return nome;
}

async function adicionarConvidado() {
    if (adicionandoConvidado) return;
    const churras = churrascoConvidadosAtual;
    const campo = document.getElementById('convidado-novo-nome');
    const nome = nomeValido(campo.value, campo);
    if (!nome) return;
    const tipo = tipoNovoConvidado();
    if (tipo === null) return;
    if (convidadosLista.length >= LIMITE_CONVIDADOS) {
        showToast(`A lista aceita no máximo ${LIMITE_CONVIDADOS} convidados.`, 'error');
        return;
    }

    const botao = document.getElementById('btn-adicionar-convidado');
    adicionandoConvidado = true;
    botao.disabled = true;
    try {
        const marcas = marcasNovoConvidado(tipo);
        const excessos = excessosDoCalculo(convidadosLista, [...convidadosLista, { tipo, ...marcas }]);

        const novo = await executarNaFila(() => chamarConvidados(churras.id, '', 'POST', { nome, tipo, ...marcas }));
        if (novo && churras === churrascoConvidadosAtual) {
            convidadosLista.push(novo);
            fecharAdicionarConvidado();
            renderizarConvidados();
            if (excessos.length) await ajustarCalculoPelaLista(excessos, () => chamarConvidados(churras.id, `/${novo.id}`, 'DELETE'));
        }
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        adicionandoConvidado = false;
        botao.disabled = false;
    }
}

function nomesDoLote(texto) {
    return texto.split(/[\r\n;,]+/)
        .map(linha => linha.replace(/^\s*(?:[-*•–]|\d+\s*[.)–-])\s*/, '').replace(/\s+/g, ' ').trim())
        .filter(Boolean);
}

async function adicionarConvidadosEmLote() {
    if (adicionandoConvidado) return;
    const churras = churrascoConvidadosAtual;
    const campo = document.getElementById('convidado-lote-nomes');
    const nomes = nomesDoLote(campo.value);
    if (nomes.length === 0) {
        marcarErroConvidado(campo, 'Cole pelo menos um nome.', campo.parentElement);
        campo.focus();
        return;
    }
    const comNomeGrande = nomes.find(n => n.length > LIMITE_NOME_CONVIDADO);
    if (comNomeGrande) {
        marcarErroConvidado(campo, `"${comNomeGrande.slice(0, 20)}..." passa de ${LIMITE_NOME_CONVIDADO} caracteres.`, campo.parentElement);
        return;
    }
    const cabem = LIMITE_CONVIDADOS - convidadosLista.length;
    if (nomes.length > cabem) {
        marcarErroConvidado(campo, `A lista aceita no máximo ${LIMITE_CONVIDADOS} convidados (cabem mais ${Math.max(0, cabem)}).`, campo.parentElement);
        return;
    }
    const tipo = tipoNovoConvidado();
    if (tipo === null) return;

    const botao = document.getElementById('btn-adicionar-convidado');
    adicionandoConvidado = true;
    botao.disabled = true;
    try {
        const marcas = marcasNovoConvidado(tipo);
        const excessos = excessosDoCalculo(convidadosLista, [...convidadosLista, ...nomes.map(() => ({ tipo, ...marcas }))]);

        const novos = await executarNaFila(() => chamarConvidados(churras.id, '/lote', 'POST', { nomes, tipo, ...marcas }));
        if (novos && churras === churrascoConvidadosAtual) {
            convidadosLista.push(...novos);
            fecharAdicionarConvidado();
            renderizarConvidados();
            showToast(`${novos.length} ${novos.length === 1 ? 'convidado adicionado' : 'convidados adicionados'}.`);
            if (excessos.length) await ajustarCalculoPelaLista(excessos, () => removerConvidadosDoServidor(churras.id, novos));
        }
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        adicionandoConvidado = false;
        botao.disabled = false;
    }
}

function htmlItensLevaConvidado(selecionadas) {
    const itens = itensDoChurrascoConvidados();
    if (itens.length === 0) return '<p class="convidado-leva-vazio">Esse churrasco não tem itens na lista de compras.</p>';

    let html = '';
    CHECKLIST_CATEGORIAS.forEach((categoria, indice) => {
        const doGrupo = itens.filter(i => i.categoria === indice).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        if (doGrupo.length === 0) return;
        html += `<h5 class="convidado-leva-grupo">${categoria.label}</h5><div class="convidado-pilulas">`;
        doGrupo.forEach(item => {
            const chave = chaveDoItemLista(item);
            html += `<label class="convidado-pilula"><input type="checkbox" class="convidado-leva-check" value="${escapeHtml(chave)}" ${selecionadas.has(chave) ? 'checked' : ''}><span>${escapeHtml(item.nome)}</span></label>`;
        });
        html += '</div>';
    });
    return html;
}

let resolverLevaRepetida = null;

function textoLista(nomes) {
    return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0];
}

function perguntarLevaRepetida(item, quemJaLeva, quemEditando) {
    const plural = quemJaLeva.length > 1;
    document.getElementById('convidados-leva-texto').textContent = `${textoLista(quemJaLeva)} já ${plural ? 'estão levando' : 'está levando'} ${item}.`;
    document.getElementById('convidados-leva-pergunta').textContent = `Deseja que ${quemEditando} leve também?`;
    document.getElementById('convidados-leva-modal').classList.add('active');
    return new Promise(resolve => { resolverLevaRepetida = resolve; });
}

function responderLevaRepetida(querLevar) {
    document.getElementById('convidados-leva-modal').classList.remove('active');
    const resolver = resolverLevaRepetida;
    resolverLevaRepetida = null;
    if (resolver) resolver(querLevar);
}

// Dois levando o mesmo item é permitido (um pode complementar o outro), mas a pessoa confirma antes.
async function aoMudarItemLeva(evento) {
    atualizarContagemLeva();
    const caixa = evento.target;
    if (!caixa.classList.contains('convidado-leva-check') || !caixa.checked) return;

    const outros = convidadosLista.filter(c => c.id !== convidadoEditandoId && c.leva.includes(caixa.value));
    if (outros.length === 0) return;

    const editando = convidadosLista.find(c => c.id === convidadoEditandoId);
    const quer = await perguntarLevaRepetida(caixa.nextElementSibling.textContent, outros.map(c => c.nome), editando?.nome || 'essa pessoa');
    if (!quer) {
        caixa.checked = false;
        atualizarContagemLeva();
    }
}

function atualizarContagemLeva() {
    const n = document.querySelectorAll('#convidado-editar-leva .convidado-leva-check:checked').length;
    document.getElementById('convidado-editar-leva-contagem').textContent = n === 0 ? 'nenhum item' : n === 1 ? '1 item' : `${n} itens`;
}

function abrirEditarConvidado(id) {
    const c = convidadosLista.find(x => x.id === id);
    if (!c) return;
    convidadoEditandoId = id;
    limparErroConvidado();

    const crianca = c.tipo === 2;
    const naoBebe = document.getElementById('convidado-editar-nao-bebe');
    document.getElementById('convidado-editar-nome').value = c.nome;
    document.getElementById('convidado-editar-tipo-selo').textContent = TIPOS_CONVIDADO[c.tipo] ?? 'Convidado';
    naoBebe.checked = crianca || c.naoBebeAlcool;
    naoBebe.disabled = crianca;
    naoBebe.closest('.convidado-opcao').classList.toggle('convidado-opcao-travada', crianca);
    document.getElementById('convidado-editar-nao-come-carne').checked = c.naoComeCarne;
    document.getElementById('convidado-editar-nao-paga').checked = c.naoPaga;
    document.getElementById('convidado-editar-motivo').value = c.motivoNaoPaga || '';
    atualizarMotivoNaoPaga();
    document.getElementById('convidado-editar-leva').innerHTML = htmlItensLevaConvidado(new Set(c.leva));
    atualizarContagemLeva();
    document.getElementById('convidado-editar-modal').classList.add('active');
    document.getElementById('convidado-editar-nome').focus({ preventScroll: true });
}

function atualizarMotivoNaoPaga() {
    document.getElementById('convidado-editar-motivo-campo').hidden = !document.getElementById('convidado-editar-nao-paga').checked;
}

function sugerirMotivoNaoPaga(texto) {
    const campo = document.getElementById('convidado-editar-motivo');
    campo.value = texto;
    campo.focus({ preventScroll: true });
}

function fecharEditarConvidado() {
    convidadoEditandoId = null;
    limparErroConvidado();
    document.getElementById('convidado-editar-modal').classList.remove('active');
}

async function salvarEdicaoConvidado() {
    const c = convidadosLista.find(x => x.id === convidadoEditandoId);
    if (!c) { fecharEditarConvidado(); return; }
    const churras = churrascoConvidadosAtual;
    const nome = nomeValido(document.getElementById('convidado-editar-nome').value, document.getElementById('convidado-editar-nome'));
    if (!nome) return;

    // O tipo não muda aqui (ele define em qual grupo do cálculo a pessoa conta); presença e pagamento ficam nos botões do cartão.
    const dados = {
        nome,
        tipo: c.tipo,
        naoBebeAlcool: c.tipo === 2 || document.getElementById('convidado-editar-nao-bebe').checked,
        naoComeCarne: document.getElementById('convidado-editar-nao-come-carne').checked,
        confirmouPresenca: c.confirmouPresenca,
        jaPagou: c.jaPagou,
        naoPaga: document.getElementById('convidado-editar-nao-paga').checked,
        motivoNaoPaga: document.getElementById('convidado-editar-nao-paga').checked ? document.getElementById('convidado-editar-motivo').value.trim() : null,
        valorPago: c.valorPago ?? null,
        ajuda: c.ajuda || 0,
        leva: Array.from(document.querySelectorAll('#convidado-editar-leva .convidado-leva-check:checked')).map(i => i.value)
    };

    const botao = document.getElementById('btn-salvar-convidado');
    botao.disabled = true;
    try {
        const listaDepois = convidadosLista.map(x => x === c ? { ...x, naoBebeAlcool: dados.naoBebeAlcool, naoComeCarne: dados.naoComeCarne } : x);
        const excessos = excessosDoCalculo(convidadosLista, listaDepois);
        const reducoesPropostas = reducoesDoCalculo(convidadosLista, listaDepois);
        const reducoes = reducoesPropostas.length && await perguntarBaixarCalculo(reducoesPropostas) ? reducoesPropostas : [];
        const dadosAntes = dadosDoConvidado(c);

        const salvo = await executarNaFila(() => chamarConvidados(churras.id, `/${c.id}`, 'PUT', dados));
        if (salvo && convidadosLista.includes(c)) {
            Object.assign(c, salvo);
            renderizarConvidados();
        }
        fecharEditarConvidado();
        if (salvo && (excessos.length || reducoes.length)) await ajustarCalculoPelaLista(excessos, () => chamarConvidados(churras.id, `/${c.id}`, 'PUT', dadosAntes), reducoes);
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        botao.disabled = false;
    }
}

function removerConvidado(id) {
    const indice = convidadosLista.findIndex(c => c.id === id);
    if (indice === -1) return;
    const churras = churrascoConvidadosAtual;
    const [c] = convidadosLista.splice(indice, 1);
    convidadosRemovendo.add(c.id);
    renderizarConvidados();

    const devolver = () => {
        convidadosRemovendo.delete(c.id);
        if (churras !== churrascoConvidadosAtual) return;
        convidadosLista.splice(Math.min(indice, convidadosLista.length), 0, c);
        renderizarConvidados();
    };

    showUndoToast(c.nome, 'removido.', devolver, async () => {
        try {
            await executarNaFila(() => chamarConvidados(churras.id, `/${c.id}`, 'DELETE'));
            convidadosRemovendo.delete(c.id);
        } catch (e) {
            showToast(e.message, 'error');
            devolver();
        }
    });
}

function abrirLimparConvidados() {
    document.getElementById('convidados-limpar-modal').classList.add('active');
}

function fecharLimparConvidados() {
    document.getElementById('convidados-limpar-modal').classList.remove('active');
}

let limpezaPendenteId = null;

function confirmarLimparConvidados() {
    const churras = churrascoConvidadosAtual;
    const anteriores = convidadosLista.slice();
    fecharLimparConvidados();
    if (anteriores.length === 0) return;

    anteriores.forEach(c => convidadosRemovendo.add(c.id));
    convidadosLista = [];
    limpezaPendenteId = churras.id;
    renderizarConvidados();

    const devolver = () => {
        anteriores.forEach(c => convidadosRemovendo.delete(c.id));
        limpezaPendenteId = null;
        if (churras !== churrascoConvidadosAtual) return;
        convidadosLista = anteriores;
        renderizarConvidados();
    };

    showUndoToast('Lista de convidados', 'limpa.', devolver, async () => {
        try {
            await executarNaFila(() => chamarConvidados(churras.id, '', 'DELETE'));
            anteriores.forEach(c => convidadosRemovendo.delete(c.id));
            limpezaPendenteId = null;
        } catch (e) {
            showToast(e.message, 'error');
            devolver();
        }
    }, 8000);
}

document.getElementById('convidado-editar-modal')?.addEventListener('input', limparErroConvidado);
document.getElementById('convidado-adicionar-modal')?.addEventListener('input', limparErroConvidado);

function abrirChecklist(churras, voltarPara = telaAtiva()) {
    telaVoltarChecklist = voltarPara;
    churrascoChecklistAtual = churras;
    document.getElementById('checklist-titulo').innerText = churras.nomeEvento;
    renderizarChecklist();
    navigate('checklist-section');
}

// Item parcial: depois de editar o churrasco a quantidade cresceu e só parte já foi comprada.
function quantidadeCompradaDoItem(item) {
    return item.comprado ? item.quantidade : (item.quantidadeComprada || 0);
}

function ehItemParcial(item) {
    return !item.comprado && (item.quantidadeComprada || 0) > 0 && item.quantidadeComprada < item.quantidade;
}

function pendenteDoItem(item) {
    if (!ehItemParcial(item)) return { quantidade: item.quantidade, valor: item.valorAproximado };
    const quantidade = item.quantidade - item.quantidadeComprada;
    return { quantidade, valor: item.quantidade > 0 ? item.valorAproximado * (quantidade / item.quantidade) : 0 };
}

function valorCompradoDoItem(item) {
    return item.quantidade > 0 ? item.valorAproximado * (quantidadeCompradaDoItem(item) / item.quantidade) : 0;
}

function definirCompradoLocal(item, comprado) {
    item.comprado = comprado;
    item.quantidadeComprada = comprado ? item.quantidade : 0;
}

// Embalagem trocada na edição (500ml -> 2L) pode deixar uma fração pendente; kg já mostra casas decimais.
function numeroQuantidadeItem(item, quantidade) {
    if (item.unidadeMedida === 'kg' || Number.isInteger(quantidade)) return formatarQuantidade(quantidade, item.unidadeMedida);
    return String(Math.round(quantidade * 100) / 100);
}

function textoQuantidadeItem(item, quantidade) {
    return `${numeroQuantidadeItem(item, quantidade)} ${formatarUnidade(quantidade, item.unidadeMedida)}`;
}

function renderizarChecklist() {
    const churras = churrascoChecklistAtual;
    const container = document.getElementById('checklist-grupos');
    if (!churras || !container) return;

    const grupos = {};
    (churras.listaDeCompras || []).forEach(item => {
        const categoria = CHECKLIST_CATEGORIAS[item.categoria] ?? CHECKLIST_CATEGORIAS.find(c => c.classe === 'outros');
        (grupos[categoria.label] = grupos[categoria.label] || []).push(item);
    });

    let html = '';
    CHECKLIST_CATEGORIAS.forEach(categoria => {
        const itensGrupo = grupos[categoria.label];
        if (!itensGrupo || itensGrupo.length === 0) return;

        const compradosGrupo = itensGrupo.filter(i => i.comprado).length;
        const todosComprados = compradosGrupo === itensGrupo.length;
        html += `
            <h4 class="checklist-grupo-titulo checklist-grupo-${categoria.classe}">
                <span class="checklist-grupo-titulo-texto">
                    <input type="checkbox" class="checklist-grupo-checkbox" id="checklist-grupo-check-${categoria.classe}" ${todosComprados ? 'checked' : ''} onchange="alternarGrupoInteiro('${categoria.classe}', this.checked)">
                    ${categoria.label}
                </span>
                <span class="checklist-grupo-progresso" id="checklist-grupo-progresso-${categoria.classe}">${compradosGrupo} de ${itensGrupo.length}</span>
            </h4>
        `;
        itensGrupo.forEach(item => {
            const pendente = pendenteDoItem(item);
            html += `
                <div class="item-row${item.comprado ? ' item-comprado' : ''}${ehItemParcial(item) ? ' item-row-parcial' : ''}" data-item-id="${item.id}">
                    <input type="checkbox" class="item-row-checkbox" id="item-comprado-${item.id}"
                        ${item.comprado ? 'checked' : ''} onchange="alternarItemComprado('${item.id}', this.checked)">
                    <span class="item-row-nome">${escapeHtml(item.nome)} <b>(${textoQuantidadeItem(item, pendente.quantidade)})</b></span>
                    <span id="checklist-item-preco-${item.id}">R$\u00A0${formatarMoeda(pendente.valor)}</span>
                    <span class="item-row-acoes">
                        ${htmlBotoesAjusteItem(item, true)}
                        <button type="button" class="icon-btn checklist-remover-btn" title="Remover item" aria-label="Remover ${escapeAttr(item.nome)}"
                            onclick="abrirRemoverItem('${item.id}', '${escapeAttr(item.nome)}')">
                            <span class="material-symbols-outlined">delete</span>
                        </button>
                    </span>
                    ${ehItemParcial(item) ? `<small class="item-parcial">Total ${textoQuantidadeItem(item, item.quantidade)} · você já comprou ${textoQuantidadeItem(item, item.quantidadeComprada)}</small>` : ''}
                </div>
            `;
        });
    });

    container.innerHTML = html;
    atualizarChecklistResumo();
}

let timerRecarregarHistorico = null;
function agendarRecarregarHistorico() {
    clearTimeout(timerRecarregarHistorico);
    timerRecarregarHistorico = setTimeout(() => carregarHistorico(), 1500);
}

async function alternarItemComprado(itemId, comprado) {
    const item = churrascoChecklistAtual?.listaDeCompras?.find(i => i.id === itemId);
    if (!item) return;

    const anterior = { comprado: item.comprado, quantidadeComprada: item.quantidadeComprada };
    const eraParcial = ehItemParcial(item);
    definirCompradoLocal(item, comprado);
    if (eraParcial) renderizarChecklist();
    else {
        aplicarEstiloItemComprado(itemId, comprado);
        atualizarChecklistResumo();
    }

    try {
        const res = await fetch(`/api/churrasco/item/${itemId}/comprado`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ comprado })
        });
        if (!res.ok) throw new Error('Falha ao salvar');
        agendarRecarregarHistorico();
    } catch (e) {
        item.comprado = anterior.comprado;
        item.quantidadeComprada = anterior.quantidadeComprada;
        if (eraParcial) renderizarChecklist();
        else {
            aplicarEstiloItemComprado(itemId, anterior.comprado);
            atualizarChecklistResumo();
        }
        showToast('Não consegui salvar. Tente marcar de novo.', 'error');
    }
}

async function alternarTodosItens() {
    const churras = churrascoChecklistAtual;
    const itens = churras?.listaDeCompras || [];
    if (itens.length === 0) return;

    const novoEstado = !itens.every(i => i.comprado);
    const estadoAnterior = itens.map(i => ({ comprado: i.comprado, quantidadeComprada: i.quantidadeComprada }));

    itens.forEach(i => definirCompradoLocal(i, novoEstado));
    renderizarChecklist();

    const resultados = await Promise.all(itens.map(item =>
        fetch(`/api/churrasco/item/${item.id}/comprado`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ comprado: novoEstado })
        }).then(res => res.ok).catch(() => false)
    ));

    const falhas = resultados.filter(ok => !ok).length;
    if (falhas > 0) {
        itens.forEach((item, indice) => {
            if (!resultados[indice]) {
                item.comprado = estadoAnterior[indice].comprado;
                item.quantidadeComprada = estadoAnterior[indice].quantidadeComprada;
            }
        });
        renderizarChecklist();
        showToast(
            falhas === 1 ? '1 item não foi salvo. Tente marcar de novo.' : `${falhas} itens não foram salvos. Tente marcar de novo.`,
            'error'
        );
    }
    agendarRecarregarHistorico();
}

function abrirExportacaoChecklist() {
    const churras = churrascoChecklistAtual;
    const itens = churras?.listaDeCompras || [];
    if (!churras || itens.length === 0) return;

    const itensOrdenados = ordenarItensPorCategoria(itens);

    const comprados = itensOrdenados.filter(i => i.comprado);
    const faltando = itensOrdenados.filter(i => !i.comprado);

    const formatarLinhaItem = (item, quantidade = item.quantidade, valor = item.valorAproximado) => {
        const uni = formatarUnidade(quantidade, item.unidadeMedida);
        const qtd = numeroQuantidadeItem(item, quantidade).replace('.', ',');
        return `- ${item.nome} (${qtd}${uni === 'kg' ? 'kg' : ' ' + uni}) : R$ ${formatarMoeda(valor)}`;
    };
    const formatarLinhaFalta = item => {
        const pendente = pendenteDoItem(item);
        const jaComprado = ehItemParcial(item) ? ` (já comprou ${textoQuantidadeItem(item, item.quantidadeComprada).replace('.', ',')})` : '';
        return formatarLinhaItem(item, pendente.quantidade, pendente.valor) + jaComprado;
    };

    const totalEstimado = itens.reduce((soma, i) => soma + i.valorAproximado, 0);
    const totalComprado = itens.reduce((soma, i) => soma + valorCompradoDoItem(i), 0);
    const totalFalta = totalEstimado - totalComprado;

    let texto = `🛒 ${churras.nomeEvento} — Lista de Compras 🛒\n\n`;

    if (faltando.length > 0) {
        texto += `🔲 FALTA COMPRAR (${faltando.length}):\n`;
        texto += faltando.map(formatarLinhaFalta).join('\n') + '\n\n';
    } else {
        texto += `🎉 Já foi comprado tudo! 🎉\n\n`;
    }

    if (comprados.length > 0) {
        texto += `✅ JÁ COMPRADO (${comprados.length}):\n`;
        texto += comprados.map(i => formatarLinhaItem(i)).join('\n') + '\n\n';
    }

    texto += `💰 Total estimado: R$ ${formatarMoeda(totalEstimado)}\n`;
    texto += `✅ Já gasto: R$ ${formatarMoeda(totalComprado)}\n`;
    texto += `🔲 Falta gastar: R$ ${formatarMoeda(totalFalta)}`;

    document.getElementById('export-modal-titulo').textContent = 'Exportar lista de compras';
    document.getElementById('export-modal-descricao').textContent = 'Copie o texto abaixo para mandar no grupo do WhatsApp:';
    atualizarBotoesAgenda(false);
    document.getElementById('export-textarea').value = texto;
    document.getElementById('export-modal').classList.add('active');
}

async function alternarGrupoInteiro(categoriaClasse, marcar) {
    const churras = churrascoChecklistAtual;
    const itens = (churras?.listaDeCompras || []).filter(item => {
        const categoria = CHECKLIST_CATEGORIAS[item.categoria] ?? CHECKLIST_CATEGORIAS.find(c => c.classe === 'outros');
        return categoria.classe === categoriaClasse;
    });
    if (itens.length === 0) return;

    const estadoAnterior = itens.map(i => ({ comprado: i.comprado, quantidadeComprada: i.quantidadeComprada }));
    itens.forEach(i => definirCompradoLocal(i, marcar));
    renderizarChecklist();

    const resultados = await Promise.all(itens.map(item =>
        fetch(`/api/churrasco/item/${item.id}/comprado`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ comprado: marcar })
        }).then(res => res.ok).catch(() => false)
    ));

    const falhas = resultados.filter(ok => !ok).length;
    if (falhas > 0) {
        itens.forEach((item, indice) => {
            if (!resultados[indice]) {
                item.comprado = estadoAnterior[indice].comprado;
                item.quantidadeComprada = estadoAnterior[indice].quantidadeComprada;
            }
        });
        renderizarChecklist();
        showToast(
            falhas === 1 ? '1 item não foi salvo. Tente marcar de novo.' : `${falhas} itens não foram salvos. Tente marcar de novo.`,
            'error'
        );
    }
    agendarRecarregarHistorico();
}

function aplicarEstiloItemComprado(itemId, comprado) {
    const row = document.querySelector(`.item-row[data-item-id="${itemId}"]`);
    if (row) row.classList.toggle('item-comprado', comprado);

    const checkbox = document.getElementById(`item-comprado-${itemId}`);
    if (checkbox) checkbox.checked = comprado;
}

let itemParaRemoverId = null;

function abrirRemoverItem(itemId, nomeItem) {
    itemParaRemoverId = itemId;
    document.getElementById('confirm-remover-item-nome').innerText = nomeItem;
    document.getElementById('confirm-remover-item-modal').classList.add('active');
}

function fecharRemoverItem() {
    itemParaRemoverId = null;
    document.getElementById('confirm-remover-item-modal').classList.remove('active');
}

function confirmarRemoverItem() {
    if (!itemParaRemoverId) return;
    const itemId = itemParaRemoverId;
    const nomeItem = document.getElementById('confirm-remover-item-nome').innerText;

    const churras = churrascoChecklistAtual;
    if (!churras) { fecharRemoverItem(); return; }
    const indiceOriginal = (churras.listaDeCompras || []).findIndex(i => i.id === itemId);
    if (indiceOriginal === -1) { fecharRemoverItem(); return; }
    const [item] = churras.listaDeCompras.splice(indiceOriginal, 1);
    renderizarChecklist();

    fecharRemoverItem();

    showUndoToast(
        nomeItem, 'removido.',
        () => {
            churras.listaDeCompras.splice(indiceOriginal, 0, item);
            renderizarChecklist();
        },
        async () => {
            try {
                const res = await fetch(`/api/churrasco/item/${itemId}`, {
                    method: 'DELETE',
                    headers: { 'Authorization': `Bearer ${currentToken}` }
                });

                if (!res.ok) {
                    const erroApi = await res.json().catch(() => null);
                    showToast(erroApi?.mensagem || 'Não consegui remover o item. Tente de novo.', 'error');
                    churras.listaDeCompras.splice(indiceOriginal, 0, item);
                    renderizarChecklist();
                    return;
                }
                carregarHistorico();
            } catch (e) {
                showToast('Não consegui remover o item. Tente de novo.', 'error');
                churras.listaDeCompras.splice(indiceOriginal, 0, item);
                renderizarChecklist();
            }
        }
    );
}

function atualizarChecklistResumo() {
    const churras = churrascoChecklistAtual;
    if (!churras) return;

    renderizarResumoCarnes('checklist-resumo-carnes', churras);

    const itens = churras.listaDeCompras || [];
    const comprados = itens.filter(i => i.comprado);
    const totalEstimado = itens.reduce((soma, i) => soma + i.valorAproximado, 0);
    const totalComprado = itens.reduce((soma, i) => soma + valorCompradoDoItem(i), 0);

    const contador = document.getElementById('checklist-contador');
    if (contador) contador.textContent = itens.length > 0 ? `${comprados.length} de ${itens.length} comprados` : '';

    const barra = document.getElementById('checklist-progress-fill');
    if (barra) barra.style.width = itens.length > 0 ? `${(comprados.length / itens.length) * 100}%` : '0%';

    const estimadoEl = document.getElementById('checklist-total-estimado');
    if (estimadoEl) estimadoEl.textContent = `R$\u00A0${formatarMoeda(totalEstimado)}`;

    const compradoEl = document.getElementById('checklist-total-comprado');
    if (compradoEl) compradoEl.textContent = `R$\u00A0${formatarMoeda(totalComprado)}`;

    const restanteEl = document.getElementById('checklist-total-restante');
    if (restanteEl) restanteEl.textContent = `R$\u00A0${formatarMoeda(totalEstimado - totalComprado)}`;

    const btnMarcarTodos = document.getElementById('btn-marcar-todos');
    if (btnMarcarTodos) {
        btnMarcarTodos.textContent = itens.length > 0 && comprados.length === itens.length ? 'Desmarcar tudo' : 'Marcar tudo';
    }

    const grupos = {};
    itens.forEach(item => {
        const categoria = CHECKLIST_CATEGORIAS[item.categoria] ?? CHECKLIST_CATEGORIAS.find(c => c.classe === 'outros');
        (grupos[categoria.classe] = grupos[categoria.classe] || []).push(item);
    });
    CHECKLIST_CATEGORIAS.forEach(categoria => {
        const itensGrupo = grupos[categoria.classe] || [];

        const progressoGrupo = document.getElementById(`checklist-grupo-progresso-${categoria.classe}`);
        if (progressoGrupo) progressoGrupo.textContent = `${itensGrupo.filter(i => i.comprado).length} de ${itensGrupo.length}`;

        const checkboxGrupo = document.getElementById(`checklist-grupo-check-${categoria.classe}`);
        if (checkboxGrupo) checkboxGrupo.checked = itensGrupo.length > 0 && itensGrupo.every(i => i.comprado);
    });
}

// Bebidas alcoólicas hoje (Business/Enums/Bebida.cs) -- Cerveja Sem Álcool fica de fora de
// propósito. Atualizar se um novo tipo alcoólico for adicionado.
const NOMES_BEBIDA_ALCOOLICA = ['Cerveja', 'Vinho', 'Ice', 'Chopp', 'Beats'];

// Os produtos genéricos alcoólicos chegam marcados pelo servidor (bebidaAlcoolica); os fixos são reconhecidos pelo nome.
function ehBebidaAlcoolica(item) {
    return item.bebidaAlcoolica === true || NOMES_BEBIDA_ALCOOLICA.includes(item.nome);
}

let churrascoDivisaoAtual = null;
let telaVoltarDivisao = 'history-section';
let convidadosListaPronta = false;

const reais = valor => `R$ ${formatarMoeda(valor)}`;

// Quem paga cada parte: carne só quem paga e come carne; álcool só quem paga e bebe; o resto, todo mundo que paga.
function calcularDivisao(churras, nomeados = []) {
    const c = churras.convidados;
    const naoPagam = { homens: 0, mulheres: 0, criancas: 0 };
    const foraDaConta = { naoBebem: 0, naoComem: 0 };
    nomeados.forEach(g => {
        const fora = g.naoPaga || (g.tipo === 2 && !churras.cobrarCriancas);
        if (g.naoPaga) naoPagam[g.tipo === 2 ? 'criancas' : g.tipo === 1 ? 'mulheres' : 'homens']++;
        if (!fora) return;
        if (g.tipo !== 2 && g.naoBebeAlcool) foraDaConta.naoBebem++;
        if (g.naoComeCarne) foraDaConta.naoComem++;
    });
    const paga = campo => Math.max(0, (c[campo] || 0) - naoPagam[campo]);

    const homens = paga('homens');
    const mulheres = paga('mulheres');
    const criancasPagantes = churras.cobrarCriancas ? paga('criancas') : 0;
    const pagantes = homens + mulheres + criancasPagantes;
    const adultosPagantes = homens + mulheres;
    const bebedores = adultosPagantes - Math.min(adultosPagantes, Math.max(0, (c.naoBebemAlcool || 0) - foraDaConta.naoBebem));
    const vegetarianos = Math.min(pagantes, Math.max(0, (c.naoComemCarne || 0) - foraDaConta.naoComem));
    const comemCarne = pagantes - vegetarianos;

    const itens = churras.listaDeCompras || [];
    const somar = lista => lista.reduce((soma, item) => soma + item.valorAproximado, 0);
    const valorTotal = somar(itens);
    const ajudaTotal = nomeados.reduce((soma, g) => soma + (g.ajuda || 0), 0);
    const fator = valorTotal > 0 ? Math.max(0, valorTotal - ajudaTotal) / valorTotal : 1;
    const valorCarne = somar(itens.filter(i => CATEGORIAS_CARNE.includes(i.categoria))) * fator;
    const valorAlcool = somar(itens.filter(ehBebidaAlcoolica)) * fator;
    const resto = valorTotal * fator - valorCarne - valorAlcool;

    const carneSoParaQuemCome = valorCarne > 0 && comemCarne > 0 && vegetarianos > 0;
    const alcoolSoParaQuemBebe = valorAlcool > 0 && bebedores > 0 && bebedores < pagantes;
    const base = pagantes > 0 ? resto / pagantes : 0;
    const parteCarne = valorCarne / (comemCarne > 0 ? comemCarne : pagantes || 1);
    const parteAlcool = valorAlcool / (bebedores > 0 ? bebedores : pagantes || 1);

    const valorPara = ({ bebe, come }) => base
        + (come || !carneSoParaQuemCome ? parteCarne : 0)
        + (bebe || !alcoolSoParaQuemBebe ? parteAlcool : 0);

    return {
        pagantes,
        bebedores,
        comemCarne,
        vegetarianos,
        valorTotal,
        ajudaTotal,
        valorMedio: pagantes > 0 ? Math.max(0, valorTotal - ajudaTotal) / pagantes : 0,
        criancasFora: churras.cobrarCriancas ? 0 : (c.criancas || 0),
        convidadosNaoPagam: nomeados.filter(g => g.naoPaga).length,
        carneSoParaQuemCome,
        alcoolSoParaQuemBebe,
        valorPara
    };
}

function perfisDaDivisao(d) {
    const perfis = [];
    (d.alcoolSoParaQuemBebe ? [true, false] : [true]).forEach(bebe => {
        (d.carneSoParaQuemCome ? [true, false] : [true]).forEach(come => {
            const partes = [];
            if (d.alcoolSoParaQuemBebe) partes.push(bebe ? 'bebe' : 'não bebe');
            if (d.carneSoParaQuemCome) partes.push(come ? 'come carne' : 'não come carne');
            const rotulo = partes.length > 0 ? partes.join(' e ') : 'Cada pessoa';
            perfis.push({ bebe, come, rotulo: rotulo.charAt(0).toUpperCase() + rotulo.slice(1), valor: d.valorPara({ bebe, come }) });
        });
    });
    return perfis;
}

// Quanto cada convidado nomeado paga (null = não entra na conta), conforme as marcas dele; "devido" soma a ajuda que ele quis dar.
function valorDoConvidado(d, g, churras) {
    const ajuda = g.ajuda || 0;
    if (g.naoPaga) return { valor: null, motivo: g.motivoNaoPaga ? `não paga · ${g.motivoNaoPaga}` : 'não paga', devido: ajuda };
    if (g.tipo === 2 && !churras.cobrarCriancas) return { valor: null, motivo: 'criança · não paga, fora da conta', devido: ajuda };
    const valor = d.valorPara({ bebe: g.tipo !== 2 && !g.naoBebeAlcool, come: !g.naoComeCarne });
    return { valor, motivo: '', devido: valor + ajuda };
}

const emCentavos = valor => Math.round(valor * 100);
const emReais = centavos => centavos / 100;

// O que o convidado já entregou: o valor guardado, ou (marcado antes do valor existir) o que ele devia.
function valorRecebidoDe(g, devido) {
    return g.jaPagou ? (g.valorPago ?? devido) : 0;
}

function situacaoDoPagamento(g, devido) {
    if (!g.jaPagou) return null;
    const pago = g.valorPago ?? devido;
    const diferenca = emCentavos(devido) - emCentavos(pago);
    if (diferenca > 0) return { classe: 'falta', texto: `Pagou ${reais(pago)} · falta ${reais(emReais(diferenca))}`, acertar: true };
    if (diferenca < 0) return { classe: 'extra', texto: `Pagou ${reais(pago)} · ${reais(emReais(-diferenca))} a mais`, acertar: true };
    return { classe: 'ok', texto: `Pagou ${reais(pago)}`, acertar: false };
}

// Quanto o convidado deve agora (nulo se o churrasco não divide a conta); é o valor que fica guardado ao marcar "Pagou".
function valorAPagarDe(g) {
    const churras = churrascoConvidadosAtual;
    if (!churras || churras.dividirConta !== true) return null;
    const { devido } = valorDoConvidado(calcularDivisao(churras, convidadosLista), g, churras);
    return devido > 0.004 ? emReais(emCentavos(devido)) : null;
}

// Convidado marcado como pago antes do valor ser guardado: guarda o que ele devia na primeira vez que a Divisão abre.
function congelarPagosAntigos(churras, d) {
    if (!convidadosListaPronta) return;
    convidadosLista.forEach(g => {
        if (!g.jaPagou || g.valorPago != null) return;
        const { devido } = valorDoConvidado(d, g, churras);
        if (devido <= 0.004) return;
        g.valorPago = emReais(emCentavos(devido));
        salvarConvidado(g);
    });
}

async function convidadosParaDivisao(churrascoId) {
    try {
        return (await chamarConvidados(churrascoId, '')) || [];
    } catch (e) {
        return [];
    }
}

function abrirDivisao(churras, voltarPara = telaAtiva()) {
    telaVoltarDivisao = voltarPara;
    churrascoDivisaoAtual = churras;
    churrascoConvidadosAtual = churras;
    const emCache = convidadosEmCache(churras.id);
    convidadosLista = emCache || [];
    convidadosListaPronta = !!emCache;
    document.getElementById('divisao-titulo').innerText = churras.nomeEvento;
    renderizarDivisao();
    navigate('divisao-section');
    carregarConvidados();
    if (!pixPadrao || pixPadrao.falhou) {
        carregarPixPadrao()
            .catch(() => { pixPadrao = { chave: null, tipo: null, falhou: true }; })
            .then(() => { if (churrascoDivisaoAtual === churras && telaAtiva() === 'divisao-section') renderizarDivisao(); });
    }
}

async function salvarDivisao(alteracoes) {
    const churras = churrascoDivisaoAtual;
    const anterior = { dividirConta: churras.dividirConta ?? null, cobrarCriancas: !!churras.cobrarCriancas };
    const novo = { ...anterior, ...alteracoes };
    atualizarChurrascoNaMemoria({ id: churras.id, ...novo });
    renderizarDivisao();
    try {
        await chamarApiChurrasco(`/${churras.id}/divisao`, 'PUT', novo);
    } catch (e) {
        atualizarChurrascoNaMemoria({ id: churras.id, ...anterior });
        renderizarDivisao();
        showToast(e.message, 'error');
    }
}

function definirDividirConta(dividir) {
    salvarDivisao({ dividirConta: dividir });
}

function definirCobrarCriancas(cobrar) {
    salvarDivisao({ cobrarCriancas: cobrar });
}

function htmlCriancasDivisao(churras) {
    const n = churras.convidados.criancas || 0;
    if (n === 0) return '';
    const cobrar = !!churras.cobrarCriancas;
    const quantas = n === 1 ? '1 criança' : `${n} crianças`;
    return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo" id="divisao-criancas-rotulo">Crianças</span>
            <div class="segmentado" role="radiogroup" aria-labelledby="divisao-criancas-rotulo">
                <label><input type="radio" name="divisao-criancas" value="0" ${cobrar ? '' : 'checked'} onchange="definirCobrarCriancas(false)"><span>Não pagam</span></label>
                <label><input type="radio" name="divisao-criancas" value="1" ${cobrar ? 'checked' : ''} onchange="definirCobrarCriancas(true)"><span>Pagam</span></label>
            </div>
            <p class="divisao-nota">${cobrar
                ? `${quantas} ${n === 1 ? 'entra' : 'entram'} na divisão, sem a parte da bebida alcoólica.`
                : `${quantas} ${n === 1 ? 'não entra' : 'não entram'} na conta: ${n === 1 ? 'não paga' : 'não pagam'} nada.`}</p>
        </div>
    `;
}

function htmlPerguntaDivisao(churras) {
    return `
        <div class="material-card section-card divisao-pergunta">
            <h3 class="card-title">Como vai ser o pagamento?</h3>
            <p class="divisao-nota">Divida o total do churrasco entre quem vai pagar ou deixe tudo por sua conta.</p>
            ${htmlCriancasDivisao(churras)}
            <div class="divisao-botoes">
                <button type="button" class="btn primary-btn" onclick="definirDividirConta(true)">Dividir entre os convidados</button>
                <button type="button" class="btn secondary-btn" onclick="definirDividirConta(false)">Vou pagar sozinho</button>
            </div>
        </div>
    `;
}

function htmlModoDivisao(churras) {
    const dividindo = churras.dividirConta !== false;
    return `
        <div class="divisao-modo">
            <div class="segmentado" role="radiogroup" aria-label="Como vai ser o pagamento">
                <label><input type="radio" name="divisao-modo" ${dividindo ? 'checked' : ''} onchange="definirDividirConta(true)"><span>Dividir a conta</span></label>
                <label><input type="radio" name="divisao-modo" ${dividindo ? '' : 'checked'} onchange="definirDividirConta(false)"><span>Pagar sozinho</span></label>
            </div>
        </div>
    `;
}

function htmlTagsPerfil(perfil, d) {
    const tags = [];
    if (d.alcoolSoParaQuemBebe) tags.push(perfil.bebe ? ['', 'local_bar', 'Bebe'] : ['alcool', 'no_drinks', 'Não bebe']);
    if (d.carneSoParaQuemCome) tags.push(perfil.come ? ['', 'kebab_dining', 'Come carne'] : ['carne', 'grass', 'Sem carne']);
    if (tags.length === 0) return '<span class="convidado-tag">Cada pessoa</span>';
    return tags.map(([classe, icone, texto]) =>
        `<span class="convidado-tag${classe ? ` convidado-tag-${classe}` : ''}"><span class="material-symbols-outlined" aria-hidden="true">${icone}</span>${texto}</span>`).join('');
}

function htmlPerfisDivisao(d, perfis) {
    if (d.pagantes === 0) return '<p class="divisao-nota">Ninguém está marcado para pagar.</p>';
    const efetiva = chaveEfetivaDoChurrasco(churrascoDivisaoAtual);
    return `<div class="divisao-perfis">${perfis.map(p => `
        <div class="divisao-perfil-card">
            <div class="divisao-perfil-tags">${htmlTagsPerfil(p, d)}</div>
            <strong class="divisao-perfil-valor">${reais(p.valor)}</strong>
            <span class="divisao-perfil-sub">por pessoa</span>
            ${efetiva ? `<button type="button" class="convidado-marca divisao-perfil-qr" onclick="abrirQrPerfil('${p.bebe ? 1 : 0}${p.come ? 1 : 0}')" aria-label="QR Code do Pix: ${escapeHtml(p.rotulo)}">
                <span class="material-symbols-outlined" aria-hidden="true">qr_code_2</span> QR Code
            </button>` : ''}
        </div>`).join('')}</div>`;
}

function subtituloConvidadoDivisao(c, motivo) {
    const partes = [];
    if (motivo) partes.push(motivo.charAt(0).toUpperCase() + motivo.slice(1));
    else {
        partes.push(TIPOS_CONVIDADO[c.tipo] ?? 'Convidado');
        if (c.naoBebeAlcool && c.tipo !== 2) partes.push('não bebe');
        if (c.naoComeCarne) partes.push('não come carne');
    }
    if (c.ajuda > 0) partes.push(`ajuda ${reais(c.ajuda)}`);
    return partes.join(' · ');
}

function htmlLinhaConvidadoDivisao(c, d, churras) {
    const { motivo, devido } = valorDoConvidado(d, c, churras);
    const participa = devido > 0.004;
    const situacao = participa ? situacaoDoPagamento(c, devido) : null;
    const cobravel = participa && emCentavos(devido) - emCentavos(valorRecebidoDe(c, devido)) > 0 && chaveEfetivaDoChurrasco(churras);
    return `
        <div class="divisao-pessoa${situacao ? ' pago' : ''}">
            <div class="divisao-pessoa-topo">
                <div class="divisao-pessoa-info">
                    <span class="divisao-pessoa-nome">${escapeHtml(c.nome)}</span>
                    <span class="divisao-pessoa-sub">${escapeHtml(subtituloConvidadoDivisao(c, motivo))}</span>
                </div>
                ${participa ? `<strong class="divisao-pessoa-valor">${reais(devido)}</strong>` : ''}
            </div>
            ${situacao ? `
            <div class="divisao-pessoa-status ${situacao.classe}">
                <span>${situacao.texto}</span>
                ${situacao.acertar ? `<button type="button" class="divisao-acertar" onclick="acertarConvidado('${c.id}')">Acertar</button>` : ''}
            </div>` : ''}
            <div class="divisao-pessoa-acoes">
                ${participa ? htmlMarcaConvidado(c, 'jaPagou', 'attach_money', 'Pagou') : ''}
                ${cobravel ? htmlBotaoCobrar(c) : ''}
                <button type="button" class="convidado-marca" onclick="abrirValoresConvidado('${c.id}')" aria-label="Ajustar valores de ${escapeHtml(c.nome)}">
                    <span class="material-symbols-outlined" aria-hidden="true">edit</span> Valores
                </button>
            </div>
        </div>
    `;
}

// Diz quem ajudou e quanto, e que isso já saiu do total antes da divisão.
function htmlNotaAjuda() {
    const ajudantes = convidadosLista.filter(g => g.ajuda > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (ajudantes.length === 0) return '';
    const total = ajudantes.reduce((soma, g) => soma + g.ajuda, 0);
    const texto = ajudantes.length === 1
        ? `${ajudantes[0].nome} ajudou com ${reais(ajudantes[0].ajuda)}, descontado do total antes de dividir.`
        : `Ajudaram: ${ajudantes.map(g => `${g.nome} (${reais(g.ajuda)})`).join(', ')}. Total de ${reais(total)} descontado antes de dividir.`;
    return `<p class="divisao-nota">${escapeHtml(texto)}</p>`;
}

function htmlQuemJaPagou(churras, d) {
    if (!convidadosListaPronta) return '<div class="empty-state">Carregando convidados...</div>';
    if (convidadosLista.length === 0) {
        return `<p class="divisao-nota">Adicione os convidados na aba Convidados para ver quanto cada um paga e marcar quem já pagou.</p>
            <button type="button" class="btn secondary-btn" onclick="irParaAba('convidados')">Ir para Convidados</button>`;
    }
    const ordenados = [...convidadosLista].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const devidoDe = g => valorDoConvidado(d, g, churras).devido;
    const quemPaga = ordenados.filter(g => devidoDe(g) > 0.004);
    const recebido = quemPaga.reduce((soma, g) => soma + valorRecebidoDe(g, devidoDe(g)), 0);
    const quitados = quemPaga.filter(g => situacaoDoPagamento(g, devidoDe(g))?.classe === 'ok');
    const aAcertar = quemPaga.filter(g => situacaoDoPagamento(g, devidoDe(g))?.acertar).length;
    const percentual = d.valorTotal > 0 ? Math.min(100, Math.round((recebido / d.valorTotal) * 100)) : 0;
    const semNome = Math.max(0, d.pagantes - ordenados.filter(g => valorDoConvidado(d, g, churras).valor !== null).length);
    const valorSemNome = Math.max(0, d.valorTotal - quemPaga.reduce((soma, g) => soma + devidoDe(g), 0));
    const avisoSemNome = semNome === 0 ? '' : `
            <span class="divisao-recebido-aviso"><span class="material-symbols-outlined" aria-hidden="true">info</span>
                ${semNome === 1 ? '1 pessoa que paga não está' : `${semNome} pessoas que pagam não estão`} na lista de convidados, mas
                ${semNome === 1 ? 'entra' : 'entram'} no cálculo (${reais(valorSemNome)} no total). Por isso o valor só fecha quando
                ${semNome === 1 ? 'ela' : 'elas'} pagar${semNome === 1 ? '' : 'em'}.</span>`;
    const acertos = aAcertar === 0 ? '' : ` · ${aAcertar} ${aAcertar === 1 ? 'com valor a acertar' : 'com valores a acertar'}`;
    return `
        <div class="divisao-recebido">
            <div class="divisao-recebido-linha">
                <span>Você já recebeu</span>
                <span><strong>${reais(recebido)}</strong> <small>de ${reais(d.valorTotal)}</small></span>
            </div>
            <div class="checklist-progress-bar"><div class="checklist-progress-fill" style="width: ${percentual}%"></div></div>
            <span class="divisao-recebido-contagem">${quitados.length} de ${quemPaga.length} ${quemPaga.length === 1 ? 'pessoa da lista pagou' : 'pessoas da lista pagaram'}${acertos}</span>${avisoSemNome}
        </div>
        ${ordenados.map(g => htmlLinhaConvidadoDivisao(g, d, churras)).join('')}
    `;
}

function renderizarDivisao() {
    const churras = churrascoDivisaoAtual;
    const conteudo = document.getElementById('divisao-conteudo');
    if (!churras || !conteudo) return;

    if (churras.dividirConta === null || churras.dividirConta === undefined) {
        conteudo.innerHTML = htmlPerguntaDivisao(churras);
        return;
    }

    if (churras.dividirConta === false) {
        conteudo.innerHTML = `
            ${htmlModoDivisao(churras)}
            <div class="material-card section-card divisao-sozinho">
                <h3 class="card-title">Você paga sozinho</h3>
                <div class="divisao-total-sozinho">${reais(churras.listaDeCompras.reduce((soma, i) => soma + i.valorAproximado, 0))}</div>
                <p class="divisao-nota">Total estimado do churrasco. Nenhuma divisão é feita.</p>
            </div>
            ${htmlDespesasExtras(churras)}
        `;
        return;
    }

    const d = calcularDivisao(churras, convidadosListaPronta ? convidadosLista : []);
    congelarPagosAntigos(churras, d);
    conteudo.innerHTML = `
        ${htmlModoDivisao(churras)}

        <div class="divisao-resumo">
            <div class="convidados-stat">
                <div class="convidados-stat-valor">${reais(d.valorTotal)}</div>
                <div class="convidados-stat-rotulo">Total do churrasco</div>
            </div>
            <div class="convidados-stat">
                <div class="convidados-stat-valor">${d.pagantes} <small>${d.pagantes === 1 ? 'pessoa' : 'pessoas'}</small></div>
                <div class="convidados-stat-rotulo">Dividem a conta</div>
            </div>
        </div>

        ${htmlCriancasDivisao(churras)}

        ${htmlDespesasExtras(churras)}

        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Quanto cada um paga</span>
            ${htmlPerfisDivisao(d, perfisDaDivisao(d))}
            ${htmlNotaAjuda()}
        </div>

        ${htmlPixDivisao(churras)}

        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Quem já pagou</span>
            ${htmlQuemJaPagou(churras, d)}
        </div>
    `;
}

const ROTULO_TIPO_PIX = { cpf: 'CPF', cnpj: 'CNPJ', telefone: 'Telefone', email: 'E-mail', aleatoria: 'Chave aleatória' };
const MENSAGEM_PIX_INVALIDO = 'Chave Pix inválida. Use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';

function cpfValido(d) {
    if (/^(\d)\1+$/.test(d)) return false;
    for (let n = 9; n < 11; n++) {
        let soma = 0;
        for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
        const dv = (soma * 10 % 11) % 10;
        if (dv !== Number(d[n])) return false;
    }
    return true;
}

function cnpjValido(d) {
    if (/^(\d)\1+$/.test(d)) return false;
    const digito = pesos => {
        const soma = pesos.reduce((s, peso, i) => s + Number(d[i]) * peso, 0);
        const resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    };
    return digito([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && digito([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
}

function telefonePix(digitos) {
    if (digitos.length === 13 && digitos.startsWith('55')) digitos = digitos.slice(2);
    if (digitos.length !== 11 || digitos[0] === '0' || digitos[2] !== '9') return null;
    return `+55${digitos}`;
}

// Mesma regra do servidor (ChavePixValidacao): telefone sai como +55DDDNUMERO, CPF/CNPJ só com dígitos.
function normalizarChavePix(texto) {
    const bruto = (texto || '').trim();
    if (!bruto) return { vazio: true };
    const invalida = { erro: MENSAGEM_PIX_INVALIDO };
    if (bruto.length > 100) return invalida;

    const minusculo = bruto.toLowerCase();
    if (minusculo.includes('@')) {
        const email = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
        return minusculo.length <= 77 && email.test(minusculo) ? { chave: minusculo, tipo: 'email' } : invalida;
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(minusculo)) return { chave: minusculo, tipo: 'aleatoria' };
    if (!/^[\d\s().\-/+]+$/.test(bruto)) return invalida;

    const digitos = bruto.replace(/\D/g, '');
    if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(bruto)) return cpfValido(digitos) ? { chave: digitos, tipo: 'cpf' } : invalida;
    if (/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(bruto)) return cnpjValido(digitos) ? { chave: digitos, tipo: 'cnpj' } : invalida;
    const telefone = telefonePix(digitos);
    if ((bruto.startsWith('+') || bruto.includes('(')) && telefone) return { chave: telefone, tipo: 'telefone' };
    if (digitos.length === 11 && cpfValido(digitos)) return { chave: digitos, tipo: 'cpf' };
    if (digitos.length === 14 && cnpjValido(digitos)) return { chave: digitos, tipo: 'cnpj' };
    return telefone ? { chave: telefone, tipo: 'telefone' } : invalida;
}

function formatarChavePix(chave, tipo) {
    if (tipo === 'cpf') return chave.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    if (tipo === 'cnpj') return chave.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    if (tipo === 'telefone') return chave.replace(/^\+55(\d{2})(\d{5})(\d{4})$/, '+55 ($1) $2-$3');
    return chave;
}

function campoEmv(id, valor) {
    return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

function crc16Pix(texto) {
    let crc = 0xFFFF;
    for (let i = 0; i < texto.length; i++) {
        crc ^= texto.charCodeAt(i) << 8;
        for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Nome do recebedor no Pix: sem acento, maiúsculo, só letras/números/espaço, até 25 caracteres.
function nomeParaPix(nome) {
    const limpo = (nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, 25).trim();
    return limpo || 'CHURRASDORA';
}

// "Pix copia e cola" estático (BR Code); sem valor, quem paga digita o quanto.
function gerarPixCopiaECola({ chave, valor }) {
    const conta = campoEmv('00', 'br.gov.bcb.pix') + campoEmv('01', chave);
    let payload = campoEmv('00', '01') + campoEmv('01', '11') + campoEmv('26', conta) + campoEmv('52', '0000') + campoEmv('53', '986');
    if (valor > 0) payload += campoEmv('54', valor.toFixed(2));
    payload += campoEmv('58', 'BR') + campoEmv('59', nomeParaPix(localStorage.getItem('churras_name'))) + campoEmv('60', 'BRASIL') + campoEmv('62', campoEmv('05', '***'));
    payload += '6304';
    return payload + crc16Pix(payload);
}

let pixPadrao = null;

async function chamarApiConta(caminho, metodo = 'GET', corpo = null) {
    let res;
    try {
        res = await fetch(`${API_URL}/auth${caminho}`, {
            method: metodo,
            headers: { 'Authorization': `Bearer ${currentToken}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
            body: corpo ? JSON.stringify(corpo) : undefined
        });
    } catch (e) {
        throw new Error('Sem conexão. Tente de novo.');
    }
    if (res.status === 401) {
        logout('Sua sessão expirou. Faça login novamente.');
        return null;
    }
    const resposta = await res.json().catch(() => null);
    if (!res.ok) throw new Error(resposta?.mensagem || 'Não consegui concluir. Tente de novo.');
    return resposta;
}

async function carregarPixPadrao() {
    if (pixPadrao && !pixPadrao.falhou) return pixPadrao;
    pixPadrao = (await chamarApiConta('/chave-pix')) || { chave: null, tipo: null };
    return pixPadrao;
}

// A chave Pix de cada churrasco é escolhida na Divisão; a padrão da conta só entra se a pessoa responder "sim".
function chaveEfetivaDoChurrasco(churras) {
    const r = churras.chavePix ? normalizarChavePix(churras.chavePix) : null;
    return r?.chave ? { chave: r.chave, tipo: r.tipo } : null;
}

function copiarTexto(texto, mensagem) {
    const copiou = () => showToast(mensagem);
    const falhou = () => showToast('Não consegui copiar. Tente de novo.', 'error');
    const alternativa = () => {
        const area = document.createElement('textarea');
        area.value = texto;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        try { document.execCommand('copy') ? copiou() : falhou(); } catch (e) { falhou(); }
        area.remove();
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texto).then(copiou).catch(alternativa);
    else alternativa();
}

function htmlPixDivisao(churras) {
    const efetiva = chaveEfetivaDoChurrasco(churras);
    if (efetiva) {
        return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Chave Pix</span>
            <div class="pix-card pix-card-definida">
                <span class="pix-tipo">${ROTULO_TIPO_PIX[efetiva.tipo] ?? 'Chave'}</span>
                <strong class="pix-valor">${escapeHtml(formatarChavePix(efetiva.chave, efetiva.tipo))}</strong>
                <div class="pix-card-acoes">
                    <button type="button" class="convidado-marca" onclick="copiarChavePix()">
                        <span class="material-symbols-outlined" aria-hidden="true">content_copy</span> Copiar chave
                    </button>
                    <button type="button" class="convidado-marca" onclick="abrirQrPix()">
                        <span class="material-symbols-outlined" aria-hidden="true">qr_code_2</span> QR Code
                    </button>
                </div>
                <div class="pix-card-icones">
                    <button type="button" class="icon-btn" onclick="abrirPixChurrasco()" title="Editar chave" aria-label="Editar chave Pix">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button type="button" class="icon-btn danger" onclick="abrirRemoverPix()" title="Remover chave" aria-label="Remover chave Pix">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </div>
        </div>
    `;
    }
    if (!pixPadrao) return '';
    if (pixPadrao.chave) {
        return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Chave Pix</span>
            <div class="pix-card pix-card-pergunta">
                <div class="pix-card-chave">
                    <span class="pix-pergunta-texto">Usar a sua chave padrão?</span>
                    <span class="pix-tipo">${ROTULO_TIPO_PIX[pixPadrao.tipo] ?? 'Chave'}</span>
                    <strong class="pix-valor">${escapeHtml(formatarChavePix(pixPadrao.chave, pixPadrao.tipo))}</strong>
                </div>
                <div class="pix-card-acoes">
                    <button type="button" class="btn primary-btn" onclick="usarChavePadraoNoChurrasco()">Sim, usar</button>
                    <button type="button" class="btn secondary-btn" onclick="abrirPixChurrasco()">Não, usar outra</button>
                </div>
            </div>
        </div>
    `;
    }
    return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Chave Pix</span>
            <button type="button" class="btn secondary-btn" onclick="abrirPixChurrasco()">
                <span class="material-symbols-outlined" style="font-size: 20px;">key</span> Adicionar chave Pix
            </button>
        </div>
    `;
}

function copiarChavePix() {
    const efetiva = chaveEfetivaDoChurrasco(churrascoDivisaoAtual);
    if (efetiva) copiarTexto(efetiva.chave, 'Chave Pix copiada.');
}

let carregandoBibliotecaQr = null;

// A biblioteca de QR Code (wwwroot/lib/qrcode.js) só é baixada quando alguém abre o QR Code.
function carregarBibliotecaQr() {
    if (window.qrcode) return Promise.resolve();
    if (!carregandoBibliotecaQr) {
        carregandoBibliotecaQr = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'lib/qrcode.js?v=2.0.4';
            script.onload = resolve;
            script.onerror = () => {
                carregandoBibliotecaQr = null;
                script.remove();
                reject(new Error('Não consegui carregar o QR Code. Tente de novo.'));
            };
            document.head.appendChild(script);
        });
    }
    return carregandoBibliotecaQr;
}

// Visual do cartão do QR Code: cor sólida, degradê ou arte desenhada por código. "texto" é a cor das letras; o QR fica sempre num quadrado branco.
const TEMAS_QR = [
    { id: 'branco', nome: 'Branco', css: '#ffffff', cores: ['#ffffff'], texto: '#111111' },
    { id: 'azul', nome: 'Azul', css: '#1d4ed8', cores: ['#1d4ed8'], texto: '#ffffff' },
    { id: 'amarelo', nome: 'Amarelo', css: '#facc15', cores: ['#facc15'], texto: '#111111' },
    { id: 'verde', nome: 'Verde', css: '#15803d', cores: ['#15803d'], texto: '#ffffff' },
    { id: 'roxo', nome: 'Roxo', css: '#6d28d9', cores: ['#6d28d9'], texto: '#ffffff' },
    { id: 'rosa', nome: 'Rosa', css: '#db2777', cores: ['#db2777'], texto: '#ffffff' },
    { id: 'vermelho', nome: 'Vermelho', css: '#b91c1c', cores: ['#b91c1c'], texto: '#ffffff' },
    { id: 'grafite', nome: 'Grafite', css: '#1f2937', cores: ['#1f2937'], texto: '#ffffff' },
    { id: 'churrasdora', nome: 'Churrasdora', css: 'linear-gradient(135deg, #FF4E00, #FFA000)', cores: ['#FF4E00', '#FFA000'], texto: '#1b0b00' },
    { id: 'brasa', nome: 'Brasa', css: 'linear-gradient(135deg, #7f1d1d, #ea580c)', cores: ['#7f1d1d', '#ea580c'], texto: '#ffffff' },
    { id: 'por-do-sol', nome: 'Pôr do sol', css: 'linear-gradient(135deg, #6d28d9, #db2777, #fb923c)', cores: ['#6d28d9', '#db2777', '#fb923c'], texto: '#ffffff' },
    { id: 'carvao', nome: 'Carvão', css: 'linear-gradient(135deg, #0a0808, #3b2418)', cores: ['#0a0808', '#3b2418'], texto: '#ffffff' },
    { id: 'arte-brasas', nome: 'Arte: brasas', css: 'radial-gradient(circle at 30% 70%, #ff9a3c 0, transparent 22%), radial-gradient(circle at 70% 40%, #ff5a00 0, transparent 20%), linear-gradient(135deg, #1a0a05, #4a1c08)', cores: ['#1a0a05', '#4a1c08'], texto: '#ffffff', arte: 'brasas' },
    { id: 'arte-chamas', nome: 'Arte: chamas', css: 'radial-gradient(ellipse at 30% 100%, #7f1d1d 0, transparent 45%), radial-gradient(ellipse at 75% 100%, #c2410c 0, transparent 45%), linear-gradient(180deg, #ffb300, #ff5a00)', cores: ['#ffb300', '#ff5a00'], texto: '#1b0b00', arte: 'chamas' },
    { id: 'arte-grelha', nome: 'Arte: grelha', css: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.12) 0 3px, transparent 3px 9px), radial-gradient(ellipse at 50% 120%, #ff5a00 0, transparent 60%), #1c1917', cores: ['#1c1917', '#292524'], texto: '#ffffff', arte: 'grelha' }
];

const TEMA_QR_PADRAO = TEMAS_QR[0];

function temaQrPorId(id) {
    return TEMAS_QR.find(t => t.id === id) || TEMA_QR_PADRAO;
}

// Gerador de números repetível: a arte sai igual na prévia e na imagem baixada.
function sorteioRepetivel(semente) {
    let s = semente >>> 0;
    return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const ARTES_QR = {
    brasas(ctx, largura, altura) {
        const sorteio = sorteioRepetivel(7);
        const cores = ['255,122,0', '255,179,0', '255,61,0'];
        for (let i = 0; i < 46; i++) {
            const x = sorteio() * largura;
            const y = altura * (0.25 + 0.75 * Math.sqrt(sorteio()));
            const raio = 8 + sorteio() * 46;
            const cor = cores[Math.floor(sorteio() * cores.length)];
            const brilho = ctx.createRadialGradient(x, y, 0, x, y, raio);
            brilho.addColorStop(0, `rgba(${cor},${(0.28 + sorteio() * 0.3).toFixed(2)})`);
            brilho.addColorStop(1, `rgba(${cor},0)`);
            ctx.fillStyle = brilho;
            ctx.beginPath();
            ctx.arc(x, y, raio, 0, Math.PI * 2);
            ctx.fill();
        }
    },
    chamas(ctx, largura, altura) {
        const sorteio = sorteioRepetivel(11);
        const camadas = ['127,29,29', '194,65,12', '255,255,255'];
        camadas.forEach((cor, camada) => {
            for (let i = 0; i < 7; i++) {
                const base = (i / 7) * largura + (sorteio() - 0.5) * 80 - 40;
                const larg = 110 + sorteio() * 110;
                const alto = (110 + sorteio() * 190) * (1 - camada * 0.22);
                ctx.fillStyle = `rgba(${cor},${camada === 2 ? 0.14 : 0.24})`;
                ctx.beginPath();
                ctx.moveTo(base, altura);
                ctx.quadraticCurveTo(base + larg * 0.05, altura - alto * 0.55, base + larg / 2, altura - alto);
                ctx.quadraticCurveTo(base + larg * 0.95, altura - alto * 0.55, base + larg, altura);
                ctx.closePath();
                ctx.fill();
            }
        });
    },
    grelha(ctx, largura, altura) {
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        for (let x = 18; x < largura; x += 42) ctx.fillRect(x, 0, 8, altura);
        const brasa = ctx.createRadialGradient(largura / 2, altura * 1.15, 0, largura / 2, altura * 1.15, altura * 0.75);
        brasa.addColorStop(0, 'rgba(255,90,0,0.45)');
        brasa.addColorStop(1, 'rgba(255,90,0,0)');
        ctx.fillStyle = brasa;
        ctx.fillRect(0, 0, largura, altura);
    }
};

function pintarFundoQr(ctx, largura, altura, tema) {
    if (tema.cores.length === 1) {
        ctx.fillStyle = tema.cores[0];
    } else {
        const degrade = ctx.createLinearGradient(0, 0, largura, altura);
        tema.cores.forEach((cor, i) => degrade.addColorStop(i / (tema.cores.length - 1), cor));
        ctx.fillStyle = degrade;
    }
    ctx.fillRect(0, 0, largura, altura);
    if (tema.arte) ARTES_QR[tema.arte](ctx, largura, altura);
}

function quadradoArredondado(ctx, x, y, lado, raio) {
    ctx.beginPath();
    ctx.moveTo(x + raio, y);
    ctx.arcTo(x + lado, y, x + lado, y + lado, raio);
    ctx.arcTo(x + lado, y + lado, x, y + lado, raio);
    ctx.arcTo(x, y + lado, x, y, raio);
    ctx.arcTo(x, y, x + lado, y, raio);
    ctx.closePath();
}

// Valor digitado no campo: vazio = sem valor; devolve { vazio } | { erro } | { valor } (de R$ 0,01 a R$ 999.999,99).
function lerValorQr(texto) {
    const t = (texto || '').trim().replace(/^R\$\s*/i, '');
    if (!t) return { vazio: true };
    let numero;
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) numero = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d+(,\d{1,2})?$/.test(t)) numero = t.replace(',', '.');
    else if (/^\d+\.\d{1,2}$/.test(t)) numero = t;
    else return { erro: true };
    const valor = Math.round(parseFloat(numero) * 100) / 100;
    return valor >= 0.01 && valor <= 999999.99 ? { valor } : { erro: true };
}

// Título, nome, cor e valores do cartão ficam guardados neste aparelho, por churrasco (não são dado sensível).
function personalizacaoQr(churras) {
    let salvo = null;
    try {
        salvo = churras && JSON.parse(localStorage.getItem('churras_qr_' + churras.id));
    } catch (e) { /* guardado ilegível: volta ao padrão */ }
    const texto = v => (typeof v === 'string' ? v : '');
    const valores = {};
    if (salvo?.valores && typeof salvo.valores === 'object') {
        Object.keys(salvo.valores).forEach(k => { if (typeof salvo.valores[k] === 'string') valores[k] = salvo.valores[k]; });
    }
    return { titulo: texto(salvo?.titulo), nome: texto(salvo?.nome), tema: temaQrPorId(salvo?.tema).id, valores };
}

function salvarPersonalizacaoQr(churras, dados) {
    try {
        localStorage.setItem('churras_qr_' + churras.id, JSON.stringify(dados));
    } catch (e) { /* sem armazenamento: vale só até fechar o pop-up */ }
}

// Qual QR está aberto: o geral da chave (sem valor) ou o de uma categoria de pessoas, já com o valor dela.
let contextoQr = { id: 'geral', subtitulo: '', valorPadrao: null };

function valorEfetivoDoQr(personalizado) {
    const digitado = personalizado.valores[contextoQr.id];
    if (digitado === undefined || digitado.trim() === '') return contextoQr.valorPadrao;
    const lido = lerValorQr(digitado);
    return lido.valor ?? contextoQr.valorPadrao;
}

// Cartão (título, categoria, QR, valor, nome e chave) desenhado direto no canvas: é o que aparece na tela e o que vira a imagem para baixar.
function desenharCartaoQrPix(canvas, { chave, tipo }) {
    const personalizado = rascunhoQr || personalizacaoQr(churrascoDivisaoAtual);
    const tema = temaQrPorId(personalizado.tema);
    const valor = valorEfetivoDoQr(personalizado);
    const qr = qrcode(0, 'M');
    qr.addData(gerarPixCopiaECola({ chave, valor: valor || 0 }));
    qr.make();

    const modulos = qr.getModuleCount();
    const largura = 720;
    const passo = Math.floor(560 / (modulos + 8));
    const lado = passo * (modulos + 8);
    const topo = contextoQr.subtitulo ? 168 : 120;
    const alturaValor = valor ? 68 : 0;
    canvas.width = largura;
    canvas.height = topo + lado + alturaValor + 130;

    const ctx = canvas.getContext('2d');
    pintarFundoQr(ctx, canvas.width, canvas.height, tema);
    ctx.fillStyle = tema.texto;
    ctx.textAlign = 'center';

    const escrever = (texto, y, peso, tamanhoMaximo, larguraMaxima) => {
        let tamanho = tamanhoMaximo;
        do {
            ctx.font = `${peso} ${tamanho}px sans-serif`;
            tamanho -= 2;
        } while (ctx.measureText(texto).width > larguraMaxima && tamanho > 14);
        ctx.fillText(texto, largura / 2, y);
    };

    escrever(personalizado.titulo || churrascoDivisaoAtual?.nomeEvento || 'Pague com Pix', 78, 700, 44, 640);
    if (contextoQr.subtitulo) escrever(contextoQr.subtitulo, 124, 600, 30, 640);

    const xCartao = (largura - lado) / 2;
    ctx.fillStyle = '#ffffff';
    quadradoArredondado(ctx, xCartao, topo, lado, 28);
    ctx.fill();

    ctx.fillStyle = '#111111';
    const x0 = xCartao + 4 * passo;
    const y0 = topo + 4 * passo;
    for (let linha = 0; linha < modulos; linha++) {
        for (let coluna = 0; coluna < modulos; coluna++) {
            if (qr.isDark(linha, coluna)) ctx.fillRect(x0 + coluna * passo, y0 + linha * passo, passo, passo);
        }
    }

    ctx.fillStyle = tema.texto;
    if (valor) escrever(reais(valor), topo + lado + 58, 800, 52, 640);
    escrever(personalizado.nome || nomeParaPix(localStorage.getItem('churras_name')), topo + lado + alturaValor + 46, 600, 28, 640);
    escrever(formatarChavePix(chave, tipo), topo + lado + alturaValor + 94, 700, 32, 640);
}

function podeCompartilharImagem() {
    try {
        return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File([''], 'pix.png', { type: 'image/png' })] }));
    } catch (e) {
        return false;
    }
}

// O que está sendo digitado no modo de edição: só vale (e fica guardado) quando a pessoa toca em Salvar.
let rascunhoQr = null;

function redesenharQrPix() {
    const efetiva = churrascoDivisaoAtual && chaveEfetivaDoChurrasco(churrascoDivisaoAtual);
    if (efetiva) desenharCartaoQrPix(document.getElementById('pix-qr-canvas'), efetiva);
}

function definirModoEdicaoQr(editando) {
    document.getElementById('pix-qr-edicao').hidden = !editando;
    document.getElementById('pix-qr-corpo').classList.toggle('editando', editando);
    document.getElementById('pix-qr-rodape-ver').hidden = editando;
    document.getElementById('pix-qr-rodape-editar').hidden = !editando;
    if (!editando) definirPainelCoresQr(false);
}

async function abrirQrPix(contexto) {
    const efetiva = churrascoDivisaoAtual && chaveEfetivaDoChurrasco(churrascoDivisaoAtual);
    if (!efetiva) return;
    contextoQr = contexto || { id: 'geral', subtitulo: '', valorPadrao: null };
    rascunhoQr = null;
    try {
        await carregarBibliotecaQr();
        redesenharQrPix();
    } catch (e) {
        showToast(e.message || 'Não consegui gerar o QR Code.', 'error');
        return;
    }
    definirModoEdicaoQr(false);
    document.getElementById('btn-qr-compartilhar').hidden = !podeCompartilharImagem();
    document.getElementById('pix-qr-modal').classList.add('active');
}

function rotuloDoPerfilQr(perfil, d) {
    const carne = d.carneSoParaQuemCome;
    const alcool = d.alcoolSoParaQuemBebe;
    if (carne && alcool) {
        if (perfil.come && perfil.bebe) return 'Come carne e bebe';
        return `${perfil.come ? 'Come carne' : 'Vegano / vegetariano'} · ${perfil.bebe ? 'bebe' : 'sem álcool'}`;
    }
    if (carne) return perfil.come ? 'Come carne' : 'Vegano / vegetariano';
    if (alcool) return perfil.bebe ? 'Bebe álcool' : 'Sem álcool';
    return '';
}

function abrirQrPerfil(chave) {
    const churras = churrascoDivisaoAtual;
    if (!churras) return;
    const d = calcularDivisao(churras, convidadosListaPronta ? convidadosLista : []);
    const perfil = perfisDaDivisao(d).find(p => `${p.bebe ? 1 : 0}${p.come ? 1 : 0}` === chave);
    if (!perfil) return;
    const centavos = emCentavos(perfil.valor);
    abrirQrPix({
        id: `perfil-${chave}`,
        subtitulo: rotuloDoPerfilQr(perfil, d),
        valorPadrao: centavos > 0 ? emReais(centavos) : null
    });
}

function textoDoValor(valor) {
    return valor.toFixed(2).replace('.', ',');
}

function iniciarEdicaoQr() {
    const salvo = personalizacaoQr(churrascoDivisaoAtual);
    const campoValor = document.getElementById('pix-qr-valor');
    document.getElementById('pix-qr-titulo').value = salvo.titulo;
    document.getElementById('pix-qr-nome').value = salvo.nome;
    campoValor.value = salvo.valores[contextoQr.id] || '';
    campoValor.classList.remove('input-erro');
    document.getElementById('pix-qr-nome').placeholder = nomeParaPix(localStorage.getItem('churras_name'));
    document.getElementById('pix-qr-titulo').placeholder = churrascoDivisaoAtual?.nomeEvento || 'Pague com Pix';
    campoValor.placeholder = contextoQr.valorPadrao ? textoDoValor(contextoQr.valorPadrao) : 'Sem valor';
    rascunhoQr = { ...salvo, valores: { ...salvo.valores } };
    montarPainelCoresQr();
    atualizarBotaoCorQr();
    definirModoEdicaoQr(true);
    document.getElementById('pix-qr-titulo').focus({ preventScroll: true });
}

// A prévia do cartão acompanha o que é digitado; só o valor muda o QR em si.
function aoEditarTextoQr() {
    const campoValor = document.getElementById('pix-qr-valor');
    const lido = lerValorQr(campoValor.value);
    campoValor.classList.toggle('input-erro', !!lido.erro);
    rascunhoQr = {
        titulo: document.getElementById('pix-qr-titulo').value.trim(),
        nome: document.getElementById('pix-qr-nome').value.trim(),
        tema: rascunhoQr.tema,
        valores: { ...rascunhoQr.valores, [contextoQr.id]: campoValor.value.trim() }
    };
    redesenharQrPix();
}

function definirPainelCoresQr(aberto) {
    const painel = document.getElementById('pix-qr-cores');
    painel.hidden = !aberto;
    document.getElementById('pix-qr-cor-btn').setAttribute('aria-expanded', String(aberto));
}

function alternarCoresQr() {
    const painel = document.getElementById('pix-qr-cores');
    definirPainelCoresQr(painel.hidden);
    if (!painel.hidden) painel.scrollIntoView({ block: 'nearest' });
}

function montarPainelCoresQr() {
    document.getElementById('pix-qr-cores').innerHTML = TEMAS_QR.map(t => `
        <button type="button" class="pix-qr-cor" data-tema="${t.id}" style="background: ${t.css}" title="${t.nome}" aria-label="${t.nome}" aria-pressed="false" onclick="escolherCorQr('${t.id}')"></button>`).join('');
}

function atualizarBotaoCorQr() {
    const tema = temaQrPorId(rascunhoQr?.tema);
    document.getElementById('pix-qr-cor-btn').style.background = tema.css;
    document.getElementById('pix-qr-cor-btn').setAttribute('aria-label', `Cor do cartão: ${tema.nome}. Tocar para escolher outra.`);
    document.querySelectorAll('#pix-qr-cores .pix-qr-cor').forEach(botao => {
        const marcado = botao.dataset.tema === tema.id;
        botao.classList.toggle('selecionada', marcado);
        botao.setAttribute('aria-pressed', String(marcado));
    });
}

function escolherCorQr(id) {
    rascunhoQr = { ...rascunhoQr, tema: temaQrPorId(id).id };
    atualizarBotaoCorQr();
    definirPainelCoresQr(false);
    redesenharQrPix();
}

function salvarEdicaoQr() {
    const campoValor = document.getElementById('pix-qr-valor');
    if (lerValorQr(campoValor.value).erro) {
        campoValor.classList.add('input-erro');
        campoValor.focus({ preventScroll: true });
        showToast('Valor inválido. Use algo como 100 ou 100,50.', 'error');
        return;
    }
    if (churrascoDivisaoAtual) {
        const valores = {};
        Object.keys(rascunhoQr.valores).forEach(k => { if (rascunhoQr.valores[k] !== '') valores[k] = rascunhoQr.valores[k]; });
        salvarPersonalizacaoQr(churrascoDivisaoAtual, { titulo: rascunhoQr.titulo, nome: rascunhoQr.nome, tema: rascunhoQr.tema, valores });
    }
    rascunhoQr = null;
    definirModoEdicaoQr(false);
    redesenharQrPix();
    showToast('QR Code salvo.');
}

function cancelarEdicaoQr() {
    rascunhoQr = null;
    definirModoEdicaoQr(false);
    redesenharQrPix();
}

function fecharQrPix() {
    rascunhoQr = null;
    document.getElementById('pix-qr-modal').classList.remove('active');
}

function nomeArquivoQrPix() {
    const slug = texto => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const evento = slug(churrascoDivisaoAtual?.nomeEvento || 'churrasco') || 'churrasco';
    const categoria = contextoQr.subtitulo ? slug(contextoQr.subtitulo) : '';
    return `pix-${evento}${categoria ? `-${categoria}` : ''}.png`;
}

function pngDoQrPix() {
    return new Promise((resolve, reject) => {
        document.getElementById('pix-qr-canvas').toBlob(blob => (blob ? resolve(blob) : reject(new Error('Não consegui gerar a imagem.'))), 'image/png');
    });
}

async function baixarQrPix() {
    try {
        const blob = await pngDoQrPix();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = nomeArquivoQrPix();
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        showToast('Imagem do QR Code baixada.');
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function compartilharQrPix() {
    try {
        const arquivo = new File([await pngDoQrPix()], nomeArquivoQrPix(), { type: 'image/png' });
        await navigator.share({ files: [arquivo], title: 'Pix do churrasco', text: `Pague com Pix no churrasco "${churrascoDivisaoAtual?.nomeEvento || ''}"` });
    } catch (e) {
        if (e.name !== 'AbortError') showToast('Não consegui compartilhar. Use "Baixar imagem".', 'error');
    }
}

function htmlBotaoCobrar(c) {
    return `<button type="button" class="convidado-marca" onclick="cobrarConvidado('${c.id}')" aria-label="Cobrar ${escapeHtml(c.nome)} no WhatsApp">
        <span class="material-symbols-outlined" aria-hidden="true">share</span> Cobrar
    </button>`;
}

// Abre o WhatsApp com a parte do convidado (ou o que falta dela), a chave e o Pix copia e cola já com o valor.
function cobrarConvidado(id) {
    const c = convidadosLista.find(x => x.id === id);
    const churras = churrascoDivisaoAtual;
    const efetiva = churras && chaveEfetivaDoChurrasco(churras);
    if (!c || !efetiva) return;

    const d = calcularDivisao(churras, convidadosLista);
    const { devido } = valorDoConvidado(d, c, churras);
    const restante = emReais(emCentavos(devido) - emCentavos(valorRecebidoDe(c, devido)));
    if (restante <= 0) return;

    const parte = c.jaPagou ? `Falta ${reais(restante)} da sua parte` : `Sua parte ficou em ${reais(restante)}`;
    const mensagem = [
        `Oi, ${c.nome}! ${parte} no churrasco "${churras.nomeEvento}".`,
        '',
        `Chave Pix (${ROTULO_TIPO_PIX[efetiva.tipo]}): ${formatarChavePix(efetiva.chave, efetiva.tipo)}`,
        '',
        'Pix copia e cola (cole no app do seu banco):',
        gerarPixCopiaECola({ chave: efetiva.chave, valor: restante })
    ].join('\n');
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(mensagem)}`, '_blank');
}

let pixContexto = 'churrasco';

function atualizarDicaPix() {
    const dica = document.getElementById('pix-dica');
    const r = normalizarChavePix(document.getElementById('pix-chave').value);
    if (r.vazio) {
        dica.textContent = 'CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';
    } else if (r.erro) {
        dica.textContent = 'Ainda não é uma chave válida: use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';
    } else {
        dica.textContent = `Reconhecida como ${ROTULO_TIPO_PIX[r.tipo]}: ${formatarChavePix(r.chave, r.tipo)}`;
    }
}

// textoRemover só existe na chave padrão da conta; a do churrasco é removida pela lixeira do cartão.
function prepararModalPix(titulo, atual, textoRemover) {
    limparErroConvidado();
    document.getElementById('pix-titulo').textContent = titulo;
    const campo = document.getElementById('pix-chave');
    const r = atual ? normalizarChavePix(atual) : null;
    campo.value = r?.chave ? formatarChavePix(r.chave, r.tipo) : '';
    const remover = document.getElementById('btn-pix-remover');
    remover.hidden = !(atual && textoRemover);
    remover.textContent = textoRemover || '';
    atualizarDicaPix();
    document.getElementById('pix-modal').classList.add('active');
    campo.focus({ preventScroll: true });
}

function abrirPixChurrasco() {
    const churras = churrascoDivisaoAtual;
    if (!churras) return;
    pixContexto = 'churrasco';
    prepararModalPix('Chave Pix deste churrasco', churras.chavePix, null);
}

async function abrirPixPerfil() {
    pixContexto = 'perfil';
    try { await carregarPixPadrao(); } catch (e) { showToast(e.message, 'error'); return; }
    prepararModalPix('Chave Pix padrão', pixPadrao?.chave, 'Remover chave');
}

function fecharPix() {
    limparErroConvidado();
    document.getElementById('pix-modal').classList.remove('active');
}

let salvandoPix = false;

async function salvarChavePix(chave) {
    if (salvandoPix) return;
    salvandoPix = true;
    const botoes = document.querySelectorAll('#pix-modal .modal-footer .btn');
    botoes.forEach(b => { b.disabled = true; });
    try {
        if (pixContexto === 'perfil') {
            const salvo = await chamarApiConta('/chave-pix', 'PUT', { chave });
            if (!salvo) return;
            pixPadrao = { chave: salvo.chave, tipo: salvo.tipo };
            fecharPix();
            showToast(salvo.chave ? 'Chave Pix padrão salva.' : 'Chave Pix padrão removida.');
            return;
        }

        const churras = churrascoDivisaoAtual;
        const salvo = await executarNaFila(() => chamarApiChurrasco(`/${churras.id}/chave-pix`, 'PUT', { chave }));
        if (!salvo) return;
        atualizarChurrascoNaMemoria({ id: churras.id, chavePix: salvo.chave });
        fecharPix();
        renderizarDivisao();
        showToast(salvo.chave ? 'Chave Pix do churrasco salva.' : 'Chave Pix removida deste churrasco.');
        if (salvo.chave && !pixPadrao?.chave) document.getElementById('pix-padrao-modal').classList.add('active');
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        salvandoPix = false;
        botoes.forEach(b => { b.disabled = false; });
    }
}

function confirmarPix(evento) {
    evento?.preventDefault();
    const campo = document.getElementById('pix-chave');
    const r = normalizarChavePix(campo.value);
    if (r.erro || (r.vazio && pixContexto === 'churrasco')) {
        marcarErroConvidado(campo, r.erro || 'Informe a chave Pix.');
        campo.focus();
        return;
    }
    salvarChavePix(r.vazio ? null : r.chave);
}

function removerPix() {
    salvarChavePix(null);
}

function usarChavePadraoNoChurrasco() {
    if (!pixPadrao?.chave) return;
    pixContexto = 'churrasco';
    salvarChavePix(pixPadrao.chave);
}

function abrirRemoverPix() {
    document.getElementById('pix-remover-modal').classList.add('active');
}

function responderRemoverPix(sim) {
    document.getElementById('pix-remover-modal').classList.remove('active');
    if (!sim) return;
    pixContexto = 'churrasco';
    salvarChavePix(null);
}

async function responderPixPadrao(sim) {
    document.getElementById('pix-padrao-modal').classList.remove('active');
    if (!sim) return;
    const chave = churrascoDivisaoAtual?.chavePix;
    if (!chave) return;
    try {
        const salvo = await chamarApiConta('/chave-pix', 'PUT', { chave });
        if (!salvo) return;
        pixPadrao = { chave: salvo.chave, tipo: salvo.tipo };
        showToast('Pronto: essa chave vale para os próximos churrascos.');
    } catch (e) {
        showToast(e.message, 'error');
    }
}

document.getElementById('pix-modal')?.addEventListener('input', () => {
    limparErroConvidado();
    atualizarDicaPix();
});

document.getElementById('pix-modal')?.addEventListener('keydown', evento => {
    if (evento.key === 'Enter' && evento.target.tagName === 'INPUT') confirmarPix(evento);
});

const LIMITE_DESPESAS_EXTRAS = 30;

let convidadoValoresId = null;

function abrirValoresConvidado(id) {
    const c = convidadosLista.find(x => x.id === id);
    const churras = churrascoDivisaoAtual;
    if (!c || !churras) return;
    convidadoValoresId = id;
    const d = calcularDivisao(churras, convidadosLista);
    const { valor, devido } = valorDoConvidado(d, c, churras);
    limparErroConvidado();
    document.getElementById('valores-titulo').textContent = 'Valores de ' + c.nome;
    document.getElementById('valores-parte').textContent = valor === null ? 'Fora da divisão' : reais(valor);
    document.getElementById('valores-ajuda').value = c.ajuda > 0 ? String(c.ajuda).replace('.', ',') : '';
    document.getElementById('valores-pago').value = c.jaPagou ? String(valorRecebidoDe(c, devido)).replace('.', ',') : '';
    document.getElementById('convidado-valores-modal').classList.add('active');
    document.getElementById('valores-ajuda').focus({ preventScroll: true });
}

function fecharValoresConvidado() {
    limparErroConvidado();
    convidadoValoresId = null;
    document.getElementById('convidado-valores-modal').classList.remove('active');
}

function confirmarValoresConvidado(evento) {
    evento?.preventDefault();
    const c = convidadosLista.find(x => x.id === convidadoValoresId);
    const churras = churrascoDivisaoAtual;
    if (!c || !churras) return;

    const campoAjuda = document.getElementById('valores-ajuda');
    const campoPago = document.getElementById('valores-pago');
    const lido = campo => campo.value.trim() ? lerValorDespesa(campo.value) : 0;
    const ajuda = lido(campoAjuda);
    const pago = lido(campoPago);
    const valido = v => v >= 0 && v <= 100000;
    if (!valido(ajuda)) {
        marcarErroConvidado(campoAjuda, 'Informe um valor entre R$ 0,00 e R$ 100.000,00.');
        campoAjuda.focus();
        return;
    }
    if (!valido(pago)) {
        marcarErroConvidado(campoPago, 'Informe um valor entre R$ 0,00 e R$ 100.000,00.');
        campoPago.focus();
        return;
    }
    const total = calcularDivisao(churras, convidadosLista).valorTotal;
    const outrasAjudas = convidadosLista.filter(x => x !== c).reduce((soma, x) => soma + (x.ajuda || 0), 0);
    if (outrasAjudas + ajuda > total + 0.004) {
        marcarErroConvidado(campoAjuda, `A ajuda de todos não pode passar do total do churrasco (${reais(total)}).`);
        campoAjuda.focus();
        return;
    }

    c.ajuda = emReais(emCentavos(ajuda));
    c.jaPagou = pago > 0;
    c.valorPago = pago > 0 ? emReais(emCentavos(pago)) : null;
    fecharValoresConvidado();
    renderizarDivisao();
    salvarConvidado(c);
    showToast(`Valores de ${c.nome} atualizados.`);
}

function htmlDespesasExtras(churras) {
    const itens = (churras.listaDeCompras || []).filter(i => i.avulso);
    if (itens.length === 0) {
        return `
        <div class="divisao-bloco">
            <button type="button" class="btn secondary-btn" onclick="abrirDespesaExtra()">
                <span class="material-symbols-outlined" style="font-size: 20px;">add</span> Adicionar despesa extra
            </button>
        </div>
    `;
    }
    return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Despesas extras</span>
            ${itens.map(i => `
                <div class="despesa-linha">
                    <span class="despesa-nome">${escapeHtml(i.nome)}</span>
                    <strong>${reais(i.valorAproximado)}</strong>
                    <button type="button" class="icon-btn danger" onclick="removerDespesaExtra('${i.id}')" title="Remover" aria-label="Remover ${escapeHtml(i.nome)}">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>`).join('')}
            <button type="button" class="btn secondary-btn" onclick="abrirDespesaExtra()">
                <span class="material-symbols-outlined" style="font-size: 20px;">add</span> Adicionar despesa
            </button>
        </div>
    `;
}

function abrirDespesaExtra() {
    limparErroConvidado();
    document.getElementById('despesa-extra-nome').value = '';
    document.getElementById('despesa-extra-valor').value = '';
    document.getElementById('despesa-extra-modal').classList.add('active');
    document.getElementById('despesa-extra-nome').focus({ preventScroll: true });
}

function fecharDespesaExtra() {
    limparErroConvidado();
    document.getElementById('despesa-extra-modal').classList.remove('active');
}

function lerValorDespesa(texto) {
    const limpo = texto.replace(/[^\d.,]/g, '');
    if (!limpo) return NaN;
    if (limpo.includes(',')) return Number(limpo.replace(/\./g, '').replace(',', '.'));
    return Number(/^\d{1,3}(\.\d{3})+$/.test(limpo) ? limpo.replace(/\./g, '') : limpo);
}

let salvandoDespesaExtra = false;

async function confirmarDespesaExtra(evento) {
    evento?.preventDefault();
    if (salvandoDespesaExtra) return;
    const churras = churrascoDivisaoAtual;
    const campoNome = document.getElementById('despesa-extra-nome');
    const campoValor = document.getElementById('despesa-extra-valor');

    const nome = campoNome.value.replace(/\s+/g, ' ').trim();
    if (!nome) {
        marcarErroConvidado(campoNome, 'Informe o que foi a despesa.');
        campoNome.focus();
        return;
    }
    const valor = lerValorDespesa(campoValor.value);
    if (!(valor >= 0.01 && valor <= 100000)) {
        marcarErroConvidado(campoValor, 'Informe um valor entre R$ 0,01 e R$ 100.000,00.');
        campoValor.focus();
        return;
    }
    if ((churras.listaDeCompras || []).filter(i => i.avulso).length >= LIMITE_DESPESAS_EXTRAS) {
        showToast(`O churrasco aceita no máximo ${LIMITE_DESPESAS_EXTRAS} despesas extras.`, 'error');
        return;
    }

    const botao = document.getElementById('btn-salvar-despesa-extra');
    salvandoDespesaExtra = true;
    botao.disabled = true;
    try {
        if (!(await executarNaFila(() => chamarApiChurrasco(`/${churras.id}/avulsos`, 'POST', { nome, valor })))) return;
        const fresco = await chamarApiChurrasco(`/${churras.id}`);
        if (!fresco) return;
        atualizarChurrascoNaMemoria(fresco);
        agendarRecarregarHistorico();
        fecharDespesaExtra();
        renderizarDivisao();
        showToast('Despesa adicionada. A divisão foi atualizada.');
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        salvandoDespesaExtra = false;
        botao.disabled = false;
    }
}

function removerDespesaExtra(id) {
    const churras = churrascoDivisaoAtual;
    const lista = churras.listaDeCompras;
    const indice = lista.findIndex(i => i.id === id);
    if (indice === -1) return;
    const [item] = lista.splice(indice, 1);
    renderizarDivisao();

    const devolver = () => {
        lista.splice(Math.min(indice, lista.length), 0, item);
        if (churras === churrascoDivisaoAtual) renderizarDivisao();
    };

    showUndoToast(item.nome, 'removida.', devolver, async () => {
        try {
            await executarNaFila(() => chamarApiChurrasco(`/item/${id}`, 'DELETE'));
            const fresco = await chamarApiChurrasco(`/${churras.id}`);
            if (fresco) atualizarChurrascoNaMemoria(fresco);
            agendarRecarregarHistorico();
        } catch (e) {
            devolver();
            showToast(e.message, 'error');
        }
    });
}

document.getElementById('despesa-extra-modal')?.addEventListener('input', evento => {
    limparErroConvidado();
    if (evento.target.id === 'despesa-extra-valor') {
        const limpo = evento.target.value.replace(/[^\d.,]/g, '');
        if (limpo !== evento.target.value) evento.target.value = limpo;
    }
});

document.getElementById('convidado-valores-modal')?.addEventListener('input', evento => {
    limparErroConvidado();
    const limpo = evento.target.value.replace(/[^\d.,]/g, '');
    if (limpo !== evento.target.value) evento.target.value = limpo;
});

document.getElementById('convidado-valores-modal')?.addEventListener('keydown', evento => {
    if (evento.key === 'Enter' && evento.target.tagName === 'INPUT') confirmarValoresConvidado(evento);
});

document.getElementById('despesa-extra-modal')?.addEventListener('keydown', evento => {
    if (evento.key === 'Enter' && evento.target.tagName === 'INPUT') confirmarDespesaExtra(evento);
});

function irParaAba(destino) {
    const origens = {
        'checklist-section': [churrascoChecklistAtual, telaVoltarChecklist],
        'convidados-section': [churrascoConvidadosAtual, telaVoltarConvidados],
        'divisao-section': [churrascoDivisaoAtual, telaVoltarDivisao]
    };
    const origem = origens[telaAtiva()];
    if (!origem || !origem[0]) return;
    trocandoAba = true;
    try {
        if (destino === 'checklist') abrirChecklist(origem[0], origem[1]);
        else if (destino === 'convidados') abrirConvidados(origem[0], origem[1]);
        else abrirDivisao(origem[0], origem[1]);
    } finally {
        trocandoAba = false;
    }
}

async function checkAuth() {
    currentToken = localStorage.getItem('churras_token');
    currentEmail = localStorage.getItem('churras_email');
    const currentName = localStorage.getItem('churras_name') || 'Churrasqueiro';

    if (!currentToken) {
        restaurarRascunhoAuth();
        showView('auth-view');
        return;
    }

    // main-view começa "active" no HTML estático (padrão da própria página, antes de qualquer JS
    // rodar) -- esconde as duas views enquanto valida, senão o padrão estático some por baixo
    // durante o await e mostra main-view vazia por um instante mesmo com token inválido.
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));

    // Valida a sessão de verdade (chamada à API) ANTES de mostrar main-view -- um token presente
    // no localStorage não significa que ainda é válido. Se for inválido, carregarHistorico() já
    // chama logout(), que re-executa checkAuth() e cai no branch acima.
    const sessaoValida = await carregarHistorico();
    if (!sessaoValida) return;

    showView('main-view');
    iniciarNotificacoes();
    // Sempre atualiza mesmo se currentEmail vier vazio -- senão um login sem e-mail (ex:
    // Google antes do fix) deixa o texto de uma sessão anterior na tela.
    const profileEmail = document.getElementById('profile-email');
    if (profileEmail) profileEmail.textContent = currentEmail || '';
    const profileNome = document.getElementById('profile-nome');
    if (profileNome) profileNome.textContent = currentName;
    const profileTag = document.getElementById('profile-tag');
    if (profileTag) profileTag.textContent = (localStorage.getItem('churras_login_google') === '1' || localStorage.getItem('churras_foto')) ? 'Login com Google' : 'Login com e-mail';
    const greetingEl = document.getElementById('home-greeting');
    if (greetingEl) {
        greetingEl.textContent = `Bem-vindo, ${currentName}!`;
    }

    const profileAdminLink = document.getElementById('profile-admin-link');
    const isSuperAdmin = localStorage.getItem('isSuperAdmin') === 'true';
    if (profileAdminLink) {
        profileAdminLink.style.display = isSuperAdmin ? 'flex' : 'none';
    }

    const profileDeleteAccount = document.getElementById('profile-delete-account');
    if (profileDeleteAccount) {
        profileDeleteAccount.style.display = isSuperAdmin ? 'none' : 'flex';
    }
    ['profile-conta-titulo', 'profile-conta-lista'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = isSuperAdmin ? 'none' : '';
    });
    atualizarTextoItemSenha();

    atualizarAvatar();
    navigate(secaoSalva());
    definirDicaDoDia();
    atualizarTextoFeedbackPerfil();
}

function definirHintCadastro(visivel) {
    const hint = document.getElementById('auth-register-hint');
    if (!hint) return;
    hint.style.display = visivel ? 'block' : 'none';
    if (visivel) hint.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function irParaCadastroComDados() {
    switchAuthTab('register');
    document.getElementById('auth-name').focus();
}

function switchAuthTab(mode) {
    currentAuthMode = mode;
    definirHintCadastro(false);
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const nameContainer = document.getElementById('auth-name-container');
    const submitBtn = document.getElementById('auth-submit-btn');
    const errorMsg = document.getElementById('auth-error-msg');
    
    errorMsg.textContent = '';
    
    const passwordInput = document.getElementById('auth-password');
    if (passwordInput) {
        passwordInput.type = 'password';
    }
    const toggleIcon = document.getElementById('password-toggle-icon');
    if (toggleIcon) {
        toggleIcon.textContent = 'visibility';
    }

    const esqueciSenhaLink = document.getElementById('esqueci-senha-link');
    const googleBtnText = document.getElementById('google-btn-text');

    if (mode === 'login') {
        tabLogin.classList.add('active');
        tabRegister.classList.remove('active');
        nameContainer.style.display = 'none';
        document.getElementById('auth-name').required = false;
        submitBtn.textContent = 'Entrar';
        if (esqueciSenhaLink) esqueciSenhaLink.style.display = 'block';
        if (googleBtnText) googleBtnText.textContent = 'Continuar com o Google';
    } else {
        tabLogin.classList.remove('active');
        tabRegister.classList.add('active');
        nameContainer.style.display = 'block';
        document.getElementById('auth-name').required = true;
        submitBtn.textContent = 'Registrar';
        if (esqueciSenhaLink) esqueciSenhaLink.style.display = 'none';
        if (googleBtnText) googleBtnText.textContent = 'Cadastrar com o Google';
    }
}

const CHAVE_RASCUNHO_AUTH = 'churrasdora_auth_rascunho';

function salvarRascunhoAuth() {
    // Nunca incluir a senha aqui -- só nome/email, mesmo em sessionStorage.
    try {
        sessionStorage.setItem(CHAVE_RASCUNHO_AUTH, JSON.stringify({
            aba: currentAuthMode,
            nome: document.getElementById('auth-name').value,
            email: document.getElementById('auth-email').value
        }));
    } catch (e) {}
}

function restaurarRascunhoAuth() {
    let rascunho = null;
    try {
        const bruto = sessionStorage.getItem(CHAVE_RASCUNHO_AUTH);
        if (bruto) rascunho = JSON.parse(bruto);
    } catch (e) {}

    switchAuthTab(rascunho && rascunho.aba === 'register' ? 'register' : 'login');

    if (rascunho) {
        if (rascunho.nome) document.getElementById('auth-name').value = rascunho.nome;
        if (rascunho.email) document.getElementById('auth-email').value = rascunho.email;
    }
}

function limparRascunhoAuth() {
    try { sessionStorage.removeItem(CHAVE_RASCUNHO_AUTH); } catch (e) {}
}

function abrirEsqueciSenha(event) {
    if (event) event.preventDefault();
    document.getElementById('forgot-password-email').value = document.getElementById('auth-email').value || '';
    document.getElementById('forgot-password-msg').textContent = '';
    document.getElementById('forgot-password-modal').classList.add('active');
}

function fecharEsqueciSenha() {
    document.getElementById('forgot-password-modal').classList.remove('active');
}

async function enviarEsqueciSenha() {
    const email = document.getElementById('forgot-password-email').value.trim();
    const msgEl = document.getElementById('forgot-password-msg');
    msgEl.textContent = '';

    if (!email) {
        msgEl.textContent = 'Digite seu e-mail.';
        return;
    }

    const btn = document.getElementById('btn-enviar-esqueci-senha');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Enviando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/auth/esqueci-senha`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email })
        });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            msgEl.textContent = data.mensagem || 'Não foi possível enviar o link. Tente de novo.';
            return;
        }
        fecharEsqueciSenha();
        mostrarLinkEnviado(email, true);
    } catch (err) {
        msgEl.textContent = 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// Client ID do Google NÃO é segredo -- é seguro deixar exposto no front (assim o Google Identity
// Services sempre funciona).
const GOOGLE_CLIENT_ID = '869056646769-predukbi8n05t6dh002puairu8nl2b42.apps.googleusercontent.com';

// O Google bloqueia de propósito login OAuth/GIS dentro de WebView -- por isso o app nativo usa o
// caminho de renderGoogleButtonNativo/handleGoogleLoginNativo (plugin nativo), não o script GIS
// do site.
function estaNoAppNativo() {
    return typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform && Capacitor.isNativePlatform();
}

function initGoogleSignIn() {
    if (estaNoAppNativo()) {
        renderGoogleButtonNativo();
        return;
    }
    if (!window.google?.accounts?.id || !GOOGLE_CLIENT_ID) return;
    google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleGoogleCredentialResponse,
    });
    renderGoogleButton();

    // GIS exige largura em pixel fixo (não aceita "100%") -- por isso recria o botão no resize.
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(renderGoogleButton, 200);
    });
}

// Botão do Google é um iframe do próprio Google (não segue nosso CSS) -- recria com o tema certo
// toda vez que o tema mudar.
function renderGoogleButton() {
    if (estaNoAppNativo()) return;
    const container = document.getElementById('google-signin-container');
    const wrapper = document.querySelector('.google-signin-wrapper');
    const bloco = document.getElementById('auth-google-block');
    if (!container || !wrapper || !window.google?.accounts?.id || !GOOGLE_CLIENT_ID) return;
    if (bloco) bloco.style.display = '';

    // Iframe fica quase invisível de propósito (ver .google-signin-overlay em styles.css) -- só
    // serve pra cobrir o botão visual (.google-btn-visual) com o tamanho certo.
    container.innerHTML = '';
    google.accounts.id.renderButton(container, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'rectangular',
        width: Math.min(wrapper.clientWidth || 320, 400),
    });
}

async function handleGoogleCredentialResponse(response) {
    try {
        const res = await fetch(`${API_URL}/auth/google`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential: response.credential })
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
            processarLoginBemSucedido(data, data.email || '');
        } else {
            showToast(data.mensagem || 'Não foi possível entrar com o Google.', 'error');
        }
    } catch (err) {
        showToast('Erro de conexão com o servidor.', 'error');
    }
}

// No app nativo não existe iframe do Google -- o botão visual (.google-btn-visual) vira o botão
// de verdade, chamando o plugin nativo direto.
function renderGoogleButtonNativo() {
    if (typeof window.loginComGoogleNativo !== 'function') return; // build antiga do app, sem o plugin
    const bloco = document.getElementById('auth-google-block');
    const botaoVisual = document.querySelector('.google-btn-visual');
    if (!bloco || !botaoVisual) return;
    bloco.style.display = '';
    botaoVisual.removeAttribute('tabindex');
    botaoVisual.removeAttribute('aria-hidden');
    botaoVisual.onclick = handleGoogleLoginNativo;
}

async function handleGoogleLoginNativo() {
    const botaoVisual = document.querySelector('.google-btn-visual');
    const textoEl = document.getElementById('google-btn-text');
    const textoOriginal = textoEl?.textContent;
    try {
        if (botaoVisual) botaoVisual.disabled = true;
        if (textoEl) textoEl.textContent = 'Entrando...';
        const idToken = await window.loginComGoogleNativo();
        await handleGoogleCredentialResponse({ credential: idToken });
    } catch (err) {
        showToast('Não foi possível entrar com o Google.', 'error');
    } finally {
        if (botaoVisual) botaoVisual.disabled = false;
        if (textoEl && textoOriginal) textoEl.textContent = textoOriginal;
    }
}

function processarLoginBemSucedido(data, email) {
    esquecerSecaoSalva();
    localStorage.setItem('churras_token', data.token);
    localStorage.setItem('churras_email', email);
    localStorage.setItem('churras_name', data.nome || 'Churrasqueiro');
    localStorage.setItem('churras_tem_senha', data.temSenha === false ? 'false' : 'true');
    if (data.foto) localStorage.setItem('churras_foto', data.foto);
    else localStorage.removeItem('churras_foto');
    // Só a resposta do login com Google traz a chave "foto" (mesmo null).
    if ('foto' in data) localStorage.setItem('churras_login_google', '1');
    else localStorage.removeItem('churras_login_google');
    limparRascunhoAuth();

    if (data.isSuperAdmin) {
        localStorage.setItem('isSuperAdmin', 'true');
        window.location.href = 'c2lmbbva.html';
        return;
    } else {
        localStorage.removeItem('isSuperAdmin');
    }

    const authForm = document.getElementById('auth-form');
    if (authForm) authForm.reset();

    const passwordInput = document.getElementById('auth-password');
    if (passwordInput) {
        passwordInput.type = 'password';
    }
    const toggleIcon = document.getElementById('password-toggle-icon');
    if (toggleIcon) {
        toggleIcon.textContent = 'visibility';
    }

    showToast('Login realizado com sucesso! Bem-vindo.', 'success');
    checkAuth();
}

async function handleAuthSubmit(event) {
    event.preventDefault();
    const email = document.getElementById('auth-email').value;
    const password = document.getElementById('auth-password').value;
    const errorMsg = document.getElementById('auth-error-msg');
    const submitBtn = document.getElementById('auth-submit-btn');
    
    errorMsg.textContent = '';
    definirHintCadastro(false);

    let nome = '';
    if (currentAuthMode === 'register') {
        nome = document.getElementById('auth-name').value;
    }
    
    const originalText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = currentAuthMode === 'login' ? 'Entrando...' : 'Registrando...';
    
    const endpoint = currentAuthMode === 'login' ? `${API_URL}/auth/login` : `${API_URL}/auth/registrar`;
    const payload = currentAuthMode === 'login' ? { email, password } : { nome, email, password };
    
    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });
        
        if (res.ok) {
            const data = await res.json();
            if (currentAuthMode === 'login') {
                processarLoginBemSucedido(data, email);
            } else {
                showToast('Cadastro realizado com sucesso! Faça login com a conta criada.', 'success');
                switchAuthTab('login');
                document.getElementById('auth-password').value = '';
                salvarRascunhoAuth();
            }
        } else {
            const errorData = await res.json().catch(() => null);
            let errMsg = 'Erro ao realizar a operação. Verifique seus dados.';
            if (Array.isArray(errorData)) {
                errMsg = errorData.map(err => err.description).join(' ');
            } else if (errorData?.mensagem || errorData?.message) {
                errMsg = errorData.mensagem || errorData.message;
            }
            errorMsg.textContent = errMsg;
            showToast(errMsg, 'error');
            // Aparece em TODO 401 de login, não só quando a conta não existe: o backend responde igual
            // pros dois casos de propósito (evita descobrir quais e-mails têm conta).
            if (currentAuthMode === 'login' && res.status === 401) definirHintCadastro(true);
        }
    } catch (err) {
        console.error(err);
        const errMsg = 'Erro de conexão com o servidor.';
        errorMsg.textContent = errMsg;
        showToast(errMsg, 'error');
    } finally {
        submitBtn.disabled = false;
        // Usa currentAuthMode, não originalText -- um cadastro bem-sucedido troca a aba pra
        // "login" antes daqui, e o texto original ficaria preso em "Registrar".
        submitBtn.textContent = currentAuthMode === 'login' ? 'Entrar' : 'Registrar';
    }
}

function logout(mensagem = 'Sessão encerrada com sucesso.') {
    esquecerSecaoSalva();
    localStorage.removeItem('churras_token');
    localStorage.removeItem('churras_email');
    localStorage.removeItem('churras_name');
    localStorage.removeItem('churras_tem_senha');
    localStorage.removeItem('churras_foto');
    localStorage.removeItem('churras_login_google');

    churrascosCarregados = [];
    cacheConvidados.clear();
    pixPadrao = null;
    churrascoEditandoId = null;
    meuFeedbackCache = null;
    limparEstadoNotificacoes();

    document.getElementById('auth-form').reset();
    document.getElementById('churrasco-form').reset();
    limparErrosFormulario();
    definirDuracaoEvento(4);
    resetarAccordion();
    combosCache = null;
    produtosGenericosCache = null;
    definirSelecaoGenericos([]);
    Object.keys(comboBaseDoChurrasco).forEach(k => { delete comboBaseDoChurrasco[k]; });
    resetarCombosFormulario();

    showToast(mensagem, 'success');
    checkAuth();
}

function abrirConfirmacaoLogout() {
    document.getElementById('logout-modal').classList.add('active');
}

function fecharConfirmacaoLogout() {
    document.getElementById('logout-modal').classList.remove('active');
}

function confirmarLogout() {
    document.getElementById('logout-modal').classList.remove('active');
    logout();
}

const PALAVRA_CONFIRMACAO_EXCLUIR_CONTA = 'EXCLUIR';

function abrirExclusaoConta() {
    document.getElementById('delete-account-password').value = '';
    document.getElementById('delete-account-confirmacao').value = '';
    document.getElementById('delete-account-error-msg').textContent = '';

    const temSenha = localStorage.getItem('churras_tem_senha') !== 'false';
    document.getElementById('delete-account-password-field').style.display = temSenha ? '' : 'none';
    document.getElementById('delete-account-sem-senha-aviso').style.display = temSenha ? 'none' : '';

    atualizarBotaoExcluirConta();

    document.getElementById('delete-account-modal').classList.add('active');
}

function fecharExclusaoConta() {
    document.getElementById('delete-account-modal').classList.remove('active');
}

function atualizarBotaoExcluirConta() {
    const temSenha = localStorage.getItem('churras_tem_senha') !== 'false';
    const btn = document.getElementById('btn-confirmar-excluir-conta');
    if (temSenha) {
        btn.disabled = false;
        return;
    }
    const digitado = document.getElementById('delete-account-confirmacao').value.trim();
    const correto = digitado === PALAVRA_CONFIRMACAO_EXCLUIR_CONTA;
    btn.disabled = !correto;

    // Checa maiúsculas/minúsculas ANTES do prefixo -- um texto certo só com case errado também
    // "é prefixo de si mesmo", então checar prefixo primeiro escondia esse aviso.
    const errorMsg = document.getElementById('delete-account-error-msg');
    if (!digitado || correto) {
        errorMsg.textContent = '';
    } else if (digitado.toUpperCase() === PALAVRA_CONFIRMACAO_EXCLUIR_CONTA) {
        errorMsg.textContent = `Digite em letras maiúsculas: ${PALAVRA_CONFIRMACAO_EXCLUIR_CONTA}.`;
    } else if (PALAVRA_CONFIRMACAO_EXCLUIR_CONTA.startsWith(digitado.toUpperCase())) {
        errorMsg.textContent = '';
    } else {
        errorMsg.textContent = `Confira se digitou "${PALAVRA_CONFIRMACAO_EXCLUIR_CONTA}" corretamente.`;
    }
}

async function confirmarExclusaoConta() {
    const temSenha = localStorage.getItem('churras_tem_senha') !== 'false';
    const senha = document.getElementById('delete-account-password').value;
    const errorMsg = document.getElementById('delete-account-error-msg');
    errorMsg.textContent = '';

    if (temSenha && !senha) {
        errorMsg.textContent = 'Digite sua senha para confirmar.';
        return;
    }
    if (!temSenha && document.getElementById('delete-account-confirmacao').value.trim() !== PALAVRA_CONFIRMACAO_EXCLUIR_CONTA) {
        errorMsg.textContent = `Digite "${PALAVRA_CONFIRMACAO_EXCLUIR_CONTA}" para confirmar.`;
        return;
    }

    const btn = document.getElementById('btn-confirmar-excluir-conta');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Excluindo...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/auth/excluir-conta`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({ password: senha })
        });

        const data = await res.json().catch(() => ({}));

        if (res.ok) {
            fecharExclusaoConta();
            logout('Conta excluída com sucesso.');
        } else {
            errorMsg.textContent = data.mensagem || 'Não foi possível excluir a conta.';
        }
    } catch (err) {
        errorMsg.textContent = 'Erro de conexão com o servidor.';
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

function cabecalhosAutenticados() {
    return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` };
}

function atualizarNomeNaTela(nome) {
    const profileNome = document.getElementById('profile-nome');
    if (profileNome) profileNome.textContent = nome;
    const greetingEl = document.getElementById('home-greeting');
    if (greetingEl) greetingEl.textContent = `Bem-vindo, ${nome}!`;
}

function abrirAlterarNome() {
    document.getElementById('alterar-nome-valor').value = localStorage.getItem('churras_name') || '';
    document.getElementById('alterar-nome-error-msg').textContent = '';
    document.getElementById('alterar-nome-modal').classList.add('active');
}

function fecharAlterarNome() {
    document.getElementById('alterar-nome-modal').classList.remove('active');
}

let salvandoNome = false;
async function confirmarAlterarNome() {
    if (salvandoNome) return;
    const nome = document.getElementById('alterar-nome-valor').value.trim();
    const errorMsg = document.getElementById('alterar-nome-error-msg');
    errorMsg.textContent = '';

    if (nome.length < 2 || nome.length > 60) {
        errorMsg.textContent = 'Informe um nome com 2 a 60 caracteres.';
        return;
    }

    const btn = document.getElementById('btn-confirmar-alterar-nome');
    const originalText = btn.innerHTML;
    salvandoNome = true;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/auth/nome`, {
            method: 'PUT',
            headers: cabecalhosAutenticados(),
            body: JSON.stringify({ nome })
        });

        if (res.status === 401) {
            fecharAlterarNome();
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }

        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            currentToken = data.token;
            localStorage.setItem('churras_token', data.token);
            localStorage.setItem('churras_name', data.nome);
            atualizarNomeNaTela(data.nome);
            fecharAlterarNome();
            showToast('Nome alterado.', 'success');
        } else {
            errorMsg.textContent = data.mensagem || 'Não foi possível alterar o nome.';
        }
    } catch (err) {
        errorMsg.textContent = 'Erro de conexão com o servidor.';
    } finally {
        salvandoNome = false;
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

function alternarVisibilidadeSenha(botao) {
    const input = botao.parentElement.querySelector('input');
    const icone = botao.querySelector('.material-symbols-outlined');
    const mostrar = input.type === 'password';
    input.type = mostrar ? 'text' : 'password';
    icone.textContent = mostrar ? 'visibility_off' : 'visibility';
}

function contaTemSenha() {
    return localStorage.getItem('churras_tem_senha') !== 'false';
}

function atualizarTextoItemSenha() {
    const texto = document.getElementById('profile-item-senha-texto');
    if (texto) texto.textContent = contaTemSenha() ? 'Alterar senha' : 'Definir senha';
}

function abrirAlterarSenha() {
    const temSenha = contaTemSenha();
    ['alterar-senha-atual', 'alterar-senha-nova', 'alterar-senha-confirmar'].forEach(id => {
        const input = document.getElementById(id);
        input.value = '';
        input.type = 'password';
        input.parentElement.querySelector('.material-symbols-outlined').textContent = 'visibility';
    });
    document.getElementById('alterar-senha-error-msg').textContent = '';
    document.getElementById('alterar-senha-titulo').textContent = temSenha ? 'Alterar Senha' : 'Definir Senha';
    document.getElementById('alterar-senha-intro').textContent = temSenha
        ? 'Por segurança, confirme sua senha atual antes de escolher a nova.'
        : 'Sua conta usa login com Google e ainda não tem senha. Escolha uma pra também poder entrar com e-mail e senha.';
    document.getElementById('alterar-senha-atual-bloco').style.display = temSenha ? '' : 'none';
    document.getElementById('btn-definir-por-email').style.display = temSenha ? 'none' : '';
    document.getElementById('btn-confirmar-alterar-senha').textContent = 'Salvar';
    document.getElementById('alterar-senha-modal').classList.add('active');
}

function fecharAlterarSenha() {
    document.getElementById('alterar-senha-modal').classList.remove('active');
    ['alterar-senha-atual', 'alterar-senha-nova', 'alterar-senha-confirmar'].forEach(id => {
        document.getElementById(id).value = '';
    });
}

const LINK_ENVIADO_FECHA_MS = 10000;
let linkEnviadoTimeoutId = null;

// generico = true quando não dá pra afirmar que o e-mail tem conta (fluxo da tela de login).
function mostrarLinkEnviado(email, generico) {
    document.getElementById('link-enviado-texto').textContent = generico
        ? 'Se o e-mail abaixo estiver cadastrado, enviamos um link de redefinição de senha.'
        : 'Enviamos um link de redefinição de senha para:';
    document.getElementById('link-enviado-email').textContent = email;

    const barra = document.getElementById('link-enviado-barra');
    barra.classList.remove('rodando');
    void barra.offsetWidth;
    barra.classList.add('rodando');

    document.getElementById('link-enviado-modal').classList.add('active');
    clearTimeout(linkEnviadoTimeoutId);
    linkEnviadoTimeoutId = setTimeout(fecharLinkEnviado, LINK_ENVIADO_FECHA_MS);
}

function fecharLinkEnviado() {
    clearTimeout(linkEnviadoTimeoutId);
    document.getElementById('link-enviado-modal').classList.remove('active');
}

async function enviarLinkSenhaPeloPerfil() {
    const errorMsg = document.getElementById('alterar-senha-error-msg');
    errorMsg.textContent = '';
    try {
        const res = await fetch(`${API_URL}/auth/esqueci-senha`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: currentEmail })
        });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            errorMsg.textContent = data.mensagem || 'Não foi possível enviar o link. Tente de novo.';
            return;
        }
        fecharAlterarSenha();
        mostrarLinkEnviado(currentEmail, false);
    } catch (err) {
        errorMsg.textContent = 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
    }
}

let salvandoSenha = false;
async function confirmarAlterarSenha() {
    if (salvandoSenha) return;

    const temSenha = contaTemSenha();
    const senhaAtual = document.getElementById('alterar-senha-atual').value;
    const novaSenha = document.getElementById('alterar-senha-nova').value;
    const confirmar = document.getElementById('alterar-senha-confirmar').value;
    const errorMsg = document.getElementById('alterar-senha-error-msg');
    errorMsg.textContent = '';

    if (temSenha && !senhaAtual) {
        errorMsg.textContent = 'Digite sua senha atual.';
        return;
    }
    if (!novaSenha) {
        errorMsg.textContent = 'Digite a nova senha.';
        return;
    }
    if (novaSenha !== confirmar) {
        errorMsg.textContent = 'As senhas novas não são iguais.';
        return;
    }
    if (temSenha && novaSenha === senhaAtual) {
        errorMsg.textContent = 'A nova senha precisa ser diferente da atual.';
        return;
    }

    const btn = document.getElementById('btn-confirmar-alterar-senha');
    const originalText = btn.innerHTML;
    salvandoSenha = true;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/auth/${temSenha ? 'alterar-senha' : 'definir-senha'}`, {
            method: 'POST',
            headers: cabecalhosAutenticados(),
            body: JSON.stringify(temSenha ? { senhaAtual, novaSenha } : { novaSenha })
        });

        if (res.status === 401) {
            fecharAlterarSenha();
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }

        const data = await res.json().catch(() => ({}));
        if (res.ok) {
            if (data.token) {
                currentToken = data.token;
                localStorage.setItem('churras_token', data.token);
            }
            if (!temSenha) {
                localStorage.setItem('churras_tem_senha', 'true');
                atualizarTextoItemSenha();
            }
            fecharAlterarSenha();
            showToast(temSenha
                ? 'Senha alterada. Seus outros aparelhos foram desconectados.'
                : 'Senha definida. Agora você também pode entrar com e-mail e senha.', 'success');
        } else {
            errorMsg.textContent = data.mensagem || 'Não foi possível salvar a senha.';
        }
    } catch (err) {
        errorMsg.textContent = 'Erro de conexão com o servidor.';
    } finally {
        salvandoSenha = false;
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

let feedbackEstrelasSelecionadas = 0;
const FEEDBACK_LABELS_ESTRELAS = { 1: 'Muito ruim', 2: 'Ruim', 3: 'Regular', 4: 'Bom', 5: 'Muito bom' };

let feedbackJaExiste = false;

let feedbackAbertoAutomaticamente = false;
const COOLDOWN_POPUP_FEEDBACK_MS = 24 * 60 * 60 * 1000;

let meuFeedbackCache = null;
let meuFeedbackPromise = null;

async function obterMeuFeedback() {
    if (meuFeedbackCache) return meuFeedbackCache;
    if (!currentToken) return null;

    if (!meuFeedbackPromise) {
        meuFeedbackPromise = fetch(`${API_URL}/feedback/meu`, {
            headers: { 'Authorization': `Bearer ${currentToken}` }
        })
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                meuFeedbackCache = data;
                return data;
            })
            .catch(e => {
                console.error('Erro ao buscar feedback existente:', e);
                return null;
            })
            .finally(() => {
                meuFeedbackPromise = null;
            });
    }

    return meuFeedbackPromise;
}

async function atualizarTextoFeedbackPerfil() {
    const textoEl = document.getElementById('profile-feedback-text');
    const subEl = document.getElementById('profile-feedback-sub');
    if (!textoEl) return;

    const data = await obterMeuFeedback();
    if (!data) return;
    textoEl.textContent = data.existe ? 'Editar feedback' : 'Enviar feedback';
    if (subEl) subEl.textContent = data.existe ? 'Obrigado pela avaliação! Quer atualizá-la?' : 'Sua opinião ajuda a melhorar o Churrasdora';
}

async function abrirFeedback() {
    feedbackEstrelasSelecionadas = 0;
    document.getElementById('feedback-mensagem').value = '';
    document.getElementById('feedback-estrelas-erro').textContent = '';
    atualizarEstrelasFeedback(0);
    atualizarLabelEstrelasFeedback(0);

    const titleEl = document.getElementById('feedback-modal-title');
    const btnSubmit = document.getElementById('btn-enviar-feedback');

    if (titleEl) titleEl.textContent = 'Enviar Feedback';
    if (btnSubmit) btnSubmit.innerHTML = 'Enviar';
    feedbackJaExiste = false;

    document.getElementById('feedback-modal').classList.add('active');

    const data = await obterMeuFeedback();
    if (data && data.existe) {
        feedbackJaExiste = true;
        feedbackEstrelasSelecionadas = data.estrelas;
        document.getElementById('feedback-mensagem').value = data.mensagem || '';
        atualizarEstrelasFeedback(data.estrelas);
        atualizarLabelEstrelasFeedback(data.estrelas);

        if (titleEl) titleEl.textContent = 'Editar Sua Avaliação';
        if (btnSubmit) btnSubmit.innerHTML = 'Enviar Novamente';
    }
}

function fecharFeedback() {
    document.getElementById('feedback-modal').classList.remove('active');
    if (feedbackAbertoAutomaticamente) {
        localStorage.setItem('churras_feedback_popup_adiado_ate', String(Date.now() + COOLDOWN_POPUP_FEEDBACK_MS));
        feedbackAbertoAutomaticamente = false;
    }
}

async function abrirFeedbackAutomatico() {
    await abrirFeedback();
    feedbackAbertoAutomaticamente = true;
}

async function considerarPopupAvaliacao(totalChurrascosAntesDeCriar) {
    if (totalChurrascosAntesDeCriar < 1) return;

    const cooldownAte = parseInt(localStorage.getItem('churras_feedback_popup_adiado_ate') || '0', 10);
    if (Date.now() < cooldownAte) return;

    const feedback = await obterMeuFeedback();
    if (feedback && feedback.existe) return;

    setTimeout(abrirFeedbackAutomatico, 1500);
}

let feedbackObrigadoTimeoutId = null;

function fecharObrigadoFeedback() {
    clearTimeout(feedbackObrigadoTimeoutId);
    document.getElementById('feedback-obrigado-modal').classList.remove('active');
}

function atualizarEstrelasFeedback(quantidade) {
    document.querySelectorAll('#feedback-star-rating .material-symbols-outlined').forEach(estrela => {
        const valor = Number(estrela.dataset.estrela);
        estrela.classList.toggle('filled', valor <= quantidade);
    });
}

function atualizarLabelEstrelasFeedback(quantidade) {
    const label = document.getElementById('feedback-star-label');
    if (!label) return;
    label.textContent = FEEDBACK_LABELS_ESTRELAS[quantidade] || ' ';
}

function selecionarEstrelasFeedback(quantidade) {
    feedbackEstrelasSelecionadas = quantidade;
    document.getElementById('feedback-estrelas-erro').textContent = '';
    atualizarEstrelasFeedback(quantidade);
    atualizarLabelEstrelasFeedback(quantidade);
}

async function enviarFeedback() {
    const errorMsg = document.getElementById('feedback-estrelas-erro');
    errorMsg.textContent = '';

    if (feedbackEstrelasSelecionadas < 1) {
        errorMsg.textContent = 'Selecione de 1 a 5 estrelas.';
        return;
    }

    const mensagem = document.getElementById('feedback-mensagem').value.trim();
    const btn = document.getElementById('btn-enviar-feedback');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/feedback`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentToken}`
            },
            body: JSON.stringify({ estrelas: feedbackEstrelasSelecionadas, mensagem: mensagem || null })
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.');
            return;
        }

        const data = await res.json().catch(() => ({}));

        if (res.ok) {
            fecharFeedback();
            const textoObrigado = document.getElementById('feedback-obrigado-texto');
            if (textoObrigado) {
                textoObrigado.textContent = feedbackJaExiste
                    ? 'Sua avaliação foi atualizada! Obrigado por nos contar como está sendo sua experiência agora.'
                    : 'Recebemos seu feedback! Ele nos ajuda a melhorar o Churrasdora.';
            }
            meuFeedbackCache = { existe: true, estrelas: feedbackEstrelasSelecionadas, mensagem: mensagem || null };
            atualizarTextoFeedbackPerfil();
            document.getElementById('feedback-obrigado-modal').classList.add('active');
            clearTimeout(feedbackObrigadoTimeoutId);
            feedbackObrigadoTimeoutId = setTimeout(fecharObrigadoFeedback, 5000);
        } else {
            errorMsg.textContent = data.mensagem || 'Não foi possível salvar seu feedback.';
        }
    } catch (err) {
        errorMsg.textContent = 'Erro de conexão com o servidor.';
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

function togglePasswordVisibility() {
    const passwordInput = document.getElementById('auth-password');
    const toggleIcon = document.getElementById('password-toggle-icon');
    
    if (passwordInput && toggleIcon) {
        if (passwordInput.type === 'password') {
            passwordInput.type = 'text';
            toggleIcon.textContent = 'visibility_off';
        } else {
            passwordInput.type = 'password';
            toggleIcon.textContent = 'visibility';
        }
    }
}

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
    return !!currentToken && localStorage.getItem('isSuperAdmin') !== 'true';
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

function acaoDaNotificacao(n) {
    if (!n.destino) return null;
    if (n.destino.startsWith('churrasco:')) return { texto: 'Ver churrasco', dica: 'Abrir os detalhes do churrasco' };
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
                <span class="material-symbols-outlined">notifications</span>
                <strong>Nenhuma notificação por aqui</strong>
                Avisos dos seus churrascos e novidades do Churrasdora aparecem aqui.
            </div>`;
        return;
    }

    lista.innerHTML = notificacoes.map(n => {
        const tipo = ICONE_NOTIFICACAO[n.tipo] ? n.tipo : 'churrasco';
        const acao = acaoDaNotificacao(n);
        return `
            <div class="sino-item sino-tipo-${tipo}${n.lida ? '' : ' nao-lida'}" role="button" tabindex="0" data-sino-id="${escapeAttr(n.id)}"${acao ? ` title="${escapeAttr(acao.dica)}"` : ''}>
                <span class="sino-icone"><span class="material-symbols-outlined">${ICONE_NOTIFICACAO[tipo]}</span></span>
                <div class="sino-corpo">
                    ${tipo === 'novidade' ? '<span class="sino-etiqueta">Novidade</span>' : ''}
                    <div class="sino-titulo">${n.lida ? '' : '<span class="sino-ponto"></span>'}<span class="sino-titulo-texto">${escapeHtml(n.titulo)}</span></div>
                    <div class="sino-texto">${escapeHtml(n.texto)}</div>
                    <div class="sino-rodape-item"><span>${tempoRelativo(n.data)}</span>${acao ? `<span class="sino-acao">${escapeHtml(acao.texto)}<span class="material-symbols-outlined">chevron_right</span></span>` : ''}</div>
                </div>
                <button type="button" class="sino-remover" data-sino-remover="${escapeAttr(n.id)}" aria-label="Remover notificação" title="Remover">
                    <span class="material-symbols-outlined">close</span>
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

    if (n.destino.startsWith('churrasco:')) {
        await abrirChurrascoPorId(n.destino.slice('churrasco:'.length));
    } else if (DESTINOS_NOTIFICACAO[n.destino]) {
        navigate(DESTINOS_NOTIFICACAO[n.destino].secao);
    }
}

async function abrirChurrascoPorId(id) {
    let churras = churrascosCarregados.find(c => c.id === id);
    if (!churras) {
        try {
            const res = await fetch(`${API_URL}/churrasco/${encodeURIComponent(id)}`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
            if (res.ok) churras = await res.json();
        } catch (err) {
            churras = null;
        }
    }
    if (!churras) {
        showToast('Esse churrasco não existe mais.', 'error');
        return;
    }
    abrirDetalhes(churras);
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

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icon = type === 'success' ? 'check_circle' : 'error';
    
    toast.innerHTML = `
        <span class="material-symbols-outlined toast-icon">${icon}</span>
        <div class="toast-message">${escapeHtml(message)}</div>
    `;

    container.appendChild(toast);

    // Force reflow
    toast.offsetHeight;

    toast.classList.add('show');

    setTimeout(() => {
        toast.classList.remove('show');
        toast.addEventListener('transitionend', () => {
            toast.remove();
        });
    }, 4000);
}

// Ação some da tela na hora, mas só é confirmada no servidor (aoConfirmar) se a pessoa deixar
// os `duracaoMs` passarem sem clicar em "Desfazer" (aoDesfazer). "nome" (variável, trunca com
// reticências) e "sufixo" (fixo, sempre visível por inteiro) ficam em spans separados.
function showUndoToast(nome, sufixo, aoDesfazer, aoConfirmar, duracaoMs = 5000) {
    const container = document.getElementById('toast-container');
    if (!container) { aoConfirmar(); return; }

    const toast = document.createElement('div');
    toast.className = 'toast toast-undo';
    toast.style.setProperty('--toast-undo-duracao', `${duracaoMs}ms`);
    toast.innerHTML = `
        <span class="material-symbols-outlined toast-icon">delete</span>
        <div class="toast-message">
            <span class="toast-message-nome">"${escapeHtml(nome)}"</span>
            <span class="toast-message-sufixo">${escapeHtml(sufixo)}</span>
        </div>
        <button type="button" class="toast-undo-btn">Desfazer</button>
        <div class="toast-undo-progress"></div>
    `;

    container.appendChild(toast);
    toast.offsetHeight;
    toast.classList.add('show');

    let jaResolvido = false;

    function fecharToast() {
        toast.classList.remove('show');
        toast.addEventListener('transitionend', () => toast.remove());
    }

    const timer = setTimeout(() => {
        if (jaResolvido) return;
        jaResolvido = true;
        fecharToast();
        aoConfirmar();
    }, duracaoMs);

    toast.querySelector('.toast-undo-btn').addEventListener('click', () => {
        if (jaResolvido) return;
        jaResolvido = true;
        clearTimeout(timer);
        fecharToast();
        aoDesfazer();
    });
}

function showAvisoDesfazer(texto, aoDesfazer, duracaoMs = 8000) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'toast toast-undo toast-aviso';
    toast.style.setProperty('--toast-undo-duracao', `${duracaoMs}ms`);
    toast.innerHTML = `
        <span class="material-symbols-outlined toast-icon">check_circle</span>
        <div class="toast-message"><span class="toast-message-nome"></span></div>
        <button type="button" class="toast-undo-btn">Desfazer</button>
        <div class="toast-undo-progress"></div>
    `;
    toast.querySelector('.toast-message-nome').textContent = texto;

    container.appendChild(toast);
    toast.offsetHeight;
    toast.classList.add('show');

    const fechar = () => {
        toast.classList.remove('show');
        toast.addEventListener('transitionend', () => toast.remove());
    };
    const timer = setTimeout(fechar, duracaoMs);
    toast.querySelector('.toast-undo-btn').addEventListener('click', () => {
        clearTimeout(timer);
        fechar();
        aoDesfazer();
    });
}

async function abrirExportacaoWhatsApp() {
    if (!churrascoExibindoModal) return;
    const c = churrascoExibindoModal;
    
    const diasSemana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    let dataStr = 'a definir';
    if (formatarDataEvento(c.dataEvento)) {
        // Correção de timezone para evitar erro no dia
        const d = new Date(c.dataEvento + 'T12:00:00');
        dataStr = `${d.toLocaleDateString('pt-BR')} (${diasSemana[d.getDay()]})`;
    }
    
    const horario = c.horarioEvento ? `${c.horarioEvento}h` : 'a definir';
    const local = c.localEvento || 'a definir';
    
    const convidados = [];
    if (c.convidados.homens > 0) convidados.push(`${c.convidados.homens} Homens`);
    if (c.convidados.mulheres > 0) convidados.push(`${c.convidados.mulheres} Mulheres`);
    if (c.convidados.criancas > 0) convidados.push(`${c.convidados.criancas} Crianças`);
    
    let itensStr = '';
    ordenarItensPorCategoria(c.listaDeCompras).forEach(item => {
        const uni = formatarUnidade(item.quantidade, item.unidadeMedida);
        const quantidade = item.avulso ? '' : ` (${formatarQuantidade(item.quantidade, item.unidadeMedida).replace('.',',')}${uni === 'kg' ? 'kg' : ' ' + uni})`;
        itensStr += `- ${item.nome}${quantidade} : R$ ${formatarMoeda(item.valorAproximado)}\n`;
    });
    
    const divisao = calcularDivisao(c, await convidadosParaDivisao(c.id));

    let texto = `🔥 ${c.nomeEvento} 🔥\n\n`;
    texto += `📅 Data: ${dataStr}\n`;
    texto += `⏰ Horário: ${horario}\n`;
    texto += `📍 Local: ${local}\n\n`;
    texto += `👥 Pessoas: ${convidados.join(', ')}${textoRestricoes(c.convidados)}\n\n`;
    texto += `🍖 CARDÁPIO:\n${itensStr}\n`;
    texto += `💰 Total estimado total: R$ ${formatarMoeda(c.valorTotal)}\n`;
    if (c.dividirConta === false) {
        texto += '🧾 A conta fica por minha conta (sem divisão).\n';
    } else {
        const perfis = perfisDaDivisao(divisao);
        if (perfis.length === 1) {
            texto += `🧾 Valor estimado por pessoa (${divisao.pagantes} ${divisao.pagantes === 1 ? 'pessoa' : 'pessoas'}): ${reais(perfis[0].valor).replace('\u00A0', ' ')}\n`;
        } else {
            perfis.forEach(p => { texto += `${p.bebe && divisao.alcoolSoParaQuemBebe ? '🍺' : '🧾'} ${p.rotulo} (valor por pessoa): ${reais(p.valor).replace('\u00A0', ' ')}\n`; });
        }
        if (divisao.criancasFora > 0) texto += `👶 ${divisao.criancasFora === 1 ? 'A criança não paga' : `As ${divisao.criancasFora} crianças não pagam`} e não entra${divisao.criancasFora === 1 ? '' : 'm'} nessa divisão.\n`;
    }

    document.getElementById('export-modal-titulo').textContent = 'Exportar Evento';
    document.getElementById('export-modal-descricao').textContent = 'Copie o texto abaixo para enviar aos seus convidados:';
    atualizarBotoesAgenda(true);
    document.getElementById('export-textarea').value = texto;
    document.getElementById('export-modal').classList.add('active');
}

function fecharExportacao() {
    document.getElementById('export-modal').classList.remove('active');
    const btn = document.getElementById('btn-copiar-exportacao');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined">content_copy</span> Copiar';
}

function copiarExportacao() {
    const textEl = document.getElementById('export-textarea');
    textEl.select();
    textEl.setSelectionRange(0, 99999);
    navigator.clipboard.writeText(textEl.value).then(() => {
        const btn = document.getElementById('btn-copiar-exportacao');
        if (btn) btn.innerHTML = '<span class="material-symbols-outlined">check</span> Copiado!';
        showToast('Texto copiado para a área de transferência!', 'success');
    }).catch(err => {
        showToast('Erro ao copiar o texto.', 'error');
    });
}

function compartilharWhatsAppDireto() {
    const textEl = document.getElementById('export-textarea');
    if (!textEl || !textEl.value) return;
    const textEncoded = encodeURIComponent(textEl.value);
    window.open(`https://api.whatsapp.com/send?text=${textEncoded}`, '_blank');
}

const DURACAO_PADRAO_AGENDA_HORAS = 4;

function formatarDataAgenda(ms, comHora) {
    const d = new Date(ms);
    const p = n => String(n).padStart(2, '0');
    const dia = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
    return comHora ? `${dia}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}00` : dia;
}

function descricaoDaAgenda(c) {
    const g = c.convidados || {};
    const plural = (n, singular, pluralTexto) => `${n} ${n === 1 ? singular : pluralTexto}`;
    const total = (g.homens || 0) + (g.mulheres || 0) + (g.criancas || 0);
    const grupos = [
        g.homens > 0 ? plural(g.homens, 'homem', 'homens') : null,
        g.mulheres > 0 ? plural(g.mulheres, 'mulher', 'mulheres') : null,
        g.criancas > 0 ? plural(g.criancas, 'criança', 'crianças') : null
    ].filter(Boolean).join(', ');

    const linhas = ['Churrasco planejado no Churrasdora.', ''];
    if (total > 0) linhas.push(`👥 ${plural(total, 'convidado', 'convidados')}: ${grupos}${textoRestricoes(g)}`);

    const carnes = calcularResumoCarnes(c.listaDeCompras || []);
    if (carnes.length > 0) {
        const totalKg = carnes.reduce((soma, r) => soma + r.kg, 0);
        linhas.push(`🍖 Carnes: ${formatarKg(totalKg)} kg (${carnes.map(r => `${r.label} ${formatarKg(r.kg)} kg`).join(', ')})`);
    }
    if (c.valorTotal > 0) linhas.push(`💰 Total estimado: R$ ${formatarMoeda(c.valorTotal)}`);
    return linhas.join('\n');
}

// Horário "flutuante" (sem fuso): a agenda mostra a hora digitada no fuso de quem abre.
function dadosDaAgenda(c) {
    const data = /^(\d{4})-(\d{2})-(\d{2})/.exec(c?.dataEvento || '');
    if (!data) return null;
    const hora = /^(\d{1,2}):(\d{2})/.exec(c.horarioEvento || '');
    const diaInteiro = !hora;
    const inicio = Date.UTC(+data[1], +data[2] - 1, +data[3], hora ? +hora[1] : 0, hora ? +hora[2] : 0);
    const horas = Number(c.duracaoHoras) > 0 ? Number(c.duracaoHoras) : DURACAO_PADRAO_AGENDA_HORAS;
    const fim = diaInteiro ? inicio + 86400000 : inicio + horas * 3600000;
    return {
        diaInteiro,
        inicio: formatarDataAgenda(inicio, !diaInteiro),
        fim: formatarDataAgenda(fim, !diaInteiro),
        titulo: c.nomeEvento || 'Churrasco',
        local: c.localEvento || '',
        descricao: descricaoDaAgenda(c)
    };
}

function escaparTextoIcs(texto) {
    return String(texto).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

// Linhas do .ics têm no máximo 75 bytes; as seguintes começam com um espaço.
function dobrarLinhaIcs(linha) {
    const codificador = new TextEncoder();
    let saida = '';
    let atual = '';
    let bytes = 0;
    for (const caractere of linha) {
        const tamanho = codificador.encode(caractere).length;
        if (bytes + tamanho > 75) {
            saida += atual + '\r\n ';
            atual = '';
            bytes = 1;
        }
        atual += caractere;
        bytes += tamanho;
    }
    return saida + atual;
}

function gerarIcs(c, d) {
    const agora = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const quando = (nome, valor) => d.diaInteiro ? `${nome};VALUE=DATE:${valor}` : `${nome}:${valor}`;
    const linhas = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Churrasdora//PT-BR',
        'CALSCALE:GREGORIAN',
        'BEGIN:VEVENT',
        `UID:${c.id || Date.now()}@churrasdora`,
        `DTSTAMP:${agora}`,
        quando('DTSTART', d.inicio),
        quando('DTEND', d.fim),
        `SUMMARY:${escaparTextoIcs(d.titulo)}`,
        ...(d.local ? [`LOCATION:${escaparTextoIcs(d.local)}`] : []),
        `DESCRIPTION:${escaparTextoIcs(d.descricao)}`,
        'END:VEVENT',
        'END:VCALENDAR'
    ];
    return linhas.map(dobrarLinhaIcs).join('\r\n') + '\r\n';
}

function baixarAgendaIcs() {
    const c = churrascoExibindoModal;
    const d = dadosDaAgenda(c);
    if (!d) {
        showToast('Esse churrasco não tem data. Edite o churrasco e escolha a data para adicionar à agenda.', 'error');
        return;
    }
    // <a download> não funciona na WebView do Android: lá o botão Agenda abre o Google Agenda.
    if (document.documentElement.classList.contains('is-native-app')) {
        abrirGoogleAgenda();
        return;
    }
    const url = URL.createObjectURL(new Blob([gerarIcs(c, d)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nomeArquivoExportacao('ics');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    showToast('Arquivo baixado. Abra ele para adicionar o evento à agenda.', 'success');
}

function abrirGoogleAgenda() {
    const d = dadosDaAgenda(churrascoExibindoModal);
    if (!d) {
        showToast('Esse churrasco não tem data. Edite o churrasco e escolha a data para adicionar à agenda.', 'error');
        return;
    }
    const params = new URLSearchParams({ action: 'TEMPLATE', text: d.titulo, dates: `${d.inicio}/${d.fim}`, details: d.descricao });
    if (d.local) params.set('location', d.local);
    window.open(`https://calendar.google.com/calendar/render?${params}`, '_blank', 'noopener');
}

function ehLoginGoogle() {
    try {
        return localStorage.getItem('churras_login_google') === '1';
    } catch {
        return false;
    }
}

function atualizarBotoesAgenda(ehEvento) {
    document.getElementById('export-agenda-botoes')?.classList.toggle('oculto', !ehEvento);
    const google = ehLoginGoogle();
    const botaoGoogle = document.getElementById('btn-agenda-google');
    const botaoIcs = document.getElementById('btn-agenda-ics');
    if (botaoGoogle) botaoGoogle.style.display = google ? '' : 'none';
    if (botaoIcs) botaoIcs.style.display = google ? 'none' : '';
}

function nomeArquivoExportacao(extensao) {
    const nomeEvento = churrascoExibindoModal?.nomeEvento || churrascoChecklistAtual?.nomeEvento || 'evento';
    const semAcentos = Array.from(nomeEvento.normalize('NFD'))
        .filter(ch => ch.codePointAt(0) < 0x0300 || ch.codePointAt(0) > 0x036f)
        .join('');
    const base = semAcentos
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase();
    return `churrasco-${base || 'evento'}.${extensao}`;
}

function truncarParaCaber(ctx, texto, larguraMax) {
    if (ctx.measureText(texto).width <= larguraMax) return texto;
    let resultado = texto;
    while (resultado.length > 1 && ctx.measureText(resultado + '…').width > larguraMax) {
        resultado = resultado.slice(0, -1);
    }
    return resultado + '…';
}

function baixarImagemExportacao() {
    const texto = document.getElementById('export-textarea')?.value;
    if (!texto) return;

    const linhas = texto.split('\n');
    const escala = window.devicePixelRatio || 1;
    const largura = 640;
    const paddingX = 32;
    const paddingY = 28;
    const alturaLinha = 24;
    const alturaTitulo = 34;
    const altura = paddingY * 2 + alturaTitulo + (linhas.length - 1) * alturaLinha;
    const larguraMaxTexto = largura - paddingX * 2;

    const canvas = document.createElement('canvas');
    canvas.width = largura * escala;
    canvas.height = altura * escala;
    const ctx = canvas.getContext('2d');
    ctx.scale(escala, escala);

    ctx.fillStyle = '#0A0808';
    ctx.fillRect(0, 0, largura, altura);
    ctx.fillStyle = '#FF4E00';
    ctx.fillRect(0, 0, largura, 6);

    ctx.textBaseline = 'top';

    linhas.forEach((linha, i) => {
        const ehTitulo = i === 0;
        ctx.font = ehTitulo ? 'bold 18px "Courier New", monospace' : '14px "Courier New", monospace';
        ctx.fillStyle = ehTitulo ? '#FF4E00' : 'rgba(245, 240, 238, 0.92)';
        const y = ehTitulo ? paddingY : paddingY + alturaTitulo + (i - 1) * alturaLinha;
        ctx.fillText(truncarParaCaber(ctx, linha, larguraMaxTexto), paddingX, y);
    });

    canvas.toBlob(blob => {
        if (!blob) {
            showToast('Erro ao gerar a imagem.', 'error');
            return;
        }
        const nomeArquivo = nomeArquivoExportacao('png');

        const reader = new FileReader();
        reader.onload = () => {
            // <a download> não funciona na WebView do Android -- usa o plugin Media do Capacitor
            // (salvarArquivoNativo) pra salvar na galeria, só existe quando o app roda nativo.
            if (typeof salvarArquivoNativo === 'function') {
                salvarArquivoNativo(nomeArquivo, reader.result)
                    .then(() => showToast('Imagem salva na galeria!', 'success'))
                    .catch((err) => {
                        showToast('Erro ao salvar imagem: ' + (err && err.message ? err.message : String(err)), 'error');
                    });
                return;
            }

            const a = document.createElement('a');
            a.href = reader.result;
            a.download = nomeArquivo;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            showToast(
                (typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform && Capacitor.isNativePlatform())
                    ? 'Imagem baixada (modo compatibilidade — Media indisponível).'
                    : 'Imagem baixada com sucesso!',
                'success'
            );
        };
        reader.onerror = () => showToast('Erro ao gerar a imagem.', 'error');
        reader.readAsDataURL(blob);
    }, 'image/png');
}

function salvarPdfExportacao() {
    const texto = document.getElementById('export-textarea')?.value;
    const printEl = document.getElementById('export-print-content');
    if (!texto || !printEl) return;
    printEl.textContent = texto;
    window.print();
}

// Handshake com o script do Google (ver index.html) -- se o GIS já carregou antes daqui, a flag
// já está true e inicializa direto, sem esperar o onload.
if (window.__googleGisReady) {
    initGoogleSignIn();
}

(function habilitarArrastarParaRolar() {
    let elementoArrastando = null;
    let inicioX = 0, inicioY = 0, scrollInicialX = 0, scrollInicialY = 0;
    let houveArrasto = false;

    const SELETOR_IGNORAR = 'input, textarea, select, button, a, .icon-btn, .btn, .child-toggle-btn, [contenteditable="true"]';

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
        // Limiar de ~4px antes de considerar "arrasto" de verdade -- um clique parado não deve
        // disparar o cancelamento de click abaixo.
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

    // Cancela o click que seguiria o pointerup se rolou de verdade -- senão arrastar por cima de
    // um botão/checkbox "clicaria" nele sem querer.
    document.addEventListener('click', (e) => {
        if (houveArrasto) {
            e.preventDefault();
            e.stopPropagation();
            houveArrasto = false;
        }
    }, true);
})();
