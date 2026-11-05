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
        const token = currentToken;
        const autentica = token && new Headers(opcoes?.headers || entrada?.headers).get('Authorization') === 'Bearer ' + token;
        const metodo = (opcoes?.method || entrada?.method || 'GET').toUpperCase();
        const marca = metodo === 'PATCH' && /\/(?:item\/[^/]+|[^/]+\/itens)\/comprado$/.test(url);
        if (autentica && checklistSemConexao() && metodo !== 'GET' && !marca) {
            showToast(AVISO_EDICAO_OFFLINE);
            return Promise.reject(new TypeError(AVISO_EDICAO_OFFLINE));
        }

        pendentes++;
        if (!timer) timer = setTimeout(() => aviso()?.classList.add('visivel'), ATRASO_MS);
        return fetchOriginal(entrada, opcoes).then(res => {
            if (autentica && token === currentToken && res.status === 401) logout('Sua sessão expirou. Faça login novamente.', true);
            if (autentica && token === currentToken && (res.status === 403 || res.status === 404)) verificarAcessoCompartilhado(url, res.status);
            return res;
        }).finally(() => {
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

// Sem escolha guardada, a primeira visita segue o tema do sistema; depois vale o que a pessoa escolher no botão.
const consultaTemaClaro = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
const temaGuardado = localStorage.getItem('churras_theme');
document.body.classList.toggle('light-theme', temaGuardado ? temaGuardado === 'light' : !!consultaTemaClaro?.matches);
consultaTemaClaro?.addEventListener?.('change', evento => {
    if (localStorage.getItem('churras_theme')) return;
    document.body.classList.toggle('light-theme', evento.matches);
    atualizarCheckboxTema(evento.matches);
    if (typeof renderGoogleButton === 'function') renderGoogleButton();
});

let churrascosCarregados = [];
let churrascoEditandoId = null;
let churrascoExibindoModal = null;
let churrascoChecklistAtual = null;
let detalhesDesatualizados = false;
let telaVoltarDetalhes = 'history-section';
let telaVoltarChecklist = 'history-section';

let currentToken = localStorage.getItem('churras_token') || null;
let modoVisitante = false;
let falhaDeConexaoChecklist = false;
let timerSincronizarChecklist = null;
let currentEmail = localStorage.getItem('churras_email') || null;
let currentAuthMode = 'login';

const ACCORDION_SECOES = ['bovino', 'suino', 'frango', 'cordeiro', 'petisco', 'molho', 'tempero', 'bebida', 'outros', 'generico'];

let lembretesLigados = false;
try { lembretesLigados = localStorage.getItem('churras_lembretes') === '1'; } catch (e) {}
let filaLembretes = Promise.resolve();

function lembretesNativosDisponiveis() {
    return document.documentElement.classList.contains('is-native-app') && window.LembretesNativos?.disponivel === true;
}

function configurarLembretesDoPerfil() {
    document.getElementById('profile-lembretes').hidden = !lembretesNativosDisponiveis();
    document.getElementById('profile-lembretes-checkbox').checked = lembretesLigados;
}

function guardarEscolhaLembretes(ligados) {
    lembretesLigados = ligados;
    try { localStorage.setItem('churras_lembretes', ligados ? '1' : '0'); } catch (e) {}
    configurarLembretesDoPerfil();
}

function atualizarLembretesNativos() {
    if (!lembretesNativosDisponiveis()) return Promise.resolve(true);
    filaLembretes = filaLembretes.catch(() => false).then(async () => {
        const nativo = window.LembretesNativos;
        if (!await nativo.cancelar()) return false;
        if (!lembretesLigados || !currentToken) return true;
        const token = currentToken;
        if (!await nativo.permitido()) {
            guardarEscolhaLembretes(false);
            return false;
        }
        if (token !== currentToken || !lembretesLigados) return true;
        return await nativo.agendar(churrascosCarregados.flatMap(c => lembretesDoChurrasco(c)));
    }).catch(() => false);
    return filaLembretes;
}

async function alternarLembretesDoChurrasco(caixa) {
    if (!lembretesNativosDisponiveis()) return;
    const ligar = caixa.checked;
    caixa.disabled = true;
    try {
        if (ligar && !await window.LembretesNativos.pedirPermissao()) {
            guardarEscolhaLembretes(false);
            showToast('Permita as notificações nas configurações do celular para receber os lembretes.', 'error');
            await atualizarLembretesNativos();
            return;
        }
        guardarEscolhaLembretes(ligar);
        if (!await atualizarLembretesNativos()) {
            guardarEscolhaLembretes(false);
            showToast('Não foi possível atualizar os lembretes no celular. Tente novamente.', 'error');
        }
    } catch (e) {
        guardarEscolhaLembretes(false);
        showToast('Não foi possível ativar os lembretes no celular.', 'error');
    } finally {
        caixa.disabled = false;
    }
}

window.addEventListener('churras-app-ativo', () => {
    if (currentToken) carregarHistorico();
    else atualizarLembretesNativos();
});

const FECHAR_MODAL_POR_ID = {
    'colaboracao-modal': fecharColaboracao,
    'colaboracao-confirmar-modal': fecharConfirmacaoColaboracao,
    'modal-orcamento': () => fecharModalOrcamento(),
    'ajustar-preco-modal': () => fecharAjustarPreco(),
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
    'convite-confirmar-modal': () => responderConfirmarConvite(false),
    'convite-personalizar-modal': () => fecharPersonalizarConvite(),
    'pix-qr-modal': () => fecharQrPix(),
    'convidados-baixar-modal': () => responderBaixarCalculo(false),
    'convidados-leva-modal': () => responderLevaRepetida(false)
};

Dialogos.iniciar(id => FECHAR_MODAL_POR_ID[id]?.());

document.addEventListener('click', (event) => {
    if (!event.target.classList.contains('modal') || !event.target.classList.contains('active')) return;
    const fechar = FECHAR_MODAL_POR_ID[event.target.id];
    if (fechar) fechar();
    else event.target.classList.remove('active');
});

document.addEventListener('DOMContentLoaded', () => {
    OfflineChecklist.configurarWorker();
    configurarAcordeoesAcessiveis();
    configurarLembretesDoPerfil();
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

    document.querySelectorAll('#feedback-star-rating [data-estrela]').forEach(estrela => {
        estrela.addEventListener('click', () => selecionarEstrelasFeedback(Number(estrela.dataset.estrela)));
        estrela.addEventListener('mouseenter', () => {
            const valor = Number(estrela.dataset.estrela);
            atualizarEstrelasFeedback(valor);
            atualizarLabelEstrelasFeedback(valor);
        });
    });
    const feedbackStarRating = document.getElementById('feedback-star-rating');
    if (feedbackStarRating) {
        feedbackStarRating.addEventListener('keydown', evento => {
            const estrela = evento.target.closest('[data-estrela]');
            if (!estrela) return;
            const valor = proximaEstrelaFeedback(Number(estrela.dataset.estrela), evento.key);
            if (valor === null) return;
            evento.preventDefault();
            selecionarEstrelasFeedback(valor);
            feedbackStarRating.querySelector(`[data-estrela="${valor}"]`).focus();
        });
        feedbackStarRating.addEventListener('mouseleave', () => {
            atualizarEstrelasFeedback(feedbackEstrelasSelecionadas);
            atualizarLabelEstrelasFeedback(feedbackEstrelasSelecionadas);
        });
    }

    atualizarMargemExtra(document.getElementById('margemExtra'));
    ligarEventosDoWizard();
    reiniciarWizard();
    montarMarcasDuracao();
    atualizarDuracaoEvento(document.getElementById('duracaoEvento'));

    atualizarCheckboxTema(document.body.classList.contains('light-theme'));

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
    return unidadeMedida === 'kg' ? formatarKg(quantidade) : quantidade.toFixed(0);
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
    if (card) definirAberturaAccordion(nome, !card.classList.contains('open'));
}

function definirAberturaAccordion(nome, aberto) {
    const card = document.getElementById(`accordion-${nome}`);
    if (card) {
        card.classList.toggle('open', aberto);
        card.querySelector('.accordion-header')?.setAttribute('aria-expanded', String(aberto));
    }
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
    if (viewId === 'auth-view') carregarGoogleIdentity();
}

// O script do Google (login) só é baixado quando a tela de login aparece: quem já está logado não paga ~200 KB.
// O bloco do botão fica invisível mas ocupando espaço até o Google carregar (sem deslocar a tela); se o script falhar, ele some.
let scriptGoogleSolicitado = false;
function carregarGoogleIdentity() {
    if (scriptGoogleSolicitado) return;
    scriptGoogleSolicitado = true;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => initGoogleSignIn();
    script.onerror = () => { document.getElementById('auth-google-block')?.style.setProperty('display', 'none'); };
    document.head.appendChild(script);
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

const TELAS_DE_CHURRASCO = ['divisao-section', 'convidados-section', 'checklist-section', 'detalhes-section', 'comofoi-section'];

function churrascoDaTela(secao) {
    return {
        'divisao-section': churrascoDivisaoAtual,
        'convidados-section': churrascoConvidadosAtual,
        'checklist-section': churrascoChecklistAtual,
        'comofoi-section': churrascoComoFoiAtual,
        'detalhes-section': churrascoExibindoModal
    }[secao] || null;
}

function registrarNoHistorico(secao) {
    if (restaurandoHistorico) return;
    try {
        const estado = history.state;
        const novo = { secao, idx: 1, visitante: modoVisitante, churrascoId: churrascoDaTela(secao)?.id ?? null };
        if (secao === 'calculator-section') {
            novo.passo = passoAtual;
            novo.geracao = geracaoDoWizard;
        }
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
        if (secao === 'calculator-section') passosPorEntrada[history.state.idx] = passoAtual;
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
    else if (secao === 'comofoi-section' && churrascoComoFoiAtual) renderizarComoFoi();
}

// Mostra a tela de uma entrada do histórico; telas de churrasco reabrem o churrasco da entrada se ele não for o que está na memória.
function mostrarEntradaDoHistorico(estado) {
    let secao = estado.secao;
    if (checklistSemConexao() && !['history-section', 'checklist-section', 'profile-section'].includes(secao)) secao = 'history-section';
    if (TELAS_DE_CHURRASCO.includes(secao)) {
        const atual = churrascoDaTela(secao);
        const listaDeOutroChurrasco = secao === 'divisao-section' && churrascoConvidadosAtual?.id !== estado.churrascoId;
        if (!atual || atual.id !== estado.churrascoId || listaDeOutroChurrasco) {
            const churras = churrascoPorId(estado.churrascoId);
            if (Colaboracao.compartilhado(churras) && !churras.listaDeCompras) { abrirCompartilhado(churras.id); return; }
            if (!churras) {
                secao = 'history-section';
            } else {
                if (secao === 'divisao-section') abrirDivisao(churras, 'history-section');
                else if (secao === 'convidados-section') abrirConvidados(churras, 'history-section');
                else if (secao === 'checklist-section') abrirChecklist(churras, 'history-section');
                else if (secao === 'comofoi-section') abrirComoFoi(churras);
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
    if (secao === 'calculator-section') restaurarPassoDaEntrada(estado);
    atualizarTelaAoVoltar(secao);
}

window.addEventListener('popstate', evento => {
    const estado = evento.state;
    if (!currentToken) {
        if (!estado?.visitante) return;
        if (estado.secao === 'auth-view' || estado.secao === '__base') {
            mostrarAuthVisitante(false);
            return;
        }
        if (!visitanteIniciado) return;
        definirModoVisitante(true);
        showView('main-view');
        restaurandoHistorico = true;
        try { mostrarEntradaDoHistorico(estado); } finally { restaurandoHistorico = false; }
        return;
    }
    if (estado?.visitante) { navigate('home-section'); return; }

    const modal = Dialogos.atual();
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
    if (modoVisitante && !['calculator-section', 'previa-section'].includes(sectionId)) return;
    const telaAnterior = telaAtiva();
    if (checklistSemConexao() && !['history-section', 'checklist-section', 'profile-section'].includes(sectionId)) {
        if (telaAnterior === 'checklist-section' || telaAnterior === 'history-section') {
            showToast(AVISO_EDICAO_OFFLINE);
            return;
        }
        sectionId = 'history-section';
    }
    if (sectionId !== 'checklist-section') guardarChecklistAberto(null);
    console.log(`[navigate] navigating to section: ${sectionId}`);
    fecharMenusHistorico();
    const target = document.getElementById(sectionId);
    if (!target) {
        console.warn(`[navigate] section element not found: ${sectionId}`);
        if (sectionId === 'home-section') {
            console.log(`[navigate] home-section not found, falling back to calculator-section`);
            navigate('calculator-section');
        }
        return;
    }
    
    if (sectionId === 'detalhes-section' && !detalhesDesatualizados) atualizarPorPessoaDetalhes();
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
    if (telaAnterior === 'checklist-section' && sectionId !== telaAnterior) recarregarHistoricoSeNecessario();
    if (sectionId === 'profile-section') ajustarFonteEmail(document.getElementById('profile-email'));
    if (sectionId === 'calculator-section' && passoAtual === 2) iniciarMapaInline();
    if (sectionId === 'calculator-section' || sectionId === 'combos-section') carregarCombos();
    if (sectionId === 'calculator-section' || sectionId === 'combos-section') carregarProdutosGenericos();
    if (sectionId === 'calculator-section' && telaAnterior !== sectionId) Promise.resolve().then(() => carregarAjusteHistorico());
}

// Detalhes e Checklist abrem a partir do Histórico, então mantêm a aba dele ativa.
const SECAO_PARA_ABA = {
    'comofoi-section': 'history-section',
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
    'previa-section': 'Prévia do churrasco',
    'comofoi-section': 'Como foi?',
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
const INPUT_COM_TECLADO = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]):not([type=date]), textarea';
document.addEventListener('focusin', e => {
    if (e.target.matches?.(INPUT_COM_TECLADO)) document.body.classList.add('teclado-aberto');
});
document.addEventListener('focusout', e => {
    if (e.relatedTarget?.matches?.(INPUT_COM_TECLADO)) return;
    document.body.classList.remove('teclado-aberto');
});

const LIMITE_HISTORICO_SEM_FILTRO = 6;
const CHAVE_QUANDO_HISTORICO = 'churras_historico_quando';

function lerQuandoGuardadoDoHistorico() {
    try {
        return quandoValidoDoHistorico(localStorage.getItem(CHAVE_QUANDO_HISTORICO));
    } catch (e) {
        return 'todos';
    }
}

function guardarQuandoDoHistorico() {
    try {
        if (historicoQuando === 'todos') localStorage.removeItem(CHAVE_QUANDO_HISTORICO);
        else localStorage.setItem(CHAVE_QUANDO_HISTORICO, historicoQuando);
    } catch (e) {
        // sem armazenamento (janela privada): o atalho vale só até recarregar
    }
}

let historicoBusca = '';
let historicoQuando = lerQuandoGuardadoDoHistorico();
document.querySelector(`input[name="historico-quando"][value="${historicoQuando}"]`).checked = true;

function htmlCartaoHistorico(churras) {
    const diaEvento = formatarDataEvento(churras.dataEvento);
    const dataEvento = diaEvento ? diaEvento.toLocaleDateString('pt-BR') : 'Data a definir';
    return `
        <div class="history-item" data-churrasco-id="${churras.id}">
            <div class="history-left">
                <div class="history-icon-badge">
                    <span class="material-symbols-outlined" aria-hidden="true">restaurant</span>
                </div>
                <div class="history-info">
                    <h4>${escapeHtml(churras.nomeEvento)}</h4>
                    <div class="history-meta">
                        <span class="meta-item">
                            <span class="material-symbols-outlined" aria-hidden="true">calendar_month</span> ${dataEvento}
                        </span>
                        <span class="meta-item">
                            <span class="material-symbols-outlined" aria-hidden="true">kebab_dining</span> ${textoKg(churras.totalCarneKg)}
                        </span>
                        <span class="meta-item cost">
                            <span class="material-symbols-outlined" aria-hidden="true">payments</span> R$\u00A0${formatarMoeda(churras.valorTotal)}
                        </span>
                    </div>
                </div>
            </div>
            <div class="history-actions">
                <div class="history-botoes">
                    <button type="button" class="icon-btn view-btn" onclick="abrirDoHistorico(abrirDetalhes, '${churras.id}')" title="Detalhes" aria-label="Detalhes de ${escapeHtml(churras.nomeEvento)}">
                        <span class="material-symbols-outlined" aria-hidden="true">visibility</span><span class="history-btn-texto">Detalhes</span>
                    </button>
                    <button type="button" class="icon-btn checklist-btn" onclick="abrirDoHistorico(abrirChecklist, '${churras.id}')" title="Lista de compras" aria-label="Lista de compras de ${escapeHtml(churras.nomeEvento)}">
                        <span class="material-symbols-outlined" aria-hidden="true">check_circle</span><span class="history-btn-texto">Lista de compras</span>
                    </button>
                    <button type="button" class="icon-btn convidados-btn" onclick="abrirDoHistorico(abrirConvidados, '${churras.id}')" title="Convidados" aria-label="Convidados de ${escapeHtml(churras.nomeEvento)}">
                        <span class="material-symbols-outlined" aria-hidden="true">groups</span><span class="history-btn-texto">Convidados</span>
                    </button>
                    <button type="button" class="icon-btn mais-btn" onclick="alternarMenuHistorico('${churras.id}')" aria-expanded="false" aria-controls="history-menu-${churras.id}" title="Mais opções" aria-label="Mais opções de ${escapeHtml(churras.nomeEvento)}">
                        <span class="material-symbols-outlined" aria-hidden="true">more_horiz</span><span class="history-btn-texto">Mais</span>
                    </button>
                </div>
                <div class="history-menu" id="history-menu-${churras.id}" hidden>
                    <button type="button" class="history-menu-item" onclick="abrirColaboracao('${escapeAttr(churras.id)}')">
                        <span class="material-symbols-outlined" aria-hidden="true">person_add</span>Convidar ajudantes
                    </button>
                    <button type="button" class="history-menu-item divisao-btn" onclick="abrirDoHistorico(abrirDivisao, '${churras.id}')">
                        <span class="material-symbols-outlined" aria-hidden="true">payments</span>Divisão
                    </button>
                    <button type="button" class="history-menu-item edit-btn" onclick="fecharMenusHistorico(); editarChurrasco('${churras.id}')">
                        <span class="material-symbols-outlined" aria-hidden="true">edit</span>Editar
                    </button>
                    <button type="button" class="history-menu-item delete-btn danger" onclick="fecharMenusHistorico(); abrirConfirmacao('${churras.id}', '${escapeAttr(churras.nomeEvento)}')">
                        <span class="material-symbols-outlined" aria-hidden="true">delete</span>Apagar
                    </button>
                </div>
            </div>
        </div>
    `;
}

function hojeEmIso() {
    const d = new Date();
    const dois = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

function renderizarHistorico() {
    const listEl = document.getElementById('historico-list');
    const total = churrascosCarregados.length;
    const comFiltro = total > LIMITE_HISTORICO_SEM_FILTRO;
    document.getElementById('historico-filtro').hidden = !comFiltro;
    fecharMenusHistorico();

    if (total === 0) {
        listEl.innerHTML = '<div class="empty-state">Nenhum evento encontrado.<br>Crie sua primeira lista no menu!</div>';
        return;
    }

    const hoje = hojeEmIso();
    const ordenados = ordenarChurrascos(churrascosCarregados, hoje);
    const visiveis = comFiltro ? filtrarChurrascos(ordenados, historicoBusca, historicoQuando, hoje) : ordenados;
    document.getElementById('historico-contador').textContent = comFiltro && visiveis.length !== total ? textoContadorHistorico(visiveis.length, total) : '';
    document.getElementById('historico-limpar-busca').hidden = !historicoBusca;

    if (visiveis.length === 0) {
        const vazio = document.createElement('div');
        vazio.className = 'empty-state';
        const mensagem = document.createElement('p');
        mensagem.textContent = textoNenhumChurrasco(historicoBusca, historicoQuando);
        const limpar = document.createElement('button');
        limpar.type = 'button';
        limpar.className = 'btn text-btn';
        limpar.textContent = 'Limpar filtro';
        limpar.addEventListener('click', limparFiltroHistorico);
        vazio.append(mensagem, limpar);
        listEl.replaceChildren(vazio);
        return;
    }
    listEl.innerHTML = visiveis.map(htmlCartaoHistorico).join('');
}

function aplicarFiltroHistorico() {
    historicoBusca = document.getElementById('historico-busca').value;
    historicoQuando = document.querySelector('input[name="historico-quando"]:checked').value;
    guardarQuandoDoHistorico();
    renderizarHistorico();
}

function reiniciarFiltroHistorico() {
    historicoBusca = '';
    historicoQuando = 'todos';
    document.getElementById('historico-busca').value = '';
    document.querySelector('input[name="historico-quando"][value="todos"]').checked = true;
    guardarQuandoDoHistorico();
}

function limparBuscaHistorico() {
    document.getElementById('historico-busca').value = '';
    aplicarFiltroHistorico();
    document.getElementById('historico-busca').focus();
}

function limparFiltroHistorico() {
    document.querySelector('input[name="historico-quando"][value="todos"]').checked = true;
    limparBuscaHistorico();
}

async function carregarHistorico() {
    if (modoVisitante || !currentToken) return false;
    const token = currentToken;
    const dono = OfflineChecklist.usuario(token);
    const listEl = document.getElementById('historico-list');
    listEl.innerHTML = '<div class="empty-state">Carregando histórico...</div>';

    try {
        const res = await fetch(`${API_URL}/churrasco`, {
            headers: {
                'Authorization': `Bearer ${currentToken}`
            }
        });

        if (modoVisitante || token !== currentToken) return false;
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.', true);
            return false;
        }

        if (!res.ok) throw new Error('Histórico indisponível');
        const data = await res.json();
        if (token !== currentToken) return false;
        definirConexaoChecklist(false);
        await OfflineChecklist.alterar(dono, dados => ({ ...dados, historico: data.map(OfflineChecklist.resumo) }));
        if (token !== currentToken) return false;
        churrascosCarregados = data;
        atualizarLembretesNativos();

        atualizarDashboardHome(data);
        carregarNotificacoes();

        renderizarHistorico();
        await carregarCompartilhados();

        return token === currentToken;

    } catch (err) {
        if (token !== currentToken) return false;
        if (err instanceof TypeError || navigator.onLine === false) {
            definirConexaoChecklist(true);
            const dadosOffline = OfflineChecklist.ler(dono);
            churrascosCarregados = dadosOffline.historico;
            churrascosCompartilhados = dadosOffline.compartilhados || [];
            renderizarCompartilhados();
            atualizarDashboardHome(churrascosCarregados);
            renderizarHistorico();
            reagendarSincronizacaoChecklist();
            return true;
        }
        listEl.innerHTML = '<div class="empty-state">Erro ao carregar histórico.</div>';
        atualizarDashboardHome([]);
        return true;
    }
}

let churrascosCompartilhados = [];
const detalhesCompartilhados = new Map();
const acessosEmVerificacao = new Set();
let modalColaboracaoId = null;
let acaoColaboracao = null;
let aceitandoColaboracao = false;

function churrascoPorId(id) {
    return churrascosCarregados.find(c => c.id === id)
        || detalhesCompartilhados.get(id)
        || churrascosCompartilhados.find(c => c.id === id);
}

function conviteColaboracaoGuardado() {
    try { return sessionStorage.getItem(Colaboracao.CHAVE); } catch { return null; }
}

// Detalhes do convite (quem convidou, qual churrasco, qual acesso), consultados uma vez por link.
const detalhesConviteColaboracao = new Map();

function pintarContextoColaboracao(detalhes) {
    const avatar = document.getElementById('auth-convite-avatar');
    const selo = document.getElementById('auth-convite-selo');
    if (!detalhes) {
        avatar.innerHTML = '<span class="material-symbols-outlined">group</span>';
        document.getElementById('auth-convite-titulo').textContent = 'Você foi convidado para ajudar';
        document.getElementById('auth-convite-detalhe').textContent = 'Entre ou crie sua conta para aceitar.';
        selo.hidden = true;
        return;
    }
    avatar.textContent = (detalhes.donoPrimeiroNome || '?').charAt(0).toUpperCase();
    document.getElementById('auth-convite-titulo').textContent = detalhes.donoPrimeiroNome;
    document.getElementById('auth-convite-detalhe').textContent = `convidou você para ajudar no churrasco “${detalhes.nomeEvento}”`;
    selo.textContent = Colaboracao.rotulo(detalhes.papel);
    selo.hidden = false;
}

async function mostrarContextoColaboracao() {
    const convite = conviteColaboracaoGuardado();
    document.getElementById('auth-contexto-colaboracao').hidden = !convite;
    document.body.classList.toggle('auth-por-convite', !!convite);
    if (!convite) return;
    pintarContextoColaboracao(detalhesConviteColaboracao.get(convite) || null);
    if (detalhesConviteColaboracao.has(convite)) return;
    try {
        const res = await fetch(API_URL + '/colaboracao/consultar', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: convite })
        });
        if (!res.ok) return;
        const detalhes = await res.json();
        detalhesConviteColaboracao.set(convite, detalhes);
        if (conviteColaboracaoGuardado() === convite) pintarContextoColaboracao(detalhes);
    } catch { /* sem rede: fica o aviso genérico */ }
}

async function aceitarColaboracaoGuardada() {
    const convite = conviteColaboracaoGuardado();
    if (!convite || !currentToken || modoVisitante || aceitandoColaboracao) return;
    const token = currentToken;
    aceitandoColaboracao = true;
    try {
        const res = await fetch(API_URL + '/colaboracao/aceitar', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: convite })
        });
        if (token !== currentToken || res.status === 401) return;
        const dados = await res.json().catch(() => null);
        if (conviteColaboracaoGuardado() === convite) sessionStorage.removeItem(Colaboracao.CHAVE);
        mostrarContextoColaboracao();
        if (!res.ok) {
            showToast(dados?.mensagem || 'Não consegui aceitar o convite. Tente novamente.', 'error');
            return;
        }
        showToast('Você entrou na colaboração.');
        await carregarCompartilhados();
        await abrirCompartilhado(dados.id);
    } catch {
        showToast('Sem conexão para aceitar o convite. Tente novamente ao voltar.', 'error');
    } finally {
        aceitandoColaboracao = false;
    }
}

window.addEventListener('online', aceitarColaboracaoGuardada);
window.addEventListener('convite-colaboracao-capturado', () => {
    mostrarContextoColaboracao();
    if (modoVisitante) mostrarAuthVisitante(false);
    if (!currentToken) switchAuthTab('register');
    aceitarColaboracaoGuardada();
});

function renderizarCompartilhados() {
    const secao = document.getElementById('historico-compartilhados');
    secao.hidden = churrascosCompartilhados.length === 0;
    document.getElementById('historico-compartilhados-lista').innerHTML = churrascosCompartilhados.map(c => {
        const dia = formatarDataEvento(c.dataEvento)?.toLocaleDateString('pt-BR') || 'Data a definir';
        return `<div class="history-item">
            <div class="history-left">
                <div class="history-icon-badge"><span class="material-symbols-outlined" aria-hidden="true">group</span></div>
                <div class="history-info">
                    <h4>${escapeHtml(c.nomeEvento)}</h4>
                    <div class="history-meta">
                        <span class="meta-item"><span class="material-symbols-outlined" aria-hidden="true">calendar_month</span> ${escapeHtml(dia)}${c.horarioEvento ? ' · ' + escapeHtml(c.horarioEvento) : ''}</span>
                        <span class="meta-item"><span class="material-symbols-outlined" aria-hidden="true">person</span> ${escapeHtml(c.donoPrimeiroNome)}</span>
                    </div>
                </div>
            </div>
            <div class="compartilhado-acoes">
                <span class="colab-selo">${escapeHtml(Colaboracao.rotulo(c.meuPapel))}</span>
                <button type="button" class="btn secondary-btn" aria-label="Abrir ${escapeAttr(c.nomeEvento)}" onclick="abrirCompartilhado('${escapeAttr(c.id)}')">Abrir</button>
            </div>
        </div>`;
    }).join('');
}

async function carregarCompartilhados() {
    const token = currentToken;
    if (!token || modoVisitante) return;
    const usuario = OfflineChecklist.usuario(token);
    try {
        const res = await fetch(API_URL + '/churrasco/compartilhados', { headers: { Authorization: 'Bearer ' + token } });
        if (token !== currentToken || !res.ok) return;
        const lista = await res.json();
        if (token !== currentToken) return;
        churrascosCompartilhados = lista;
        renderizarCompartilhados();
        const ids = new Set(lista.map(c => c.id));
        await OfflineChecklist.alterar(usuario, dados => ({ ...dados, compartilhados: lista,
            listas: dados.listas.filter(c => !Colaboracao.compartilhado(c) || ids.has(c.id)) }));
    } catch {
        if (token !== currentToken) return;
        churrascosCompartilhados = OfflineChecklist.ler(usuario).compartilhados || [];
        renderizarCompartilhados();
    }
}

async function abrirCompartilhado(id) {
    if (!currentToken || modoVisitante) return;
    if (checklistSemConexao()) {
        abrirChecklist({ id }, 'history-section');
        return;
    }
    try {
        const c = await chamarApiChurrasco('/' + encodeURIComponent(id));
        if (!c) return;
        if (Colaboracao.compartilhado(c)) detalhesCompartilhados.set(id, c);
        if (Colaboracao.papel(c) === 'ajudante') abrirChecklist(c, 'history-section');
        else abrirDetalhes(c);
    } catch (erro) { showToast(erro.message, 'error'); }
}

function contextoColaboracao(c) {
    if (!Colaboracao.compartilhado(c)) return '';
    return `<div class="colaboracao-contexto"><div class="colaboracao-contexto-info"><strong>${escapeHtml(Colaboracao.selo(c))}</strong>
        <span>Organizador: ${escapeHtml(c.donoPrimeiroNome)}</span></div>
        <button type="button" class="btn text-btn colaboracao-sair" aria-label="Sair deste churrasco" onclick="perguntarSairColaboracao('${escapeAttr(c.id)}')"><span>Sair<span class="colaboracao-sair-resto"> deste churrasco</span></span></button></div>`;
}

async function retirarCompartilhado(id, avisar = true) {
    const token = currentToken;
    if (!token) return;
    churrascosCompartilhados = churrascosCompartilhados.filter(c => c.id !== id);
    detalhesCompartilhados.delete(id);
    cacheConvidados.delete(id);
    const visivel = churrascoDaTela(telaAtiva())?.id === id || churrascoEditandoId === id;
    if (visivel) {
        const modal = Dialogos.atual();
        if (modal) FECHAR_MODAL_POR_ID[modal.id]?.();
        if (churrascoEditandoId === id) cancelarEdicao();
        navigate('history-section');
    }
    if (churrascoChecklistAtual?.id === id) {
        churrascoChecklistAtual = null;
        guardarChecklistAberto(null);
        ['checklist-grupos', 'checklist-colaboracao', 'checklist-resumo-carnes'].forEach(i => {
            document.getElementById(i).textContent = '';
        });
    }
    if (churrascoExibindoModal?.id === id) {
        churrascoExibindoModal = null;
        document.getElementById('detalhes-body').textContent = '';
        document.getElementById('detalhes-colaboracao').textContent = '';
    }
    if (churrascoConvidadosAtual?.id === id) {
        churrascoConvidadosAtual = null;
        convidadosLista = [];
        document.getElementById('convidados-lista').textContent = '';
    }
    if (churrascoDivisaoAtual?.id === id) {
        churrascoDivisaoAtual = null;
        document.getElementById('divisao-conteudo').textContent = '';
    }
    if (churrascoComoFoiAtual?.id === id) {
        churrascoComoFoiAtual = null;
        document.getElementById('comofoi-grupos').textContent = '';
    }
    renderizarCompartilhados();
    await OfflineChecklist.alterar(OfflineChecklist.usuario(token), dados => OfflineChecklist.remover(dados, id));
    atualizarAvisosChecklist();
    if (avisar && token === currentToken) showToast('Você não tem mais acesso a este churrasco.', 'error');
}

async function verificarAcessoCompartilhado(url, status) {
    const rota = /\/api\/churrasco\/(item\/)?([0-9a-f-]{36})(?:[/?]|$)/i.exec(url);
    if (!rota || !currentToken || modoVisitante) return;
    const c = rota[1]
        ? [...detalhesCompartilhados.values(), churrascoChecklistAtual].find(x => x?.listaDeCompras?.some(i => i.id === rota[2]))
        : churrascoPorId(rota[2]);
    if (!Colaboracao.compartilhado(c) || acessosEmVerificacao.has(c.id)) return;
    const token = currentToken;
    acessosEmVerificacao.add(c.id);
    try {
        const exata = !rota[1] && url.endsWith('/churrasco/' + c.id);
        if (exata && status === 404) { await retirarCompartilhado(c.id); return; }
        const res = await fetch(API_URL + '/churrasco/' + encodeURIComponent(c.id), { headers: { Authorization: 'Bearer ' + token } });
        if (token !== currentToken) return;
        if (res.status === 404 || res.status === 403) {
            await retirarCompartilhado(c.id);
            return;
        }
        if (res.ok) {
            const atual = await res.json();
            if (token !== currentToken || atual.meuPapel === c.meuPapel) return;
            detalhesCompartilhados.set(c.id, atual);
            await OfflineChecklist.guardarLista(OfflineChecklist.usuario(token), atual);
            if (churrascoDaTela(telaAtiva())?.id === c.id || churrascoEditandoId === c.id) {
                if (churrascoEditandoId === c.id) cancelarEdicao();
                if (Colaboracao.papel(atual) === 'ajudante') abrirChecklist(atual, 'history-section');
                else abrirDetalhes(atual);
            }
            await carregarCompartilhados();
        }
    } catch {} finally { acessosEmVerificacao.delete(c.id); }
}

// Links gerados enquanto esta página está aberta, por id do convite. O servidor guarda só o hash do link,
// então depois de recarregar a página ou sair da conta o link não existe mais em lugar nenhum.
const linksGeradosColaboracao = new Map();

function fecharColaboracao() {
    modalColaboracaoId = null;
    document.getElementById('colaboracao-link').value = '';
    document.getElementById('colaboracao-link-gerado').hidden = true;
    document.getElementById('colaboracao-modal').classList.remove('active');
}

async function abrirColaboracao(id) {
    if (modoVisitante || !currentToken || checklistSemConexao() || !Colaboracao.podeGerenciar(churrascoPorId(id))) return;
    fecharMenusHistorico();
    fecharColaboracao();
    modalColaboracaoId = id;
    document.querySelector('[name="colaboracao-papel"][value="ajudante"]').checked = true;
    document.getElementById('colaboracao-gerar').disabled = false;
    document.getElementById('colaboracao-pessoas').textContent = '';
    document.getElementById('colaboracao-pendentes').textContent = '';
    document.getElementById('colaboracao-modal').classList.add('active');
    await carregarGestaoColaboracao(id);
}

function htmlVazioColaboracao(icone, texto) {
    return `<div class="colab-vazio"><span class="material-symbols-outlined" aria-hidden="true">${icone}</span>${texto}</div>`;
}

async function carregarGestaoColaboracao(id, silencioso = false) {
    const status = document.getElementById('colaboracao-status');
    if (!silencioso) status.textContent = 'Carregando acessos…';
    try {
        const dados = await chamarApiChurrasco('/' + encodeURIComponent(id) + '/colaboracao');
        if (!dados || modalColaboracaoId !== id) return;
        status.textContent = '';
        document.getElementById('colaboracao-pessoas').innerHTML = dados.colaboradores.map(c =>
            `<div class="colaboracao-linha" data-id="${escapeAttr(c.id)}"><div class="colaboracao-linha-info"><p><strong>${escapeHtml(c.nome)}</strong> <span class="colab-selo">${escapeHtml(Colaboracao.rotulo(c.papel))}</span></p>
            ${c.email ? `<p class="colab-sub">${escapeHtml(c.email)}</p>` : ''}</div>
            <button type="button" class="btn text-btn colab-perigo" aria-label="Remover acesso de ${escapeAttr(c.nome)}" onclick="perguntarRevogarColaboracao('${escapeAttr(c.id)}')">Remover</button></div>`
        ).join('') || htmlVazioColaboracao('group', 'Ninguém ainda.');
        document.getElementById('colaboracao-pendentes').innerHTML = (dados.convites.length
            ? '<p class="colab-dica">Por segurança, o link só pode ser copiado enquanto esta página estiver aberta. Se precisar de outro, cancele e gere um novo.</p>'
            : '') + (dados.convites.map(c =>
            `<div class="colaboracao-linha" data-id="${escapeAttr(c.id)}"><div class="colaboracao-linha-info"><p><span class="colab-selo">${escapeHtml(Colaboracao.rotulo(c.papel))}</span></p>
            <p class="colab-sub">Válido até ${escapeHtml(Colaboracao.validade(c.expiraEm))}</p></div>
            <div class="colaboracao-linha-acoes">${linksGeradosColaboracao.has(String(c.id).toLowerCase()) ? `<button type="button" class="btn text-btn" onclick="copiarLinkPendenteColaboracao('${escapeAttr(c.id)}')">Copiar</button>` : ''}
            <button type="button" class="btn text-btn colab-perigo" onclick="cancelarLinkColaboracao('${escapeAttr(c.id)}')">Cancelar</button></div></div>`
        ).join('') || htmlVazioColaboracao('link', 'Nenhum link pendente.'));
    } catch (erro) { if (modalColaboracaoId === id) status.textContent = erro.message; }
}

async function gerarConviteColaboracao() {
    const id = modalColaboracaoId;
    if (!id) return;
    const botao = document.getElementById('colaboracao-gerar');
    const papel = document.querySelector('[name="colaboracao-papel"]:checked').value;
    botao.disabled = true;
    try {
        const link = await chamarApiChurrasco('/' + encodeURIComponent(id) + '/colaboracao/convites', 'POST', { papel });
        if (!link || modalColaboracaoId !== id) return;
        if (link.id) linksGeradosColaboracao.set(String(link.id).toLowerCase(), link.link);
        document.getElementById('colaboracao-link').value = link.link;
        document.getElementById('colaboracao-link-gerado').hidden = false;
        document.getElementById('colaboracao-validade').textContent = 'Válido até ' + Colaboracao.validade(link.expiraEm);
        document.getElementById('colaboracao-compartilhar').hidden = typeof navigator.share !== 'function';
        await carregarGestaoColaboracao(id, true);
    } catch (erro) { if (modalColaboracaoId === id) document.getElementById('colaboracao-status').textContent = erro.message; }
    finally { botao.disabled = false; }
}

async function copiarLinkColaboracao() {
    const campo = document.getElementById('colaboracao-link');
    if (!campo.value) return;
    try {
        await navigator.clipboard.writeText(campo.value);
        showToast('Link copiado.');
    } catch {
        campo.focus();
        campo.select();
        showToast('Selecione e copie o link.');
    }
}

async function copiarLinkPendenteColaboracao(conviteId) {
    const link = linksGeradosColaboracao.get(String(conviteId).toLowerCase());
    if (!link) { showToast('Esse link só ficava disponível enquanto a página estava aberta. Cancele e gere outro.', 'error'); return; }
    try {
        await navigator.clipboard.writeText(link);
        showToast('Link copiado.');
    } catch {
        document.getElementById('colaboracao-link').value = link;
        document.getElementById('colaboracao-link-gerado').hidden = false;
        document.getElementById('colaboracao-link').select();
        showToast('Selecione e copie o link.');
    }
}

async function compartilharLinkColaboracao() {
    const url = document.getElementById('colaboracao-link').value;
    if (!url || !navigator.share) return;
    try { await navigator.share({ title: 'Convite para colaborar no churrasco', url }); }
    catch (erro) { if (erro.name !== 'AbortError') showToast('Não consegui compartilhar. Você pode copiar o link.', 'error'); }
}

function abrirConfirmacaoColaboracao(texto, acao) {
    acaoColaboracao = acao;
    document.getElementById('colaboracao-confirmar-texto').textContent = texto;
    document.getElementById('colaboracao-confirmar-modal').classList.add('active');
}

function fecharConfirmacaoColaboracao() {
    acaoColaboracao = null;
    document.getElementById('colaboracao-confirmar-modal').classList.remove('active');
}

async function confirmarAcaoColaboracao() {
    const acao = acaoColaboracao;
    fecharConfirmacaoColaboracao();
    if (!acao) return;
    try { await acao(); } catch (erro) { showToast(erro.message, 'error'); }
}

function perguntarRevogarColaboracao(colaboradorId) {
    const id = modalColaboracaoId;
    if (!id) return;
    abrirConfirmacaoColaboracao('Remover o acesso desta pessoa ao churrasco?', async () => {
        const linha = linhaColaboracao(colaboradorId);
        linha?.classList.add('colab-removendo');
        try {
            await chamarApiChurrasco('/' + encodeURIComponent(id) + '/colaboracao/colaboradores/' + encodeURIComponent(colaboradorId), 'DELETE');
        } catch (erro) { linha?.classList.remove('colab-removendo'); throw erro; }
        if (currentToken && modalColaboracaoId === id) { linha?.remove(); atualizarVaziosColaboracao(); }
    });
}

function perguntarSairColaboracao(id) {
    if (checklistSemConexao() || !Colaboracao.compartilhado(churrascoPorId(id) || churrascoChecklistAtual)) return;
    abrirConfirmacaoColaboracao('Sair deste churrasco e perder o acesso?', async () => {
        await chamarApiChurrasco('/' + encodeURIComponent(id) + '/colaboracao/sair', 'DELETE');
        if (currentToken) {
            await retirarCompartilhado(id, false);
            showToast('Você saiu deste churrasco.');
        }
    });
}

async function cancelarLinkColaboracao(conviteId) {
    const id = modalColaboracaoId;
    if (!id) return;
    const linha = linhaColaboracao(conviteId);
    linha?.classList.add('colab-removendo');
    try {
        await chamarApiChurrasco('/' + encodeURIComponent(id) + '/colaboracao/convites/' + encodeURIComponent(conviteId), 'DELETE');
        if (!currentToken || modalColaboracaoId !== id) return;
        const chave = String(conviteId).toLowerCase();
        const campo = document.getElementById('colaboracao-link');
        if (campo.value && linksGeradosColaboracao.get(chave) === campo.value) {
            campo.value = '';
            document.getElementById('colaboracao-link-gerado').hidden = true;
        }
        linksGeradosColaboracao.delete(chave);
        linha?.remove();
        atualizarVaziosColaboracao();
    } catch (erro) {
        linha?.classList.remove('colab-removendo');
        showToast(erro.message, 'error');
    }
}

function linhaColaboracao(id) {
    return [...document.querySelectorAll('#colaboracao-modal .colaboracao-linha')].find(l => l.dataset.id === String(id));
}

// Depois de tirar uma linha sem recarregar: lista vazia volta ao quadro "ninguém ainda" e some o aviso dos links.
function atualizarVaziosColaboracao() {
    const pessoas = document.getElementById('colaboracao-pessoas');
    if (!pessoas.querySelector('.colaboracao-linha')) pessoas.innerHTML = htmlVazioColaboracao('group', 'Ninguém ainda.');
    const pendentes = document.getElementById('colaboracao-pendentes');
    if (!pendentes.querySelector('.colaboracao-linha')) pendentes.innerHTML = htmlVazioColaboracao('link', 'Nenhum link pendente.');
}

function abrirDoHistorico(abrir, id) {
    if (checklistSemConexao() && abrir !== abrirChecklist) { showToast(AVISO_EDICAO_OFFLINE); return; }
    fecharMenusHistorico();
    const churras = churrascosCarregados.find(c => c.id === id);
    if (churras) abrir(churras);
}

function definirMenuHistorico(menu, aberto) {
    menu.hidden = !aberto;
    menu.parentElement.querySelector('.mais-btn').setAttribute('aria-expanded', String(aberto));
}

function fecharMenusHistorico() {
    document.querySelectorAll('.history-menu:not([hidden])').forEach(menu => definirMenuHistorico(menu, false));
}

function alternarMenuHistorico(id) {
    const menu = document.getElementById(`history-menu-${id}`);
    if (!menu) return;
    const abrir = menu.hidden;
    fecharMenusHistorico();
    if (abrir) definirMenuHistorico(menu, true);
}

document.addEventListener('click', (event) => {
    if (!event.target.closest('.history-menu, .mais-btn')) fecharMenusHistorico();
});

document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const aberto = document.querySelector('.history-menu:not([hidden])');
    if (!aberto) return;
    fecharMenusHistorico();
    aberto.parentElement.querySelector('.mais-btn').focus();
});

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
    if (modoVisitante) return;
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
    definir('profile-stat-carne', textoKg(carneKg));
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
        v => textoKg(v < totalMeat ? Math.round(v * 10) / 10 : v));

    atualizarEstatisticasPerfil(data);
    atualizarProximoEvento(data);

    const recentListEl = document.getElementById('home-recent-list');
    if (!recentListEl) return;

    if (data.length === 0) {
        recentListEl.innerHTML = `
            <div class="recent-empty-state">
                <span class="material-symbols-outlined" aria-hidden="true">restaurant_menu</span>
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
            <a class="recent-activity-item" href="#detalhes" aria-label="Detalhes de ${escapeHtml(churras.nomeEvento)}" onclick='event.preventDefault(); abrirDetalhes(${escapeHtml(JSON.stringify(churras))})'>
                <div class="activity-left">
                    <div class="activity-icon-indicator">
                        <span class="material-symbols-outlined" aria-hidden="true">celebration</span>
                    </div>
                    <div class="activity-details">
                        <h4>${escapeHtml(churras.nomeEvento)}</h4>
                        <span>${dataCriacao}</span>
                    </div>
                </div>
                <div class="activity-right">
                    <span class="activity-cost">R$\u00A0${formatarMoeda(churras.valorTotal)}</span>
                    <span class="material-symbols-outlined chevron" aria-hidden="true">chevron_right</span>
                </div>
            </a>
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
    const payload = {
        nomeEvento: document.getElementById('nomeEvento').value,
        dataEvento: document.getElementById('dataEvento').value || null,
        localEvento: document.getElementById('localEvento').value || null,
        latitude: pontoLocal?.latitude ?? null,
        longitude: pontoLocal?.longitude ?? null,
        horarioEvento: normalizarHora(document.getElementById('horarioEvento').value) || null,
        duracaoHoras: duracaoDoSlider(),
        convidados: {
            homens,
            mulheres,
            criancas,
            ...restricoesNormalizadas(lerDadosDoWizard())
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
            produtosGenericos: modoVisitante ? [] : obterSelecionados('generico'),
            margemExtra: Math.min(100, Math.max(0, parseFloat(document.getElementById('margemExtra').value) || 0)),
            usarHistorico: !modoVisitante && document.getElementById('usarHistorico').checked
        }
    };

    const comboBaseId = comboSelecionadoId;

    const btn = document.getElementById('btn-submit-churras');

    if (!validarWizardCompleto()) return;

    if (salvandoChurrasco) return;
    salvandoChurrasco = true;
    btn.disabled = true;
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Processando...';

    const isEditing = churrascoEditandoId !== null;
    const method = isEditing ? 'PUT' : 'POST';
    const url = modoVisitante ? `${API_URL}/calculo` : isEditing ? `${API_URL}/churrasco/${churrascoEditandoId}` : `${API_URL}/churrasco`;

    try {
        payload.latitude = pontoLocal?.latitude ?? null;
        payload.longitude = pontoLocal?.longitude ?? null;
        if (modoVisitante) { payload.latitude = null; payload.longitude = null; payload.localEvento = null; }

        const res = await fetch(url, {
            method: method,
            headers: { 
                'Content-Type': 'application/json',
                ...(!modoVisitante ? { 'Authorization': `Bearer ${currentToken}` } : {})
            },
            body: JSON.stringify(payload)
        });

        if (res.status === 401 && !modoVisitante) {
            logout('Sua sessão expirou. Faça login novamente.', true);
            return;
        }

        if (res.ok) {
            const churras = await res.json();
            if (modoVisitante) {
                corpoVisitante = payload;
                previaVisitante = churras;
                abrirPreviaVisitante();
                return;
            }
            const totalAntesDeCriar = churrascosCarregados.length;
            if (!isEditing && comboBaseId) {
                comboBaseDoChurrasco[churras.id] = comboBaseId;
                registrarUsoCombo(comboBaseId);
            }
            if (Colaboracao.compartilhado(churras)) detalhesCompartilhados.set(churras.id, churras);
            cancelarEdicao();
            if (!isEditing) reiniciarFiltroHistorico();
            carregarHistorico();
            abrirDetalhes(churras, true);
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
        const text = modoVisitante ? 'Calcular meu churrasco' : churrascoEditandoId ? 'Atualizar Evento' : 'Calcular & Salvar';
        btn.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${icon}</span> ${text}`;
    }
}

function editarChurrasco(id) {
    const churras = churrascoPorId(id);
    if (!Colaboracao.podeEditar(churras) || !churras.configuracao || checklistSemConexao()) return;

    navigate('calculator-section');
    reiniciarBuscaDoLocal();
    limparErrosFormulario();

    churrascoEditandoId = churras.id;
    document.getElementById('churrasco-form').classList.add('modo-edicao');
    atualizarTituloTela('calculator-section');
    document.getElementById('nomeEvento').value = churras.nomeEvento;
    document.getElementById('localEvento').value = textoDoLocal(churras.localEvento);
    definirPontoLocal(pontoDoChurrasco(churras));
    const dataEl = document.getElementById('dataEvento');
    dataEl.value = churras.dataEvento || '';
    marcarDataVazia(dataEl);
    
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
    prepararWizardParaEdicao(churras.convidados);
    document.getElementById('usarHistorico').checked = churras.configuracao.usarHistorico === true;

    const btn = document.getElementById('btn-submit-churras');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">update</span> Atualizar Evento';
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
    marcarDatasVazias();
    definirPontoLocal(null);
    reiniciarBuscaDoLocal();
    limparErrosFormulario();
    atualizarMargemExtra(document.getElementById('margemExtra'));
    definirDuracaoEvento(4);
    definirSelecaoGenericos([]);
    resetarAccordion();
    resetarCombosFormulario();
    const btn = document.getElementById('btn-submit-churras');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">check_circle</span> Calcular & Salvar';
    document.getElementById('btn-cancelar-edicao').style.display = 'none';
    reiniciarWizard();
    atualizarTituloTela();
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

function marcarDataVazia(campo) {
    campo.classList.toggle('data-vazia', !campo.value);
}

function marcarDatasVazias() {
    document.querySelectorAll('input[type="date"]').forEach(marcarDataVazia);
}

['input', 'change'].forEach(tipo => document.addEventListener(tipo, (event) => {
    if (event.target.matches?.('input[type="date"]')) marcarDataVazia(event.target);
}));

// O Chrome do celular nem sempre abre o calendário ao tocar no campo; pedir explicitamente resolve. No computador o clique segue digitando.
document.addEventListener('click', (event) => {
    const campo = event.target;
    if (!campo.matches?.('input[type="date"]') || typeof campo.showPicker !== 'function' || !window.matchMedia('(pointer: coarse)').matches) return;
    try { campo.showPicker(); } catch (e) { /* já aberto ou sem permissão: o navegador cuida */ }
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
    if (modoVisitante || !currentToken) return;
    if (!forcar && produtosGenericosCache && Date.now() - produtosGenericosCarregadosEm < COMBOS_CACHE_MS) {
        renderizarProdutosGenericos();
        return;
    }
    try {
        const res = await fetch(`${API_URL}/produtos`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
        if (modoVisitante || !currentToken) return ;
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.', true);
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
    if (modoVisitante || !currentToken) return;
    if (!forcar && combosCache && Date.now() - combosCarregadosEm < COMBOS_CACHE_MS) {
        renderizarChipsCombos();
        renderizarMeusCombos();
        atualizarBotaoSalvarCombo();
        return;
    }
    try {
        const res = await fetch(`${API_URL}/combos`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
        if (modoVisitante || !currentToken) return ;
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.', true);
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

// Favoritos primeiro; o resto, do usado mais recentemente pro menos (combo nunca usado conta pela data de criação).
function ordenarPessoais(lista) {
    // A API devolve datas UTC sem o "Z"; sem ele o navegador lê como horário local e a comparação com a data local do uso erra.
    const chave = c => {
        const texto = String(c.ultimoUsoEm || c.dataCriacao || '');
        return new Date(/(Z|[+-]\d\d:?\d\d)$/.test(texto) ? texto : texto + 'Z').getTime() || 0;
    };
    return [...lista].sort((a, b) => (Number(b.favorito) - Number(a.favorito)) || (chave(b) - chave(a)));
}

function cartaoDeCombo(id, nome, icone, classes) {
    const ativo = id === comboSelecionadoId;
    return `<button type="button" class="combo-cartao${classes}${ativo ? ' ativo' : ''}" data-combo="${escapeHtml(id)}" aria-pressed="${ativo}"><span class="combo-cartao-icone"><span class="material-symbols-outlined" aria-hidden="true">${icone}</span></span><span class="combo-cartao-nome">${escapeHtml(nome)}</span></button>`;
}

function renderizarChipsCombos() {
    const el = document.getElementById('combo-chips');
    if (!el) return;
    if (modoVisitante) { el.innerHTML = htmlCartaoPersonalizado(true); return; }
    const visivel = c => !c.oculto || c.id === comboSelecionadoId;
    const gerais = combosCache ? combosCache.gerais.filter(visivel) : [];
    const pessoais = ordenarPessoais(combosCache ? combosCache.pessoais.filter(visivel) : []);
    const grupo = (titulo, cartoes) => cartoes.length === 0 ? '' : `<p class="combo-bar-titulo">${titulo}</p><div class="combo-grade">${cartoes.join('')}</div>`;

    const semCombosPessoais = combosCache && combosCache.pessoais.length === 0;
    el.innerHTML = htmlCartaoPersonalizado(comboSelecionadoId === '')
        + grupo('Combos do app', gerais.map(c => cartaoDeCombo(c.id, c.nome, iconeDoCombo(c, false), '')))
        + grupo('Seus combos', pessoais.map(c => cartaoDeCombo(c.id, c.nome, iconeDoCombo(c, true), c.favorito ? ' combo-cartao-favorito' : '')))
        + (semCombosPessoais ? htmlAvisoSemCombosPessoais() : '');
}

function htmlAvisoSemCombosPessoais() {
    return `<p class="combo-bar-titulo">Seus combos</p><div class="combo-vazio-aviso"><p>Você ainda não tem combos seus. Dá para criar e gerenciar em Meus combos.</p><button type="button" class="combo-vazio-botao" onclick="navigate('combos-section')">Meus combos<span class="material-symbols-outlined" aria-hidden="true">arrow_forward</span></button></div>`;
}

function htmlCartaoPersonalizado(ativo) {
    return `<button type="button" class="combo-cartao combo-cartao-zero${ativo ? ' ativo' : ''}" data-combo="" aria-pressed="${ativo}"><span class="combo-cartao-icone"><span class="material-symbols-outlined" aria-hidden="true">edit</span></span><span class="combo-cartao-nome"><strong>Personalizado</strong><small>Você escolhe tudo do zero</small></span><span class="material-symbols-outlined combo-cartao-check" aria-hidden="true">check</span></button>`;
}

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
    let texto = 'Salvar cardápio';
    let dica = '';
    if (salvo) {
        icone = 'check_circle';
        texto = 'Cardápio salvo';
        dica = `Salvo como "${salvo.nome}"`;
    } else if (base) {
        icone = 'update';
        texto = 'Atualizar cardápio';
        dica = `Atualizar "${base.nome}"`;
    }
    btn.innerHTML = `<span class="material-symbols-outlined" style="font-size: 20px;" aria-hidden="true">${icone}</span> ${texto}`;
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
            logout('Sua sessão expirou. Faça login novamente.', true);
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
    return `<button type="button" class="icon-btn${extraClasse}" data-combo-acao="${acao}" data-combo-id="${id}" title="${escapeHtml(titulo)}" aria-label="${escapeHtml(titulo)}"${aria}><span class="material-symbols-outlined" aria-hidden="true">${icone}</span></button>`;
}

function cartaoCombo(c, pessoal) {
    const id = escapeHtml(c.id);
    const nome = escapeHtml(c.nome);
    const sub = pessoal ? textoUltimoUso(c) : textoPlural(c.totalItens, 'item', 'itens');
    const estrela = pessoal
        ? botaoIcone('favoritar', id, 'star', `${c.favorito ? 'Remover dos favoritos' : 'Favoritar'}: ${c.nome}`, c.favorito ? ' favorito-ativo' : '', !!c.favorito)
        : '';
    const tags = etiquetasCombo(c).map(t => `<span class="combo-tag">${t}</span>`).join('');
    const ocultar = c.oculto
        ? botaoIcone('mostrar', id, 'visibility', `Mostrar combo nos atalhos: ${c.nome}`)
        : botaoIcone('ocultar', id, 'visibility_off', `Ocultar combo dos atalhos: ${c.nome}`);
    const acoes = pessoal
        ? `${botaoIcone('editar', id, 'edit', `Editar combo: ${c.nome}`)}${ocultar}${botaoIcone('excluir', id, 'delete', `Excluir combo: ${c.nome}`)}`
        : `<button type="button" class="combo-acao-texto" data-combo-acao="copiar" data-combo-id="${id}" aria-label="Copiar combo ${nome}" title="Criar uma cópia sua pra ajustar"><span class="material-symbols-outlined" aria-hidden="true">content_copy</span>Copiar</button>${ocultar}`;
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
                <button type="button" class="combo-usar-btn" data-combo-acao="usar" data-combo-id="${id}" aria-label="Usar combo ${nome}">Usar</button>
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
                <span class="material-symbols-outlined" aria-hidden="true">bookmarks</span>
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
        toggleOcultos.innerHTML = `<span>Ocultos (${ocultos.length})</span><span class="material-symbols-outlined" aria-hidden="true">expand_more</span>`;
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
            logout('Sua sessão expirou. Faça login novamente.', true);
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
            logout('Sua sessão expirou. Faça login novamente.', true);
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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Salvando...';
    try {
        const res = await fetch(`${API_URL}/combos/${encodeURIComponent(comboEditandoId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ nome, ...itens })
        });
        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.', true);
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
            logout('Sua sessão expirou. Faça login novamente.', true);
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
    const chip = event.target.closest('#combo-chips .combo-cartao');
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
            logout('Sua sessão expirou. Faça login novamente.', true);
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
                    logout('Sua sessão expirou. Faça login novamente.', true);
                    return;
                }

                if (res.ok) {
                    limparPersonalizacoesQr(id);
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

function abrirDetalhes(churras, avisarClima = false) {
    if (Colaboracao.papel(churras) === 'ajudante') { abrirChecklist(churras, 'history-section'); return; }
    telaVoltarDetalhes = telaAtiva();
    churrascoExibindoModal = churras;
    
    document.getElementById('detalhes-titulo').innerText = churras.nomeEvento;
    const gerencia = Colaboracao.podeGerenciar(churras);
    document.getElementById('detalhes-convidar-ajudantes').hidden = !gerencia;
    document.getElementById('detalhes-colaboracao').innerHTML = gerencia ? '' : contextoColaboracao(churras);

    const dataEventoObj = formatarDataEvento(churras.dataEvento);
    let html = `
        <div class="material-card section-card detalhes-info-card">
            <div class="detalhes-info-linha">
                <span class="material-symbols-outlined" aria-hidden="true">event</span>
                ${dataEventoObj ? dataEventoObj.toLocaleDateString('pt-BR') : 'Data a definir'}
                -  ${churras.horarioEvento ? escapeHtml(churras.horarioEvento) + 'h' : 'Horário a definir'}
            </div>
            <div class="detalhes-info-linha">
                <span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span>
                ${churras.duracaoHoras ? `${Number(churras.duracaoHoras)}h de duração` : 'Duração padrão (4h)'}
            </div>
            <div class="detalhes-info-linha">
                <span class="material-symbols-outlined" aria-hidden="true">location_on</span>
                ${churras.localEvento ? escapeHtml(churras.localEvento) : (pontoDoChurrasco(churras) ? 'Local marcado no mapa' : 'Local a definir')}
                ${pontoDoChurrasco(churras) ? `<button type="button" class="detalhes-mapa-botao" onclick="window.open(urlDoMapa(pontoDoChurrasco(churrascoExibindoModal)), '_blank', 'noopener')"><span class="material-symbols-outlined" aria-hidden="true">map</span>Ver no mapa</button>` : ''}
            </div>
            <div class="detalhes-info-linha">
                <span class="material-symbols-outlined" aria-hidden="true">group</span>
                ${[
                    churras.convidados.homens > 0 ? `${churras.convidados.homens} Homens` : null,
                    churras.convidados.mulheres > 0 ? `${churras.convidados.mulheres} Mulheres` : null,
                    churras.convidados.criancas > 0 ? `${churras.convidados.criancas} Crianças` : null
                ].filter(Boolean).join(', ')}${textoRestricoes(churras.convidados)}
            </div>
        </div>

        <div id="detalhes-clima"></div>

        <div id="detalhes-resumo-carnes"></div>

        <div class="material-card section-card">
            <h3 class="card-title">
                <span class="material-symbols-outlined" aria-hidden="true">shopping_bag</span>
                Lista de compras
            </h3>
            <p class="legenda-acoes-item"><span class="material-symbols-outlined" aria-hidden="true">edit</span> Quantidade <span class="material-symbols-outlined" aria-hidden="true">sell</span> Valor</p>
            <div id="modal-itens-lista"></div>
            <div class="detalhes-totais">
                <div class="total-row">
                    <span>Total Estimado</span>
                    <span id="modal-total-estimado">R$\u00A00,00</span>
                </div>
                <div class="per-person-row">
                    <div class="per-person-left">
                        <span>Por pessoa</span>
                        <strong id="modal-por-pessoa-valor" class="por-pessoa-valor"></strong>
                    </div>
                    <button type="button" id="modal-per-person-value" class="clickable" onclick="abrirDivisao(churrascoExibindoModal)">Ver divisão <span class="material-symbols-outlined per-person-chevron" aria-hidden="true">chevron_right</span></button>
                </div>
            </div>
            <button type="button" class="btn secondary-btn lista-compras-abrir" onclick="abrirChecklist(churrascoExibindoModal)">
                <span class="material-symbols-outlined" aria-hidden="true">check_circle</span> Marcar o que já comprei
            </button>
        </div>
    `;

    if (churrascoRealizado(churras.dataEvento, churras.horarioEvento, churras.duracaoHoras, new Date())) {
        const resumo = resumoComoFoi(churras.listaDeCompras);
        html += resumo.respondidos
            ? `<div class="material-card section-card comofoi-card"><h3>Como foi?</h3>
            ${htmlResumoComoFoi(resumo)}
            <button type="button" class="btn secondary-btn" onclick="abrirComoFoi(churrascoExibindoModal)">Ajustar respostas</button></div>`
            : `<div class="material-card section-card comofoi-card comofoi-card-vazio">
            <div class="comofoi-cabeca"><span class="comofoi-icone"><span class="material-symbols-outlined" aria-hidden="true">local_fire_department</span></span>
            <div><h3>Como foi o churrasco?</h3><p>Conte o que sobrou e o que faltou: leva 1 minuto e deixa a próxima lista mais certeira.</p></div></div>
            <button type="button" class="btn primary-btn" onclick="abrirComoFoi(churrascoExibindoModal)">Contar como foi</button></div>`;
    }
    document.getElementById('detalhes-body').innerHTML = html;
    navigate('detalhes-section');

    renderizarResumoCarnes('detalhes-resumo-carnes', churras);
    renderizarListaComprasDetalhes();
    carregarNomeadosDetalhes(churras);
    atualizarBotaoSalvarCombo();
    if (!combosCache) carregarCombos();
    carregarClimaNosDetalhes(churras, avisarClima);
}

// Mesmos pesos médios de Resultado.PesoUnidadeKg (C#) -- itens vendidos em "unidade".
const PESO_UNIDADE_KG = { 'Frango Inteiro': 1.8, 'Leitão': 7.0 };

function calcularResumoCarnes(listaDeCompras) {
    return CATEGORIAS_CARNE.map(categoria => {
        const itens = listaDeCompras.filter(i => i.categoria === categoria);
        if (itens.length === 0) return null;
        const kg = itens.reduce((soma, i) =>
            soma + (i.unidadeMedida === 'kg' ? i.quantidade : (PESO_UNIDADE_KG[i.nome] || 0) * i.quantidade), 0);
        return { categoria, label: CHECKLIST_CATEGORIAS[categoria].label, kg, cortes: itens.length };
    }).filter(Boolean);
}

function renderizarResumoCarnes(containerId, churras, somenteLeitura = false) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const resumo = churras ? calcularResumoCarnes(churras.listaDeCompras || []) : [];
    if (resumo.length === 0) {
        container.innerHTML = '';
        return;
    }

    const totalKg = resumo.reduce((soma, r) => soma + r.kg, 0);
    const petiscosKg = petiscosEmKg(churras.listaDeCompras || []);
    container.innerHTML = `
        <div class="material-card section-card resumo-carnes">
            <h3 class="card-title">
                <span class="material-symbols-outlined" aria-hidden="true">kebab_dining</span>
                Resumo de Carnes
            </h3>
            ${resumo.map(r => `
                <div class="item-row">
                    <span class="item-row-nome">${r.label}</span>
                    <b>${textoKg(r.kg)}</b>
                    ${!somenteLeitura ? `<button type="button" class="icon-btn item-preco-editar-btn item-editar-btn" title="Ajustar quantidade de ${escapeHtml(r.label)}" aria-label="Ajustar quantidade de ${escapeHtml(r.label)}"
                        onclick="abrirAjustarPeso(${r.categoria})">
                        <span class="material-symbols-outlined" aria-hidden="true">edit</span>
                    </button>` : ''}
                </div>
            `).join('')}
            <div class="item-row resumo-carnes-total">
                <span class="item-row-nome">Total dos cortes de carne</span>
                <b>${textoKg(totalKg)}</b>
            </div>
            ${petiscosKg > 0 ? `
            <div class="item-row resumo-carnes-petiscos">
                <span class="item-row-nome">Petiscos em kg (fora do total)</span>
                <b>${textoKg(petiscosKg)}</b>
            </div>` : ''}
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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/churrasco/${churrascoId}/carne/${categoria}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ pesoKg })
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.', true);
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

let nomeadosDetalhes = null;

function atualizarPorPessoaDetalhes() {
    const churras = churrascoExibindoModal;
    const el = document.getElementById('modal-por-pessoa-valor');
    if (!churras || !el) return;
    const emCache = convidadosEmCache(churras.id);
    const buscado = nomeadosDetalhes?.id === churras.id ? nomeadosDetalhes : null;
    const dividindo = churras.dividirConta !== false;
    if (dividindo && !emCache && !buscado) {
        el.textContent = '…';
        return;
    }
    const texto = textoPorPessoaDetalhes(churras, calcularDivisao(churras, emCache || buscado?.lista || []), reais);
    el.textContent = dividindo && !emCache && buscado?.falhou ? `${texto} (estimado)` : texto;
}

async function carregarNomeadosDetalhes(churras) {
    nomeadosDetalhes = null;
    if (churras.dividirConta === false || convidadosEmCache(churras.id)) return;
    let lista = null;
    try {
        lista = (await chamarConvidados(churras.id, '')) || [];
    } catch (e) {
        lista = null;
    }
    if (churrascoExibindoModal?.id !== churras.id) return;
    if (lista) cacheConvidados.set(churras.id, lista);
    nomeadosDetalhes = { id: churras.id, lista: lista || [], falhou: !lista };
    atualizarPorPessoaDetalhes();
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
    atualizarPorPessoaDetalhes();
}

// Lápis = quantidade, saco de dinheiro = valor; coloridos quando o item já foi ajustado nesse churrasco.
// Item sem os valores originais salvos (ajustado antes do botão existir) não tem como voltar.
function itemFoiAlterado(item) {
    if (item.quantidadeOriginal == null || item.valorOriginal == null) return false;
    return Math.abs(item.quantidade - item.quantidadeOriginal) > 1e-9 || Math.abs(item.valorAproximado - item.valorOriginal) > 0.005;
}

function htmlBotoesAjusteItem(item, comIds = false) {
    const nome = escapeHtml(item.nome);
    const nomeNoClique = escapeAttr(item.nome);
    const qtdAjustada = item.quantidadeAjustadaPeloUsuario;
    const valorAjustado = item.ajustadoPeloUsuario;
    const alterado = itemFoiAlterado(item);
    return `
        <button type="button" class="icon-btn item-reset-btn${alterado ? '' : ' oculto'}"
            ${alterado ? '' : 'tabindex="-1" aria-hidden="true"'}
            title="Redefinir para o valor calculado pelo sistema"
            aria-label="Redefinir ${nome} para o valor calculado pelo sistema"
            onclick="abrirRedefinirItem('${item.id}')">
            <span class="material-symbols-outlined" aria-hidden="true">restart_alt</span>
        </button>
        <button type="button" class="icon-btn item-editar-btn${qtdAjustada ? ' item-editar-btn-ajustado' : ''}"
            title="${qtdAjustada ? 'Quantidade ajustada por você -- clique pra mudar de novo' : 'Ajustar quantidade'}"
            aria-label="Ajustar quantidade de ${nome}"
            onclick="abrirAjustarQuantidade('${item.id}')">
            <span class="material-symbols-outlined" aria-hidden="true">edit</span>
        </button>
        <button type="button" class="icon-btn item-preco-editar-btn${valorAjustado ? ' item-preco-editar-btn-ajustado' : ''}"
            ${comIds ? `id="checklist-item-editar-btn-${item.id}"` : ''}
            title="${valorAjustado ? 'Valor ajustado por você -- clique pra mudar de novo' : 'Ajustar valor'}"
            aria-label="Ajustar valor de ${nome}"
            onclick="abrirAjustarPreco('${item.id}', '${nomeNoClique}', ${item.valorAproximado})">
            <span class="material-symbols-outlined" aria-hidden="true">sell</span>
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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Redefinindo...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/churrasco/item/${itemId}/redefinir`, {
            method: 'PATCH',
            headers: { 'Authorization': `Bearer ${currentToken}` }
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.', true);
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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/churrasco/item/${itemId}/quantidade`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ quantidade })
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.', true);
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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/churrasco/item/${itemId}/preco`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ novoValor })
        });

        if (res.status === 401) {
            logout('Sua sessão expirou. Faça login novamente.', true);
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

function itensDoChurrascoConvidados() {
    return churrascoConvidadosAtual?.listaDeCompras || [];
}

function chavesExistentesConvidados() {
    return new Set(itensDoChurrascoConvidados().map(chaveDoItemLista));
}

const DICAS_MODO_LEVA = [
    'O gasto entra na conta de todos; o que passar da parte da pessoa você devolve a ela.',
    'Não cobra nada: o item sai do total e a parte de todos diminui.',
    'O gasto só desconta a parte da pessoa; se passar, não há devolução e a sobra baixa a parte dos outros.'
];

function opcoesModoLeva(nomeCru) {
    const nome = escapeHtml(nomeCru);
    return [
        { modo: null, titulo: 'Só leva, a conta não muda', dica: `O valor do item continua na conta de todos. ${nome} paga a própria parte e ninguém recebe de volta.` },
        { modo: MODO_LEVA.RACHAR, titulo: `${nome} comprou e recebe de volta`, dica: DICAS_MODO_LEVA[MODO_LEVA.RACHAR] },
        { modo: MODO_LEVA.POR_CONTA_DELE, titulo: `É presente de ${nome}, ninguém paga`, dica: DICAS_MODO_LEVA[MODO_LEVA.POR_CONTA_DELE] },
        { modo: MODO_LEVA.SEM_TROCO, titulo: `Descontar só da parte de ${nome}`, dica: DICAS_MODO_LEVA[MODO_LEVA.SEM_TROCO] }
    ];
}

// O que um item levado muda na conta, em poucas palavras ("R$ 150,00 · recebe de volta"); vazio se nada.
function extraDaLeva(detalhe) {
    if (!detalhe) return '';
    if (detalhe.modo === MODO_LEVA.POR_CONTA_DELE) return 'presente';
    return `${reais(detalhe.custo)} · ${detalhe.modo === MODO_LEVA.SEM_TROCO ? 'desconta da parte' : 'recebe de volta'}`;
}

function itensLevadosComConta(convidado, itens) {
    const itemPorChave = new Map(itens.map(i => [chaveDoItemLista(i), i]));
    const detalhePorChave = new Map((convidado.levaDetalhes || []).map(d => [d.chave, d]));
    return (convidado.leva || []).filter(chave => itemPorChave.has(chave)).map(chave =>
        ({ chave, nome: itemPorChave.get(chave).nome, extra: extraDaLeva(detalhePorChave.get(chave)) }));
}

function dadosDoConvidado(c) {
    const existentes = chavesExistentesConvidados();
    return {
        nome: c.nome,
        tipo: c.tipo,
        porcao: c.porcao ?? 1,
        naoBebeAlcool: c.naoBebeAlcool,
        naoComeCarne: c.naoComeCarne,
        confirmouPresenca: c.confirmouPresenca,
        jaPagou: c.jaPagou,
        naoPaga: c.naoPaga,
        motivoNaoPaga: c.motivoNaoPaga ?? null,
        valorPago: c.valorPago ?? null,
        ajuda: c.ajuda || 0,
        leva: c.leva.filter(chave => existentes.has(chave)),
        levaDetalhes: (c.levaDetalhes || []).filter(d => existentes.has(d.chave))
    };
}

const cacheConvidados = new Map();

// Lista da última vez que o churrasco foi aberto: aparece na hora e a versão do servidor chega por cima.
function convidadosEmCache(churrascoId) {
    const lista = cacheConvidados.get(churrascoId);
    return lista ? lista.filter(c => !convidadosRemovendo.has(c.id)) : null;
}

function abrirConvidados(churras, voltarPara = telaAtiva()) {
    if (!Colaboracao.podeEditar(churras)) return;
    telaVoltarConvidados = voltarPara;
    churrascoConvidadosAtual = churras;
    const emCache = convidadosEmCache(churras.id);
    convidadosLista = emCache || [];
    convidadosListaPronta = !!emCache;
    erroDosConvidados = null;
    restricoesLocais = null;
    restricoesAbertas = {};
    document.getElementById('convidados-restricoes').hidden = true;
    document.getElementById('convidados-restricoes').open = false;
    const painelConvite = document.getElementById('convidados-convite');
    painelConvite.hidden = !Colaboracao.podeGerenciar(churras);
    painelConvite.textContent = '';
    if (Colaboracao.podeGerenciar(churras)) conviteDe(churras.id).menuAberto = false;
    document.getElementById('convidados-titulo').innerText = churras.nomeEvento;
    limparErroConvidado();
    reiniciarFiltroConvidados();
    if (!emCache) {
        document.getElementById('convidados-cabecalho').hidden = true;
        document.getElementById('convidados-filtro').hidden = true;
        document.getElementById('convidados-lista').innerHTML = '<div class="empty-state">Carregando convidados...</div>';
    }
    navigate('convidados-section');
    if (emCache) renderizarConvidados();
    carregarConvidados();
    if (Colaboracao.podeGerenciar(churras)) atualizarConviteDaTela(churras.id);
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

function atualizarAvisoTipoLote() {
    const escolhido = document.querySelector('input[name="convidado-novo-tipo"]:checked');
    document.getElementById('convidados-lote-tipo-aviso').textContent = textoTipoDoLote(escolhido ? Number(escolhido.value) : null);
}

function sincronizarAlcoolConvidado(qual, reiniciar = false) {
    if (qual === 'novo') atualizarAvisoTipoLote();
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

function naoBebeEscolhidoNoNovo() {
    const caixa = document.getElementById('convidado-novo-nao-bebe');
    return caixa.disabled ? caixa.dataset.antes === '1' : caixa.checked;
}

function marcasNovoConvidado(tipo) {
    return {
        naoBebeAlcool: tipo === 2 || naoBebeEscolhidoNoNovo(),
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
    document.getElementById('convidado-novo-tipo-rotulo').textContent = rotuloTipoDoNovo(ativo);
    atualizarAvisoTipoLote();
    const rotulos = rotulosRestricaoDoNovo(ativo);
    document.getElementById('convidado-novo-nao-bebe-texto').textContent = rotulos.naoBebe;
    document.getElementById('convidado-novo-nao-come-texto').textContent = rotulos.naoCome;
}

function abrirAdicionarConvidado(lote = false) {
    if (limpezaPendenteId && limpezaPendenteId === churrascoConvidadosAtual?.id) {
        showToast('Termine a limpeza da lista ou toque em Desfazer antes de adicionar.', 'error');
        return;
    }
    limparErroConvidado();
    document.getElementById('convidado-novo-nome').value = '';
    document.getElementById('convidado-lote-nomes').value = '';
    limparMarcasNovoConvidado();
    definirModoLoteConvidado(lote === true);
    document.querySelectorAll('input[name="convidado-novo-tipo"]').forEach(radio => {
        radio.checked = filtroConvidados !== 'todos' && radio.value === filtroConvidados;
    });
    sincronizarAlcoolConvidado('novo', true);
    document.getElementById('convidado-adicionar-modal').classList.add('active');
    document.getElementById(lote === true ? 'convidado-lote-nomes' : 'convidado-novo-nome').focus({ preventScroll: true });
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
function tipoNovoConvidado(lote = false) {
    const escolhido = document.querySelector('input[name="convidado-novo-tipo"]:checked');
    if (escolhido) return Number(escolhido.value);
    const grupo = document.getElementById('convidado-novo-tipo-grupo');
    marcarErroConvidado(grupo, textoErroTipoDoNovo(lote), grupo.parentElement);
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
        erroDosConvidados = null;
        renderizarConvidados();
        await repararRestricoesDoCalculo();
    } catch (e) {
        if (churras !== churrascoConvidadosAtual) return;
        convidadosListaPronta = true;
        erroDosConvidados = e.message;
        if (telaAtiva() === 'divisao-section') renderizarDivisao();
        document.getElementById('convidados-cabecalho').hidden = true;
        document.getElementById('convidados-filtro').hidden = true;
        document.getElementById('convidados-lista').innerHTML = `<div class="empty-state">${escapeHtml(e.message)}</div>`;
    }
}

function htmlTagsConvidado(c) {
    const restricoes = [
        c.naoBebeAlcool ? { classe: 'alcool', icone: 'no_drinks', texto: 'Não bebe álcool' } : null,
        c.naoComeCarne ? { classe: 'carne', icone: 'grass', texto: 'Não come carne' } : null,
        c.naoPaga && c.motivoNaoPaga ? { classe: 'naopaga', icone: 'money_off', texto: `Não paga · ${escapeHtml(c.motivoNaoPaga)}` } : null
    ].filter(Boolean);
    const porcao = c.porcao === 0 ? 'Porção pequena' : c.porcao === 2 ? 'Porção grande' : '';
    const selo = porcao ? `<span class="convidado-tag">${porcao}</span>` : '';
    return `<span class="convidado-tag">${TIPOS_CONVIDADO[c.tipo] ?? 'Convidado'}</span>` + selo + restricoes.map(r =>
        `<span class="convidado-tag convidado-tag-${r.classe}"><span class="material-symbols-outlined" aria-hidden="true">${r.icone}</span>${r.texto}</span>`).join('');
}

function criancaForaDaConta(c) {
    return ehCriancaFora(c, churrascoConvidadosAtual);
}

function htmlMarcaConvidado(c, campo, icone, texto) {
    const ativa = c[campo];
    return `<button type="button" class="convidado-marca convidado-marca-${campo}${ativa ? ' ativa' : ''}" aria-pressed="${ativa}" onclick="alternarMarcaConvidado('${c.id}', '${campo}')">
        <span class="material-symbols-outlined" aria-hidden="true">${icone}</span> ${texto}
    </button>`;
}

function htmlConvidado(c) {
    const leva = itensLevadosComConta(c, itensDoChurrascoConvidados());
    const nome = escapeHtml(c.nome);
    return `
        <div class="convidado-card" data-convidado-id="${c.id}">
            <div class="convidado-topo">
                <div class="convidado-info">
                    <strong class="convidado-nome">${nome}</strong>
                </div>
                <div class="convidado-acoes">
                    <button type="button" class="icon-btn" onclick="abrirEditarConvidado('${c.id}')" title="Editar" aria-label="Editar ${nome}">
                        <span class="material-symbols-outlined" aria-hidden="true">edit</span>
                    </button>
                    <button type="button" class="icon-btn danger" onclick="removerConvidado('${c.id}')" title="Remover" aria-label="Remover ${nome}">
                        <span class="material-symbols-outlined" aria-hidden="true">delete</span>
                    </button>
                </div>
            </div>
            <div class="convidado-tags">${htmlTagsConvidado(c)}</div>
            <div class="convidado-marcas">
                ${htmlMarcaConvidado(c, 'confirmouPresenca', 'check_circle', 'Confirmou presença')}
                ${criancaForaDaConta(c) && !c.naoPaga ? '' : htmlMarcaConvidado(c, 'naoPaga', 'money_off', 'Não paga a divisão')}
            </div>
            ${leva.length ? `<div class="convidado-leva"><span class="material-symbols-outlined" aria-hidden="true">shopping_bag</span><strong class="convidado-leva-rotulo">Leva:</strong>${leva.map(l => `<span class="convidado-leva-chip">${escapeHtml(l.nome)}${l.extra ? ` <small>${escapeHtml(l.extra)}</small>` : ''}</span>`).join('')}</div>` : ''}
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
    [detalhesCompartilhados.get(fresco.id), churrascoConvidadosAtual, churrascoChecklistAtual, churrascoDivisaoAtual, churrascoExibindoModal, ...churrascosCarregados].forEach(c => {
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
        latitude: atual.latitude ?? null,
        longitude: atual.longitude ?? null,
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
            margemExtra: c.margemExtra || 0,
            usarHistorico: c.usarHistorico === true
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
                ${textoRestricaoSub(marcados, valor) ? `<span class="restricao-sub">${textoRestricaoSub(marcados, valor)}</span>` : ''}
            </div>
            <div class="restricao-stepper">
                <button type="button" class="icon-btn" onclick="ajustarRestricao('${campo}', '${tipo}', -1)" aria-label="Diminuir: ${rotulo}" ${valor <= marcados ? 'disabled' : ''}>
                    <span class="material-symbols-outlined" aria-hidden="true">remove</span>
                </button>
                <output class="restricao-valor" aria-live="polite">${valor}</output>
                <button type="button" class="icon-btn" onclick="ajustarRestricao('${campo}', '${tipo}', 1)" aria-label="Aumentar: ${rotulo}" ${valor >= teto ? 'disabled' : ''}>
                    <span class="material-symbols-outlined" aria-hidden="true">add</span>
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
                <span class="restricao-icone" aria-hidden="true"><span class="material-symbols-outlined" aria-hidden="true">${restricao.icone}</span></span>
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

const GRUPOS_NOMEADOS = CAMPOS_CALCULO.slice(0, 3);

const TEXTO_VAZIO_POR_TIPO = [
    { campo: 'homens', singular: 'homem', plural: 'homens' },
    { campo: 'mulheres', singular: 'mulher', plural: 'mulheres' },
    { campo: 'criancas', singular: 'criança', plural: 'crianças' }
];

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

const LIMITE_LISTA_SEM_FILTRO = 8;

function atualizarFiltroConvidados() {
    const mostrar = convidadosLista.length > LIMITE_LISTA_SEM_FILTRO;
    document.getElementById('convidados-filtro').hidden = !mostrar;
    if (!mostrar && filtroConvidados !== 'todos') reiniciarFiltroConvidados();
}

function textoCabecalhoConvidados() {
    const total = convidadosLista.length;
    const nomeados = contagemDaLista();
    const noCalculo = churrascoConvidadosAtual.convidados;
    let faltam = 0;
    let acima = 0;
    GRUPOS_NOMEADOS.forEach(({ campo }) => {
        const diferenca = nomeados[campo] - (noCalculo[campo] || 0);
        if (diferenca < 0) faltam -= diferenca;
        else acima += diferenca;
    });
    const confirmaram = convidadosLista.filter(c => c.confirmouPresenca).length;
    const partes = [`${total} ${total === 1 ? 'convidado' : 'convidados'}`, `${confirmaram} ${confirmaram === 1 ? 'confirmou' : 'confirmaram'}`];
    if (faltam > 0) partes.push(faltam === 1 ? 'falta 1 nome' : `faltam ${faltam} nomes`);
    if (acima > 0) partes.push(`${acima} a mais que no cálculo`);
    return partes.join(' · ');
}

async function atualizarComprasPorPorcao() {
    const id = churrascoConvidadosAtual?.id;
    if (!id || modoVisitante) return;
    const botao = document.getElementById('convidados-atualizar-porcao');
    botao.disabled = true;
    try {
        const salvo = await aplicarNoCalculo(id, () => {});
        if (salvo) showToast('Lista de compras atualizada.');
    } catch (erro) {
        showToast(erro.message, 'error');
    } finally {
        botao.disabled = false;
    }
}

function atualizarResumoConvidados() {
    document.getElementById('convidados-aviso-porcao').hidden = !convidadosLista.some(c => c.porcao === 0 || c.porcao === 2);
    const total = convidadosLista.length;
    document.getElementById('convidados-cabecalho').hidden = total === 0;
    if (total > 0) document.getElementById('convidados-cabecalho-texto').textContent = textoCabecalhoConvidados();
    renderizarRestricoes();

    if (telaAtiva() === 'divisao-section') renderizarDivisao();
}

// Em ordem alfabética (pt-BR); o tipo aparece em cada cartão e o filtro separa por tipo.
function htmlListaOrdenada(convidados) {
    return [...convidados].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(htmlConvidado).join('');
}

function renderizarConvidados() {
    const lista = document.getElementById('convidados-lista');
    atualizarFiltroConvidados();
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
    const motivoAntes = c.motivoNaoPaga;
    if (campo === 'naoPaga' && !c.naoPaga) c.motivoNaoPaga = null;
    if (campo === 'naoPaga' && c.naoPaga && c.jaPagou) showToast(`${c.nome} estava marcado como pagou. Confira na aba Divisão.`);
    atualizarCardConvidado(c);
    salvarConvidado(c, campo, () => { c.motivoNaoPaga = motivoAntes; });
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
function salvarConvidado(c, campoParaReverter, aoReverter) {
    const churrascoId = churrascoConvidadosAtual.id;
    const anterior = filaSalvarConvidado.get(c.id) || Promise.resolve();
    const atual = anterior.then(async () => {
        try {
            await executarNaFila(() => chamarConvidados(churrascoId, `/${c.id}`, 'PUT', dadosDoConvidado(c)));
        } catch (e) {
            if (campoParaReverter && convidadosLista.includes(c)) {
                c[campoParaReverter] = !c[campoParaReverter];
                if (aoReverter) aoReverter();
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

async function adicionarConvidadosEmLote() {
    if (adicionandoConvidado) return;
    const churras = churrascoConvidadosAtual;
    const campo = document.getElementById('convidado-lote-nomes');
    const lote = lerLoteConvidados(campo.value);
    if (lote.erro) {
        marcarErroConvidado(campo, lote.erro, campo.parentElement);
        campo.focus();
        return;
    }
    const itens = lote.itens;
    if (itens.length === 0) {
        marcarErroConvidado(campo, 'Cole pelo menos um nome.', campo.parentElement);
        campo.focus();
        return;
    }
    const comNomeGrande = itens.find(item => item.nome.length > LIMITE_NOME_CONVIDADO);
    if (comNomeGrande) {
        marcarErroConvidado(campo, `"${comNomeGrande.nome.slice(0, 20)}..." passa de ${LIMITE_NOME_CONVIDADO} caracteres.`, campo.parentElement);
        return;
    }
    const cabem = LIMITE_CONVIDADOS - convidadosLista.length;
    if (itens.length > cabem) {
        marcarErroConvidado(campo, `A lista aceita no máximo ${LIMITE_CONVIDADOS} convidados (cabem mais ${Math.max(0, cabem)}).`, campo.parentElement);
        return;
    }
    let tipoPadrao = null;
    if (itens.some(item => item.tipo === null)) {
        tipoPadrao = tipoNovoConvidado(true);
        if (tipoPadrao === null) return;
    }
    const tipos = itens.map(item => item.tipo ?? tipoPadrao);

    const botao = document.getElementById('btn-adicionar-convidado');
    adicionandoConvidado = true;
    botao.disabled = true;
    try {
        const excessos = excessosDoCalculo(convidadosLista, [...convidadosLista, ...tipos.map(tipo => ({ tipo, ...marcasNovoConvidado(tipo) }))]);
        const envio = { nomes: itens.map(item => item.nome), tipo: tipos[0], tipos, naoBebeAlcool: naoBebeEscolhidoNoNovo(), naoComeCarne: marcasNovoConvidado(tipos[0]).naoComeCarne };

        const novos = await executarNaFila(() => chamarConvidados(churras.id, '/lote', 'POST', envio));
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
    const caixa = evento.target;
    if (!caixa.classList.contains('convidado-leva-check')) return;
    atualizarContagemLeva();
    if (!caixa.checked) return;

    const outros = convidadosLista.filter(c => c.id !== convidadoEditandoId && c.leva.includes(caixa.value));
    if (outros.length > 0) {
        const editando = convidadosLista.find(c => c.id === convidadoEditandoId);
        const quer = await perguntarLevaRepetida(caixa.nextElementSibling.textContent, outros.map(c => c.nome), document.getElementById('convidado-editar-nome').value.trim() || editando?.nome || 'essa pessoa');
        if (!quer) {
            caixa.checked = false;
            atualizarContagemLeva();
            return;
        }
    }
}

function atualizarContagemLeva() {
    const n = document.querySelectorAll('#convidado-editar-leva .convidado-leva-check:checked').length;
    document.getElementById('convidado-editar-leva-contagem').textContent = n === 0 ? 'nenhum item' : n === 1 ? '1 item' : `${n} itens`;
    document.getElementById('convidado-editar-leva-ir').hidden = n === 0;
    renderizarDetalhesLeva();
}

function irParaAcertoDoGasto() {
    const alvo = document.getElementById('convidado-editar-leva-detalhes');
    const titulo = alvo.querySelector('.convidado-leva-grupo');
    if (!titulo) return;
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    titulo.scrollIntoView({ block: 'start', behavior: reduzido ? 'auto' : 'smooth' });
    alvo.classList.remove('leva-destaque');
    void alvo.offsetWidth;
    alvo.classList.add('leva-destaque');
    alvo.querySelector('input[type="radio"]:checked')?.focus({ preventScroll: true });
}

// Como cada item levado entra na conta: o que foi escolhido fica aqui até salvar (itens desmarcados guardam a escolha, mas não são enviados).
let detalhesLevaEmEdicao = new Map();
let chavesDosDetalhesLeva = [];

function carregarDetalhesLeva(c) {
    detalhesLevaEmEdicao = new Map((c.levaDetalhes || []).map(d => [d.chave, {
        modo: d.modo,
        custo: d.custo != null ? d.custo.toFixed(2).replace('.', ',') : ''
    }]));
}

function htmlDetalheLeva(chave, nome, indice, quem) {
    const estado = detalhesLevaEmEdicao.get(chave) || { modo: null, custo: '' };
    const pedeCusto = estado.modo === MODO_LEVA.RACHAR || estado.modo === MODO_LEVA.SEM_TROCO;
    const opcoes = opcoesModoLeva(quem).map(({ modo, titulo, dica }) =>
        `<label class="leva-opcao"><input type="radio" name="leva-modo-${indice}" ${estado.modo === modo ? 'checked' : ''} onchange="escolherModoLeva(${indice}, ${modo})"><span class="leva-opcao-texto"><strong>${titulo}</strong><small>${dica}</small></span></label>`).join('');
    return `
        <div class="leva-detalhe">
            <strong class="leva-detalhe-nome">${escapeHtml(nome)}</strong>
            <div class="leva-opcoes" role="radiogroup" aria-label="Como ${escapeHtml(nome)} entra na conta">${opcoes}</div>
            ${pedeCusto ? `<div class="input-field leva-detalhe-custo">
                <label for="leva-custo-${indice}">Quanto foi gasto (R$)</label>
                <input type="text" id="leva-custo-${indice}" inputmode="decimal" autocomplete="off" maxlength="12" value="${escapeHtml(estado.custo)}" oninput="digitarCustoLeva(${indice}, this.value)">
            </div>` : ''}
        </div>`;
}

function atualizarNomeNasOpcoes() {
    const quem = document.getElementById('convidado-editar-nome').value.trim() || convidadosLista.find(c => c.id === convidadoEditandoId)?.nome || 'convidado';
    const opcoes = opcoesModoLeva(quem);
    document.querySelectorAll('#convidado-editar-leva-detalhes .leva-opcoes').forEach(grupo => {
        grupo.querySelectorAll('.leva-opcao-texto').forEach((texto, i) => {
            texto.querySelector('strong').innerHTML = opcoes[i].titulo;
            texto.querySelector('small').innerHTML = opcoes[i].dica;
        });
    });
}

function renderizarDetalhesLeva() {
    const alvo = document.getElementById('convidado-editar-leva-detalhes');
    if (!alvo) return;
    const nomes = new Map(itensDoChurrascoConvidados().map(i => [chaveDoItemLista(i), i.nome]));
    const quem = document.getElementById('convidado-editar-nome').value.trim() || convidadosLista.find(c => c.id === convidadoEditandoId)?.nome || 'convidado';
    chavesDosDetalhesLeva = Array.from(document.querySelectorAll('#convidado-editar-leva .convidado-leva-check:checked')).map(i => i.value);
    alvo.innerHTML = chavesDosDetalhesLeva.length === 0 ? '' : `
        <h5 class="convidado-leva-grupo">Como acertar o gasto</h5>
        ${chavesDosDetalhesLeva.map((chave, indice) => htmlDetalheLeva(chave, nomes.get(chave) || '', indice, quem)).join('')}`;
}

function escolherModoLeva(indice, modo) {
    const chave = chavesDosDetalhesLeva[indice];
    if (chave === undefined) return;
    detalhesLevaEmEdicao.set(chave, { custo: '', ...detalhesLevaEmEdicao.get(chave), modo });
    renderizarDetalhesLeva();
    (document.getElementById(`leva-custo-${indice}`) || document.querySelector(`input[name="leva-modo-${indice}"]:checked`))?.focus();
}

function digitarCustoLeva(indice, valor) {
    const chave = chavesDosDetalhesLeva[indice];
    if (chave === undefined) return;
    detalhesLevaEmEdicao.set(chave, { modo: null, ...detalhesLevaEmEdicao.get(chave), custo: valor });
}

// Devolve os detalhes dos itens marcados (só os que tiveram um jeito escolhido); nulo se algum custo estiver faltando.
function lerDetalhesLeva() {
    const resultado = [];
    for (let indice = 0; indice < chavesDosDetalhesLeva.length; indice++) {
        const chave = chavesDosDetalhesLeva[indice];
        const estado = detalhesLevaEmEdicao.get(chave);
        if (!estado || estado.modo === null) continue;
        if (estado.modo === MODO_LEVA.POR_CONTA_DELE) {
            resultado.push({ chave, modo: estado.modo, custo: null });
            continue;
        }
        const custo = lerValorDespesa(estado.custo || '');
        if (!(custo >= 0.01 && custo <= 100000)) {
            const campo = document.getElementById(`leva-custo-${indice}`);
            marcarErroConvidado(campo, 'Informe quanto foi gasto, entre R$ 0,01 e R$ 100.000,00.');
            campo.focus();
            return null;
        }
        resultado.push({ chave, modo: estado.modo, custo: emReais(emCentavos(custo)) });
    }
    return resultado;
}

function selecionarPorcaoConvidado(porcao) {
    document.querySelectorAll('#convidado-porcoes button').forEach(botao => {
        botao.setAttribute('aria-pressed', String(Number(botao.dataset.porcao) === porcao));
    });
    document.getElementById('convidado-porcao-ajuda').textContent = [
        'Come menos que a média', 'Come na média', 'Come mais que a média'
    ][porcao];
}

function abrirEditarConvidado(id) {
    const c = convidadosLista.find(x => x.id === id);
    if (!c) return;
    convidadoEditandoId = id;
    document.getElementById('convidado-mais-opcoes').open = false;
    selecionarPorcaoConvidado(c.porcao ?? 1);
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
    carregarDetalhesLeva(c);
    atualizarContagemLeva();
    document.getElementById('convidado-editar-modal').classList.add('active');
    document.querySelector('#convidado-editar-modal .modal-body').scrollTop = 0;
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

    const levaDetalhes = lerDetalhesLeva();
    if (!levaDetalhes) return;

    // O tipo não muda aqui (ele define em qual grupo do cálculo a pessoa conta); a presença fica no botão do cartão e o pagamento, na Divisão.
    const dados = {
        nome,
        tipo: c.tipo,
        porcao: Number(document.querySelector('#convidado-porcoes [aria-pressed="true"]').dataset.porcao),
        naoBebeAlcool: c.tipo === 2 || document.getElementById('convidado-editar-nao-bebe').checked,
        naoComeCarne: document.getElementById('convidado-editar-nao-come-carne').checked,
        confirmouPresenca: c.confirmouPresenca,
        jaPagou: c.jaPagou,
        naoPaga: document.getElementById('convidado-editar-nao-paga').checked,
        motivoNaoPaga: document.getElementById('convidado-editar-nao-paga').checked ? document.getElementById('convidado-editar-motivo').value.trim() : null,
        valorPago: c.valorPago ?? null,
        ajuda: c.ajuda || 0,
        leva: Array.from(document.querySelectorAll('#convidado-editar-leva .convidado-leva-check:checked')).map(i => i.value),
        levaDetalhes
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
    const texto = textoLimparConvidados(convidadosLista.length);
    document.getElementById('limpar-convidados-destaque').textContent = texto.destaque;
    document.getElementById('limpar-convidados-resto').textContent = texto.resto;
    document.getElementById('btn-confirmar-limpar-convidados').textContent = texto.botao;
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

const AVISO_EDICAO_OFFLINE = 'Sem conexão: dá para marcar o que comprou. Para editar, volte a ficar online.';

function checklistSemConexao() {
    return !!currentToken && !modoVisitante && (falhaDeConexaoChecklist || navigator.onLine === false);
}

function definirConexaoChecklist(falhou) {
    falhaDeConexaoChecklist = falhou;
    atualizarAvisosChecklist();
    if (!falhou || !checklistSemConexao() || !document.getElementById('main-view')?.classList.contains('active')) return;
    const modal = Dialogos.atual();
    if (modal) FECHAR_MODAL_POR_ID[modal.id]?.();
    const tela = telaAtiva();
    if (tela === 'checklist-section') renderizarChecklist();
    else if (!['history-section', 'profile-section'].includes(tela)) {
        navigate('history-section');
        showToast(AVISO_EDICAO_OFFLINE);
    }
}

function atualizarAvisosChecklist() {
    const semConexao = checklistSemConexao();
    document.body.classList.toggle('checklist-sem-conexao', semConexao);
    document.querySelectorAll('button[data-section="calculator-section"], button[data-section="home-section"]').forEach(b => { b.disabled = semConexao; });
    const iconesCarregados = [...(document.fonts || [])].some(f => f.family.includes('Material Symbols Outlined') && f.status === 'loaded');
    document.body.classList.toggle('checklist-sem-icones', semConexao && !iconesCarregados);
    const aviso = document.getElementById('checklist-aviso-offline');
    if (aviso) aviso.hidden = !semConexao;
    const pendentes = document.getElementById('checklist-marcas-pendentes');
    if (!pendentes) return;
    const { fila } = OfflineChecklist.ler(OfflineChecklist.usuario(currentToken));
    const total = fila.length;
    pendentes.hidden = total === 0;
    pendentes.textContent = total === 1 ? '1 marca aguardando conexão' : total + ' marcas aguardando conexão';
}

function guardarChecklistAberto(id) {
    try {
        if (id) sessionStorage.setItem('churras_checklist_aberto', id);
        else sessionStorage.removeItem('churras_checklist_aberto');
    } catch {}
}

function lerChecklistAberto() {
    try { return sessionStorage.getItem('churras_checklist_aberto'); } catch { return null; }
}

async function carregarCopiaChecklist(id) {
    if (modoVisitante || !currentToken) return;
    const token = currentToken;
    const dono = OfflineChecklist.usuario(token);
    if (!dono) return;
    return OfflineChecklist.enviar(async () => {
        if (token !== currentToken) return;
        try {
            const res = await fetch(API_URL + '/churrasco/' + encodeURIComponent(id), {
                headers: { Authorization: 'Bearer ' + token }
            });
            if (token !== currentToken) return;
            if (res.status === 401) { logout('Sua sessão expirou. Faça login novamente.', true); return; }
            if (!res.ok) return;
            const lista = await res.json();
            if (token !== currentToken) return;
            definirConexaoChecklist(false);
            await OfflineChecklist.guardarLista(dono, lista);
            if (token === currentToken && !salvamentosChecklistPendentes && churrascoChecklistAtual?.id === id && telaAtiva() === 'checklist-section') {
                atualizarChurrascoNaMemoria(OfflineChecklist.aplicarMarcas(lista, OfflineChecklist.ler(dono).fila));
            }
        } catch (erro) {
            if (erro instanceof TypeError && token === currentToken) {
                definirConexaoChecklist(true);
                reagendarSincronizacaoChecklist();
            }
        }
    });
}

function reagendarSincronizacaoChecklist() {
    clearTimeout(timerSincronizarChecklist);
    if (navigator.onLine !== false && currentToken && !modoVisitante) {
        timerSincronizarChecklist = setTimeout(sincronizarChecklist, 8000);
    }
}

async function salvarMarcaChecklist(churras, itens, comprado, rota, corpo) {
    const token = currentToken;
    const dono = OfflineChecklist.usuario(token);
    async function guardar() {
        if (!dono || token !== currentToken) throw new Error(AVISO_EDICAO_OFFLINE);
        const ids = itens.map(i => i.id);
        const gravou = await OfflineChecklist.alterar(dono, dados => OfflineChecklist.coalescer(dados, churras.id, ids, comprado, Date.now()));
        if (!gravou) throw new Error('Não consegui guardar a marca neste aparelho. Tente de novo com conexão.');
        atualizarAvisosChecklist();
        reagendarSincronizacaoChecklist();
    }

    if (checklistSemConexao()) return guardar();
    return OfflineChecklist.enviar(async () => {
        if (token !== currentToken || token !== localStorage.getItem('churras_token')) return;
        if (checklistSemConexao() || OfflineChecklist.ler(dono).fila.length) {
            await guardar();
            return;
        }
        let res;
        try {
            res = await fetch(rota, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify(corpo)
            });
        } catch (erro) {
            if (!(erro instanceof TypeError)) throw erro;
            definirConexaoChecklist(true);
            await guardar();
            return;
        }
        if (token !== currentToken) return;
        if (res.status === 401) { logout('Sua sessão expirou. Faça login novamente.', true); return; }
        if (!res.ok) {
            const dados = await res.json().catch(() => null);
            throw new Error(dados?.mensagem || 'Não consegui salvar. Tente marcar de novo.');
        }
        const marcas = itens.map(i => ({ churrascoId: churras.id, id: i.id, comprado }));
        await OfflineChecklist.alterar(dono, dados => ({
            ...dados, listas: dados.listas.map(lista => lista.id === churras.id ? OfflineChecklist.aplicarMarcas(lista, marcas) : lista)
        }));
    });
}

async function sincronizarChecklist() {
    const token = currentToken;
    const dono = OfflineChecklist.usuario(token);
    if (!dono || modoVisitante || navigator.onLine === false) return;
    let ignorados = false;
    let enviou = false;
    const eventosRemovidos = new Set();
    const ativo = () => token === currentToken && token === localStorage.getItem('churras_token');
    try {
        await OfflineChecklist.enviar(async () => {
            await OfflineChecklist.alterar(dono, dados => dados);
            while (ativo()) {
                const lote = OfflineChecklist.lote(OfflineChecklist.ler(dono).fila);
                if (!lote.length) break;
                const { churrascoId, comprado } = lote[0];
                const res = await fetch(API_URL + '/churrasco/' + encodeURIComponent(churrascoId) + '/itens/comprado', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                    body: JSON.stringify({ comprado, ids: lote.map(m => m.id) })
                });
                if (!ativo()) return;
                if (res.status === 401) { logout('Sua sessão expirou. Faça login novamente.', true); return; }
                const perdeuAcesso = res.status === 404 || res.status === 403;
                if (!res.ok && !perdeuAcesso) { reagendarSincronizacaoChecklist(); return; }
                const resposta = res.ok ? await res.json() : null;
                if (res.ok && resposta?.atualizados + resposta?.ignorados !== lote.length) { reagendarSincronizacaoChecklist(); return; }
                if (perdeuAcesso) eventosRemovidos.add(churrascoId);
                ignorados ||= perdeuAcesso || resposta?.ignorados > 0;
                enviou = true;
                definirConexaoChecklist(false);
                if (!await OfflineChecklist.alterar(dono, dados => OfflineChecklist.confirmar(dados, lote, perdeuAcesso))) return;
            }
        }, true);
        if (!ativo()) return;
        for (const id of eventosRemovidos) if (Colaboracao.compartilhado(churrascoPorId(id))) await retirarCompartilhado(id, false);
        atualizarAvisosChecklist();
        if (ignorados) showToast('Alguns itens não existem mais. As marcas desses itens foram descartadas.');
        if (enviou || falhaDeConexaoChecklist) {
            const id = churrascoChecklistAtual?.id;
            if (id && telaAtiva() === 'checklist-section' && !eventosRemovidos.has(id)) await carregarCopiaChecklist(id);
            else {
                if (eventosRemovidos.has(id) && telaAtiva() === 'checklist-section') navigate('history-section');
                await carregarHistorico();
            }
        }
    } catch (erro) {
        if (ativo()) {
            if (erro instanceof TypeError) definirConexaoChecklist(true);
            reagendarSincronizacaoChecklist();
        }
    }
}

document.fonts?.addEventListener('loadingdone', atualizarAvisosChecklist);
window.addEventListener('offline', () => definirConexaoChecklist(true));
window.addEventListener('online', sincronizarChecklist);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sincronizarChecklist();
});
window.addEventListener('storage', evento => {
    if (evento.key === 'churras_token' && evento.newValue !== currentToken) location.reload();
    if (evento.key !== OfflineChecklist.CHAVE || !currentToken || modoVisitante) return;
    const dados = OfflineChecklist.ler(OfflineChecklist.usuario(currentToken));
    const lista = churrascoChecklistAtual && OfflineChecklist.copiar(dados, churrascoChecklistAtual.id);
    if (lista && !salvamentosChecklistPendentes && telaAtiva() === 'checklist-section') {
        atualizarChurrascoNaMemoria(lista);
    }
    atualizarAvisosChecklist();
});

function abrirChecklist(churras, voltarPara = telaAtiva()) {
    if (modoVisitante || !currentToken) return;
    const dono = OfflineChecklist.usuario(currentToken);
    if (checklistSemConexao()) {
        churras = OfflineChecklist.copiar(OfflineChecklist.ler(dono), churras.id);
        if (!churras) { showToast('Esta lista ainda não foi salva neste aparelho. Abra-a com conexão.', 'error'); return; }
    }
    if (!Array.isArray(churras.listaDeCompras)) { showToast('A lista de compras não está disponível.', 'error'); return; }
    telaVoltarChecklist = checklistSemConexao() ? 'history-section' : voltarPara;
    churrascoChecklistAtual = OfflineChecklist.aplicarMarcas(churras, OfflineChecklist.ler(dono).fila);
    document.getElementById('checklist-titulo').innerText = churras.nomeEvento;
    renderizarChecklist();
    navigate('checklist-section');
    guardarChecklistAberto(churras.id);
    if (!checklistSemConexao()) carregarCopiaChecklist(churras.id);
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
    return String(Math.round(quantidade * 100) / 100).replace('.', ',');
}

function textoQuantidadeItem(item, quantidade) {
    return `${numeroQuantidadeItem(item, quantidade)} ${formatarUnidade(quantidade, item.unidadeMedida)}`;
}

function renderizarChecklist() {
    const churras = churrascoChecklistAtual;
    const container = document.getElementById('checklist-grupos');
    if (!churras || !container) return;
    const ajudante = Colaboracao.papel(churras) === 'ajudante';
    document.getElementById('checklist-section').classList.toggle('checklist-ajudante', ajudante);
    const total = (churras.convidados?.homens || 0) + (churras.convidados?.mulheres || 0) + (churras.convidados?.criancas || 0);
    const resumo = ajudante ? [formatarDataEvento(churras.dataEvento)?.toLocaleDateString('pt-BR'), churras.horarioEvento, churras.localEvento, total + ' pessoas'].filter(Boolean).join(' · ') : '';
    document.getElementById('checklist-colaboracao').innerHTML = contextoColaboracao(churras) + (resumo ? '<p>' + escapeHtml(resumo) + '</p>' : '');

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
                    <input type="checkbox" class="checklist-grupo-checkbox" aria-label="Marcar todos os itens de ${escapeHtml(categoria.label)} como comprados" id="checklist-grupo-check-${categoria.classe}" ${todosComprados ? 'checked' : ''} onchange="alternarGrupoInteiro('${categoria.classe}', this.checked)">
                    ${categoria.label}
                </span>
                <span class="checklist-grupo-progresso" id="checklist-grupo-progresso-${categoria.classe}">${compradosGrupo} de ${itensGrupo.length}</span>
            </h4>
        `;
        itensGrupo.forEach(item => {
            const pendente = pendenteDoItem(item);
            html += `
                <div class="item-row${item.comprado ? ' item-comprado' : ''}${ehItemParcial(item) ? ' item-row-parcial' : ''}" data-item-id="${item.id}">
                    <input type="checkbox" class="item-row-checkbox" aria-label="Marcar ${escapeHtml(item.nome)} como comprado" id="item-comprado-${item.id}"
                        ${item.comprado ? 'checked' : ''} onchange="alternarItemComprado('${item.id}', this.checked)">
                    <span class="item-row-nome">${escapeHtml(item.nome)} <b>(${textoQuantidadeItem(item, pendente.quantidade)})</b></span>
                    <span id="checklist-item-preco-${item.id}">R$\u00A0${formatarMoeda(pendente.valor)}</span>
                    <span class="item-row-acoes">
                        ${ajudante ? '' : htmlBotoesAjusteItem(item, true)}
                        <button type="button" class="icon-btn checklist-remover-btn" title="Remover item" aria-label="Remover ${escapeHtml(item.nome)}"
                            onclick="abrirRemoverItem('${item.id}', '${escapeAttr(item.nome)}')">
                            <span class="material-symbols-outlined" aria-hidden="true">delete</span>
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
let historicoDesatualizado = false;
let salvamentosChecklistPendentes = 0;

function recarregarHistoricoSeNecessario() {
    if (checklistSemConexao() || !historicoDesatualizado || salvamentosChecklistPendentes > 0 || telaAtiva() === 'checklist-section' || !currentToken || modoVisitante) return;
    clearTimeout(timerRecarregarHistorico);
    historicoDesatualizado = false;
    carregarHistorico();
}

function agendarRecarregarHistorico() {
    historicoDesatualizado = true;
    clearTimeout(timerRecarregarHistorico);
    if (telaAtiva() === 'checklist-section') return;
    timerRecarregarHistorico = setTimeout(recarregarHistoricoSeNecessario, 1500);
}

async function alternarItemComprado(itemId, comprado) {
    if (modoVisitante || !currentToken) return;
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

    historicoDesatualizado = true;
    salvamentosChecklistPendentes++;
    try {
        await salvarMarcaChecklist(churrascoChecklistAtual, [item], comprado, `/api/churrasco/item/${itemId}/comprado`, { comprado });
    } catch (e) {
        item.comprado = anterior.comprado;
        item.quantidadeComprada = anterior.quantidadeComprada;
        if (eraParcial) renderizarChecklist();
        else {
            aplicarEstiloItemComprado(itemId, anterior.comprado);
            atualizarChecklistResumo();
        }
        showToast(e.message || 'Não consegui salvar. Tente marcar de novo.', 'error');
    } finally {
        salvamentosChecklistPendentes--;
        recarregarHistoricoSeNecessario();
    }
}

async function alternarTodosItens() {
    const itens = churrascoChecklistAtual?.listaDeCompras || [];
    await alternarItensComprados(itens, !itens.every(i => i.comprado));
}

async function alternarItensComprados(itens, comprado) {
    const churras = churrascoChecklistAtual;
    if (!churras || !itens.length || modoVisitante || !currentToken) return;
    const anteriores = itens.map(i => ({ comprado: i.comprado, quantidadeComprada: i.quantidadeComprada }));
    itens.forEach(i => definirCompradoLocal(i, comprado));
    renderizarChecklist();
    historicoDesatualizado = true;
    salvamentosChecklistPendentes++;
    try {
        await salvarMarcaChecklist(churras, itens, comprado, `/api/churrasco/${churras.id}/itens/comprado`, { comprado, ids: itens.map(i => i.id) });
    } catch (e) {
        itens.forEach((item, indice) => Object.assign(item, anteriores[indice]));
        if (churrascoChecklistAtual?.id === churras.id) renderizarChecklist();
        showToast(e.message || 'Não consegui salvar os itens. Tente marcar de novo.', 'error');
    } finally {
        salvamentosChecklistPendentes--;
        recarregarHistoricoSeNecessario();
    }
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
        const qtd = numeroQuantidadeItem(item, quantidade);
        return `- ${item.nome} (${qtd} ${uni}) : R$ ${formatarMoeda(valor)}`;
    };
    const formatarLinhaFalta = item => {
        const pendente = pendenteDoItem(item);
        const jaComprado = ehItemParcial(item) ? ` (já comprou ${textoQuantidadeItem(item, item.quantidadeComprada)})` : '';
        return formatarLinhaItem(item, pendente.quantidade, pendente.valor) + jaComprado;
    };

    const totalEstimado = itens.reduce((soma, i) => soma + i.valorAproximado, 0);
    const totalComprado = itens.reduce((soma, i) => soma + valorCompradoDoItem(i), 0);
    const totalFalta = totalEstimado - totalComprado;

    let texto = `🛒 ${churras.nomeEvento} — Lista de compras 🛒\n\n`;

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
    desativarEdicaoDaExportacao();
    document.getElementById('export-textarea').value = texto;
    document.getElementById('export-modal').classList.add('active');
    ocultarLinkNaExportacao();
}

async function alternarGrupoInteiro(categoriaClasse, marcar) {
    const itens = (churrascoChecklistAtual?.listaDeCompras || []).filter(item => {
        const categoria = CHECKLIST_CATEGORIAS[item.categoria] ?? CHECKLIST_CATEGORIAS.find(c => c.classe === 'outros');
        return categoria.classe === categoriaClasse;
    });
    await alternarItensComprados(itens, marcar);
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

    renderizarResumoCarnes('checklist-resumo-carnes', churras, checklistSemConexao() || !Colaboracao.podeEditar(churras));
    atualizarAvisosChecklist();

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

let churrascoDivisaoAtual = null;
let telaVoltarDivisao = 'history-section';
let convidadosListaPronta = false;
let erroDosConvidados = null;

const reais = valor => `R$ ${formatarMoeda(valor)}`;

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
    if (!convidadosListaPronta || churrascoConvidadosAtual?.id !== churras.id) return;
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
    if (!Colaboracao.podeEditar(churras)) return;
    telaVoltarDivisao = voltarPara;
    churrascoDivisaoAtual = churras;
    churrascoConvidadosAtual = churras;
    divisaoAjustarAberto = false;
    const emCache = convidadosEmCache(churras.id);
    convidadosLista = emCache || [];
    convidadosListaPronta = !!emCache;
    erroDosConvidados = null;
    document.getElementById('divisao-titulo').innerText = churras.nomeEvento;
    renderizarDivisao();
    navigate('divisao-section');
    carregarConvidados();
    if (Colaboracao.podeGerenciar(churras) && (!pixPadrao || pixPadrao.falhou)) {
        carregarPixPadrao()
            .catch(() => { pixPadrao = { chave: null, tipo: null, falhou: true }; })
            .then(() => { if (churrascoDivisaoAtual === churras && telaAtiva() === 'divisao-section') renderizarDivisao(); });
    }
    if (Colaboracao.podeGerenciar(churras)) atualizarConviteDaTela(churras.id);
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
    return `<div class="divisao-perfis" data-qtd="${perfis.length}">${perfis.map(p => `
        <div class="divisao-perfil-card">
            <div class="divisao-perfil-info">
                <div class="divisao-perfil-tags">${htmlTagsPerfil(p, d)}</div>
                <strong class="divisao-perfil-valor">${reais(p.valor)}</strong>
                <span class="divisao-perfil-sub">${d.porcoesAtivas ? 'para porção média' : 'por pessoa'}</span>
            </div>
            ${efetiva && !d.porcoesAtivas ? `<button type="button" class="convidado-marca divisao-perfil-qr" onclick="abrirQrPerfil('${p.bebe ? 1 : 0}${p.come ? 1 : 0}')" aria-label="QR Code do Pix: ${escapeHtml(p.rotulo)}">
                <span class="material-symbols-outlined" aria-hidden="true">qr_code_2</span><span class="divisao-perfil-qr-texto">QR Code</span>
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
    if (c.ajuda > 0) partes.push(`paga a mais ${reais(c.ajuda)}`);
    return partes.join(' · ');
}

function textoLevaDivisao(c, churras) {
    return fraseLevaDivisao(c, churras.listaDeCompras || [], reais);
}

function htmlLinhaConvidadoDivisao(c, d, churras) {
    const { motivo, devido, aReceber, credito } = valorDoConvidado(d, c, churras);
    const aPagar = devido > 0.004;
    const recebe = emCentavos(aReceber) > 0;
    const participa = aPagar || credito > 0.004;
    const situacao = c.jaPagou && participa ? situacaoDoPagamento(c, devido) : null;
    const cobravel = aPagar && emCentavos(devido) - emCentavos(valorRecebidoDe(c, devido)) > 0 && chaveEfetivaDoChurrasco(churras);
    const levou = textoLevaDivisao(c, churras);
    return `
        <div class="divisao-pessoa${situacao ? ' pago' : ''}">
            <div class="divisao-pessoa-topo">
                <div class="divisao-pessoa-info">
                    <span class="divisao-pessoa-nome">${escapeHtml(c.nome)}</span>
                    <span class="divisao-pessoa-sub">${escapeHtml(subtituloConvidadoDivisao(c, motivo))}</span>
                    ${levou ? `<span class="divisao-pessoa-sub">${escapeHtml(levou)}</span>` : ''}
                </div>
                ${participa ? `<strong class="divisao-pessoa-valor">${reais(devido)}</strong>` : ''}
            </div>
            ${recebe ? `
            <div class="divisao-pessoa-status extra">
                <span>A receber ${reais(aReceber)} pelo que levou</span>
            </div>` : ''}
            ${situacao ? `
            <div class="divisao-pessoa-status ${situacao.classe}">
                <span>${situacao.texto}</span>
                ${situacao.acertar ? `<button type="button" class="divisao-acertar" onclick="acertarConvidado('${c.id}')">Acertar</button>` : ''}
            </div>` : ''}
            <div class="divisao-pessoa-acoes">
                ${aPagar || (c.jaPagou && participa) ? htmlMarcaConvidado(c, 'jaPagou', 'attach_money', 'Pagou') : ''}
                ${cobravel ? htmlBotaoCobrar(c) : ''}
                <button type="button" class="convidado-marca" onclick="abrirValoresConvidado('${c.id}')" aria-label="Ajustar pagamento de ${escapeHtml(c.nome)}">
                    <span class="material-symbols-outlined" aria-hidden="true">edit</span> Ajustar
                </button>
            </div>
        </div>
    `;
}

// Diz quem paga a mais e quanto, e que isso já saiu do total antes da divisão.
function htmlNotaAjuda() {
    const ajudantes = convidadosLista.filter(g => g.ajuda > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (ajudantes.length === 0) return '';
    const total = ajudantes.reduce((soma, g) => soma + g.ajuda, 0);
    const texto = ajudantes.length === 1
        ? `${ajudantes[0].nome} paga a mais ${reais(ajudantes[0].ajuda)}, descontado do total antes de dividir.`
        : `Pagam a mais: ${ajudantes.map(g => `${g.nome} (${reais(g.ajuda)})`).join(', ')}. Total de ${reais(total)} descontado antes de dividir.`;
    return `<p class="divisao-nota">${escapeHtml(texto)}</p>`;
}

// Diz o que os itens levados pelos convidados mudaram no total e na parte dos outros.
function htmlNotaLeva(d) {
    const notas = [];
    if (d.itensRemovidos.length > 0) {
        const dono = chave => convidadosLista.filter(g => (g.levaDetalhes || []).some(x => x.chave === chave && x.modo === MODO_LEVA.POR_CONTA_DELE)).map(g => g.nome);
        notas.push(`De presente de quem leva, fora da conta: ${d.itensRemovidos.map(i => `${i.nome} (${reais(i.valorAproximado)}, ${dono(chaveDoItemLista(i)).join(' e ')})`).join('; ')}.`);
    }
    if (d.ajudaAbsorvida > 0.004) notas.push(`O que passou da parte de quem levou sem troco (${reais(d.ajudaAbsorvida)}) abateu a parte dos outros.`);
    return notas.map(n => `<p class="divisao-nota">${escapeHtml(n)}</p>`).join('');
}

function htmlQuemJaPagou(churras, d, faltam) {
    if (erroDosConvidados && convidadosLista.length === 0) return `<div class="empty-state">${escapeHtml(erroDosConvidados)}</div>`;
    if (!convidadosListaPronta) return '<div class="empty-state">Carregando convidados...</div>';
    const avisos = Colaboracao.podeGerenciar(churras) ? htmlPagamentosConvite(churras.id) : '';
    if (convidadosLista.length === 0) {
        return `${avisos}<p class="divisao-nota">Adicione os convidados na aba Convidados para ver quanto cada um paga e marcar quem já pagou.</p>
            <button type="button" class="btn secondary-btn" onclick="irParaAba('convidados')">Ir para Convidados</button>`;
    }
    const ordenados = [...convidadosLista].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    const devidoDe = g => valorDoConvidado(d, g, churras).devido;
    const quemPaga = ordenados.filter(g => devidoDe(g) > 0.004);
    const recebido = quemPaga.reduce((soma, g) => soma + valorRecebidoDe(g, devidoDe(g)), 0);
    const quitados = quemPaga.filter(g => situacaoDoPagamento(g, devidoDe(g))?.classe === 'ok');
    const aAcertar = quemPaga.filter(g => situacaoDoPagamento(g, devidoDe(g))?.acertar).length;
    const percentual = d.valorACobrar > 0 ? Math.min(100, Math.round((recebido / d.valorACobrar) * 100)) : 0;
    const totalPagam = quemPaga.length + faltam.semNome;
    const acertos = aAcertar === 0 ? '' : ` · ${aAcertar} ${aAcertar === 1 ? 'com valor a acertar' : 'com valores a acertar'}`;
    const progresso = totalPagam === 0 ? '<p class="divisao-nota">Ninguém precisa pagar em dinheiro por enquanto.</p>' : `
        <div class="divisao-recebido">
            <div class="divisao-recebido-linha">
                <span>Você já recebeu</span>
                <span><strong>${reais(recebido)}</strong> <small>de ${reais(d.valorACobrar)}</small></span>
            </div>
            <div class="checklist-progress-bar"><div class="checklist-progress-fill" style="width: ${percentual}%"></div></div>
            <span class="divisao-recebido-contagem">${quitados.length} de ${totalPagam} ${totalPagam === 1 ? 'pessoa pagou' : 'pessoas pagaram'}${acertos}</span>
        </div>`;
    return `
        ${avisos}
        ${progresso}
        ${ordenados.map(g => htmlLinhaConvidadoDivisao(g, d, churras)).join('')}
    `;
}

let divisaoAjustarAberto = false;

function htmlPassoDivisao(numero, titulo, corpo) {
    return `
        <section class="divisao-passo">
            <h3 class="divisao-passo-titulo"><span class="divisao-passo-num">${numero}</span>${titulo}</h3>
            ${corpo}
        </section>`;
}

function htmlFaltamNomes({ semNome, valorSemNome }) {
    if (semNome === 0) return '';
    return `
        <div class="divisao-faltam">
            <span>${escapeHtml(textoFaltamNomes(semNome, valorSemNome, reais))}</span>
            <button type="button" class="btn secondary-btn" onclick="irParaAba('convidados')">Adicionar</button>
        </div>`;
}

function htmlAjustarConta(churras) {
    const extras = (churras.listaDeCompras || []).filter(i => i.avulso).length;
    const resumo = [
        churras.convidados.criancas > 0 ? 'crianças' : '',
        extras === 0 ? 'despesas extras' : `${extras} ${extras === 1 ? 'despesa extra' : 'despesas extras'}`,
        'pagar sozinho'
    ].filter(Boolean).join(', ');
    return `
        <details class="divisao-ajustar" ${divisaoAjustarAberto ? 'open' : ''} ontoggle="divisaoAjustarAberto = this.open">
            <summary>
                <span>Ajustar a conta <small>${resumo}</small></span>
                <span class="material-symbols-outlined" aria-hidden="true">expand_more</span>
            </summary>
            ${htmlModoDivisao(churras)}
            ${htmlCriancasDivisao(churras)}
            ${htmlDespesasExtras(churras)}
        </details>`;
}

function renderizarDivisao() {
    const churras = churrascoDivisaoAtual;
    const conteudo = document.getElementById('divisao-conteudo');
    if (!churras || !conteudo) return;
    if (churrascoConvidadosAtual?.id !== churras.id) {
        conteudo.innerHTML = '<div class="empty-state">Carregando convidados...</div>';
        return;
    }

    if (churras.dividirConta === null || churras.dividirConta === undefined) {
        conteudo.innerHTML = htmlPerguntaDivisao(churras);
        return;
    }

    if (churras.dividirConta === false) {
        conteudo.innerHTML = `
            <div class="material-card section-card divisao-sozinho">
                <h3 class="card-title">Você paga sozinho</h3>
                <div class="divisao-total-sozinho">${reais(churras.listaDeCompras.reduce((soma, i) => soma + i.valorAproximado, 0))}</div>
                <p class="divisao-nota">Total estimado do churrasco. Nenhuma divisão é feita.</p>
                <button type="button" class="btn secondary-btn" onclick="definirDividirConta(true)">Dividir entre os convidados</button>
            </div>
            ${htmlDespesasExtras(churras)}
            ${htmlPagamentosConvite(churras.id)}
        `;
        return;
    }

    const d = calcularDivisao(churras, convidadosListaPronta ? convidadosLista : []);
    congelarPagosAntigos(churras, d);
    const faltam = convidadosListaPronta ? faltaGenteNaLista(d, convidadosLista, churras) : { semNome: 0, valorSemNome: 0 };
    const pix = Colaboracao.podeGerenciar(churras) ? htmlPixDivisao(churras) : '';
    const dicaPix = chaveEfetivaDoChurrasco(churras) ? 'Mostre a chave para os convidados pagarem.'
        : pixPadrao?.chave ? 'Confirme a chave Pix que os convidados vão usar para pagar.'
        : 'Adicione uma chave Pix para os convidados pagarem por ela.';
    conteudo.innerHTML = `
        ${htmlPassoDivisao(1, 'Quanto cada um paga', `
            ${htmlPerfisDivisao(d, perfisDaDivisao(d))}
            <div class="divisao-resumo-linhas">${linhasResumoDivisao(d, reais).map(l => `<p>${escapeHtml(l)}</p>`).join('')}</div>
            ${htmlNotaLeva(d)}
            ${htmlNotaAjuda()}
            ${htmlFaltamNomes(faltam)}
            ${htmlAjustarConta(churras)}`)}
        ${Colaboracao.podeGerenciar(churras) ? htmlPassoDivisao(2, 'Como receber', pix ? `<p class="divisao-nota">${dicaPix}</p>${pix}` : '<p class="divisao-nota">Carregando...</p>') : ''}
        ${htmlPassoDivisao(Colaboracao.podeGerenciar(churras) ? 3 : 2, 'Quem já pagou', htmlQuemJaPagou(churras, d, faltam))}
    `;
}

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
    document.getElementById('valores-titulo').textContent = 'Ajustar pagamento de ' + c.nome;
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
        marcarErroConvidado(campoAjuda, `O que as pessoas pagam a mais não pode passar do total a dividir (${reais(total)}).`);
        campoAjuda.focus();
        return;
    }

    c.ajuda = emReais(emCentavos(ajuda));
    c.jaPagou = pago > 0;
    c.valorPago = pago > 0 ? emReais(emCentavos(pago)) : null;
    fecharValoresConvidado();
    renderizarDivisao();
    salvarConvidado(c);
    showToast(`Pagamento de ${c.nome} atualizado.`);
}

function htmlDespesasExtras(churras) {
    const itens = (churras.listaDeCompras || []).filter(i => i.avulso);
    if (itens.length === 0) {
        return `
        <div class="divisao-bloco">
            <button type="button" class="btn secondary-btn" onclick="abrirDespesaExtra()">
                <span class="material-symbols-outlined" style="font-size: 20px;" aria-hidden="true">add</span> Adicionar despesa extra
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
                        <span class="material-symbols-outlined" aria-hidden="true">delete</span>
                    </button>
                </div>`).join('')}
            <button type="button" class="btn secondary-btn" onclick="abrirDespesaExtra()">
                <span class="material-symbols-outlined" style="font-size: 20px;" aria-hidden="true">add</span> Adicionar despesa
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

    mostrarContextoColaboracao();
    if (!currentToken) {
        definirModoVisitante(false);
        atualizarContextoRascunho();
        atualizarLembretesNativos();
        restaurarRascunhoAuth();
        showView('auth-view');
        if (conviteColaboracaoGuardado()) switchAuthTab('register');
        return;
    }

    definirModoVisitante(false);
    // main-view começa "active" no HTML estático (padrão da própria página, antes de qualquer JS
    // rodar) -- esconde as duas views enquanto valida, senão o padrão estático some por baixo
    // durante o await e mostra main-view vazia por um instante mesmo com token inválido.
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));

    // Valida a sessão de verdade (chamada à API) ANTES de mostrar main-view -- um token presente
    // no localStorage não significa que ainda é válido. Se for inválido, carregarHistorico() já
    // chama logout(), que re-executa checkAuth() e cai no branch acima.
    const checklistAberto = lerChecklistAberto();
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
    if (checklistAberto) {
        navigate('history-section');
        const compartilhado = churrascosCompartilhados.find(c => c.id === checklistAberto);
        if (compartilhado && !checklistSemConexao()) await abrirCompartilhado(checklistAberto);
        else abrirChecklist(churrascoPorId(checklistAberto) || { id: checklistAberto }, 'history-section');
    } else navigate(checklistSemConexao() ? 'history-section' : secaoSalva());
    if (!checklistSemConexao()) definirDicaDoDia();
    sincronizarChecklist();
    atualizarTextoFeedbackPerfil();
    await aceitarColaboracaoGuardada();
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

    limparSegundoFator();
    if (mode === 'register') mostrarTurnstileNoCadastro();
    else document.getElementById('auth-turnstile').style.display = 'none';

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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Enviando...';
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
    if (bloco) bloco.style.visibility = '';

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
            await processarLoginBemSucedido(data, data.email || '');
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
    bloco.style.visibility = '';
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

async function processarLoginBemSucedido(data, email) {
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
        await OfflineChecklist.encerrar(null, false);
        limparRascunho();
        localStorage.setItem('isSuperAdmin', 'true');
        window.location.href = 'c2lmbbva.html';
        return;
    } else {
        localStorage.removeItem('isSuperAdmin');
    }

    await OfflineChecklist.alterar(OfflineChecklist.usuario(data.token), dados => dados);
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

    limparSegundoFator();
    showToast('Login realizado com sucesso! Bem-vindo.', 'success');
    definirModoVisitante(false);
    pilhaTelas = [];
    try { history.replaceState({ secao: '__base', idx: 0 }, '', location.pathname); } catch (e) { }
    await checkAuth();
    if (currentToken) {
        await salvarRascunhoAposLogin();
        vincularFeedbackAnonimoAConta();
    }
}

function limparSegundoFator() {
    const campo = document.getElementById('auth-2fa');
    if (campo) campo.value = '';
    const caixa = document.getElementById('auth-2fa-container');
    if (caixa) caixa.style.display = 'none';
}

let turnstileChave = null;
let turnstileToken = '';
let turnstileWidget = null;
let turnstileCarregado = null;

function carregarTurnstile() {
    if (turnstileCarregado) return turnstileCarregado;
    turnstileCarregado = (async () => {
        try {
            const res = await fetch(`${API_URL}/auth/seguranca`);
            turnstileChave = (await res.json()).turnstileSiteKey || null;
        } catch (e) {
            turnstileChave = null;
        }
        if (!turnstileChave) return;
        await new Promise(resolver => {
            const script = document.createElement('script');
            script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
            script.async = true;
            script.onload = resolver;
            script.onerror = resolver;
            document.head.appendChild(script);
        });
    })();
    return turnstileCarregado;
}

async function mostrarTurnstileNoCadastro() {
    await carregarTurnstile();
    const caixa = document.getElementById('auth-turnstile');
    if (!turnstileChave || currentAuthMode !== 'register') return;
    caixa.style.display = 'block';
    if (!window.turnstile || turnstileWidget !== null) return;
    turnstileWidget = window.turnstile.render(caixa, {
        sitekey: turnstileChave,
        appearance: 'interaction-only',
        callback: token => { turnstileToken = token; },
        'expired-callback': () => { turnstileToken = ''; },
        'error-callback': () => { turnstileToken = ''; }
    });
}

function reiniciarTurnstile() {
    turnstileToken = '';
    if (window.turnstile && turnstileWidget !== null) window.turnstile.reset(turnstileWidget);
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
    
    if (currentAuthMode === 'register' && turnstileChave && !turnstileToken) {
        errorMsg.textContent = window.turnstile
            ? 'Aguarde a verificação de segurança terminar e tente de novo.'
            : 'Não foi possível carregar a verificação de segurança. Desative bloqueadores de conteúdo e recarregue a página.';
        return;
    }

    const originalText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = currentAuthMode === 'login' ? 'Entrando...' : 'Registrando...';

    const endpoint = currentAuthMode === 'login' ? `${API_URL}/auth/login` : `${API_URL}/auth/registrar`;
    const codigo2fa = document.getElementById('auth-2fa').value.trim();
    const payload = currentAuthMode === 'login'
        ? { email, password, ...(codigo2fa ? { codigo2fa } : {}) }
        : { nome, email, password, tokenTurnstile: turnstileToken };
    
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
                await processarLoginBemSucedido(data, email);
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
            if (errorData?.requer2fa) {
                document.getElementById('auth-2fa-container').style.display = 'block';
                document.getElementById('auth-2fa').focus();
                return;
            }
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
        reiniciarTurnstile();
        // Usa currentAuthMode, não originalText -- um cadastro bem-sucedido troca a aba pra
        // "login" antes daqui, e o texto original ficaria preso em "Registrar".
        submitBtn.textContent = currentAuthMode === 'login' ? 'Entrar' : 'Registrar';
    }
}

function logout(mensagem = 'Sessão encerrada com sucesso.', expirada = false) {
    linksGeradosColaboracao.clear();
    if (!currentToken) return;
    OfflineChecklist.encerrar(OfflineChecklist.usuario(currentToken), expirada);
    guardarChecklistAberto(null);
    churrascoChecklistAtual = null;
    churrascoExibindoModal = null;
    churrascoConvidadosAtual = null;
    churrascoDivisaoAtual = null;
    churrascoComoFoiAtual = null;
    convidadosLista = [];
    [
        'checklist-titulo', 'checklist-grupos', 'checklist-resumo-carnes', 'detalhes-body',
        'convidados-titulo', 'convidados-lista', 'convidados-convite', 'divisao-titulo',
        'divisao-conteudo', 'comofoi-nome', 'comofoi-grupos', 'historico-list'
    ].forEach(id => { document.getElementById(id).textContent = ''; });
    clearTimeout(timerSincronizarChecklist);
    historicoDesatualizado = false;
    clearTimeout(timerRecarregarHistorico);
    currentToken = null;
    definirConexaoChecklist(false);
    definirModoVisitante(false);
    limparRascunho();
    corpoVisitante = null;
    previaVisitante = null;
    visitanteIniciado = false;
    ajusteHistoricoSugerido = {};
    consultaHistoricoAtual++;
    esquecerSecaoSalva();
    localStorage.removeItem('churras_token');
    localStorage.removeItem('churras_email');
    localStorage.removeItem('churras_name');
    localStorage.removeItem('churras_tem_senha');
    localStorage.removeItem('churras_foto');
    localStorage.removeItem('churras_login_google');
    limparPersonalizacoesQr();

    churrascosCarregados = [];
    churrascosCompartilhados = [];
    detalhesCompartilhados.clear();
    acessosEmVerificacao.clear();
    fecharColaboracao();
    fecharConfirmacaoColaboracao();
    renderizarCompartilhados();
    atualizarLembretesNativos();
    reiniciarFiltroHistorico();
    cacheConvidados.clear();
    pixPadrao = null;
    convites.clear();
    cancelarEdicao();
    meuFeedbackCache = null;
    limparEstadoNotificacoes();

    document.getElementById('auth-form').reset();
    document.getElementById('churrasco-form').reset();
    limparErrosFormulario();
    definirDuracaoEvento(4);
    resetarAccordion();
    reiniciarWizard();
    definirPontoLocal(null);
    reiniciarBuscaDoLocal();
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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Excluindo...';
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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/auth/nome`, {
            method: 'PUT',
            headers: cabecalhosAutenticados(),
            body: JSON.stringify({ nome })
        });

        if (res.status === 401) {
            fecharAlterarNome();
            logout('Sua sessão expirou. Faça login novamente.', true);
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
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/auth/${temSenha ? 'alterar-senha' : 'definir-senha'}`, {
            method: 'POST',
            headers: cabecalhosAutenticados(),
            body: JSON.stringify(temSenha ? { senhaAtual, novaSenha } : { novaSenha })
        });

        if (res.status === 401) {
            fecharAlterarSenha();
            logout('Sua sessão expirou. Faça login novamente.', true);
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

// Quem calcula sem conta também pode avaliar: o aparelho guarda um id aleatório e o servidor
// registra o feedback como "Usuário sem conta" (sem e-mail, sem nome).
const CHAVE_FEEDBACK_ANONIMO_ID = 'churras_feedback_anonimo_id';
const CHAVE_FEEDBACK_ANONIMO_ENVIADO = 'churras_feedback_anonimo_enviado';

function idFeedbackAnonimo() {
    try {
        let id = localStorage.getItem(CHAVE_FEEDBACK_ANONIMO_ID);
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id || '')) {
            id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
            localStorage.setItem(CHAVE_FEEDBACK_ANONIMO_ID, id);
        }
        return id;
    } catch (e) {
        return null;
    }
}

// Tempo para a pessoa ler o resultado antes de pedirem a avaliação; quem sai da prévia nesse intervalo não é interrompido.
const ATRASO_POPUP_AVALIACAO_VISITANTE_MS = 12000;
// Depois de entrar ou criar a conta, a avaliação feita sem conta neste aparelho passa a ser da conta (uma por pessoa).
// O aviso de "enviado" fica, para este aparelho não pedir de novo no modo sem conta.
async function vincularFeedbackAnonimoAConta() {
    let id;
    try {
        if (localStorage.getItem(CHAVE_FEEDBACK_ANONIMO_ENVIADO) !== '1') return;
        id = localStorage.getItem(CHAVE_FEEDBACK_ANONIMO_ID);
    } catch (e) { return; }
    const token = currentToken;
    if (!id || !token) return;
    try {
        const res = await fetch(`${API_URL}/feedback/vincular-anonimo`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ idAnonimo: id })
        });
        if (!res.ok) return;
        try { localStorage.removeItem(CHAVE_FEEDBACK_ANONIMO_ID); } catch (e) { }
        meuFeedbackCache = null;
        if (currentToken === token) atualizarTextoFeedbackPerfil();
    } catch (e) { /* sem rede: tenta de novo no próximo login */ }
}

let timerPopupAvaliacaoVisitante = null;

function visitantePodeSerConvidadoAAvaliar() {
    if (!modoVisitante || currentToken) return false;
    try {
        if (localStorage.getItem(CHAVE_FEEDBACK_ANONIMO_ENVIADO) === '1') return false;
        const cooldownAte = parseInt(localStorage.getItem('churras_feedback_popup_adiado_ate') || '0', 10);
        return Date.now() >= cooldownAte;
    } catch (e) {
        return false;
    }
}

// Um só agendamento por vez (calcular de novo não empilha pop-ups) e a conferência se repete na hora de abrir.
function considerarPopupAvaliacaoVisitante() {
    if (!visitantePodeSerConvidadoAAvaliar()) return;
    clearTimeout(timerPopupAvaliacaoVisitante);
    timerPopupAvaliacaoVisitante = setTimeout(() => {
        const aindaNaPrevia = document.getElementById('previa-section')?.classList.contains('active');
        if (aindaNaPrevia && visitantePodeSerConvidadoAAvaliar() && !document.getElementById('feedback-modal').classList.contains('active')) abrirFeedbackAutomatico();
    }, ATRASO_POPUP_AVALIACAO_VISITANTE_MS);
}

let feedbackObrigadoTimeoutId = null;

function fecharObrigadoFeedback() {
    clearTimeout(feedbackObrigadoTimeoutId);
    document.getElementById('feedback-obrigado-modal').classList.remove('active');
}

function atualizarEstrelasFeedback(quantidade) {
    document.querySelectorAll('#feedback-star-rating [data-estrela]').forEach(estrela => {
        const valor = Number(estrela.dataset.estrela);
        estrela.classList.toggle('filled', valor <= quantidade);
        estrela.setAttribute('aria-pressed', String(valor === feedbackEstrelasSelecionadas));
    });
}

const ESTRELAS_PARA_MOTIVO_OPCIONAL = 3;

function atualizarLabelEstrelasFeedback(quantidade) {
    const label = document.getElementById('feedback-star-label');
    if (!label) return;
    label.textContent = FEEDBACK_LABELS_ESTRELAS[quantidade] || ' ';

    const obrigatorio = quantidade > 0 && quantidade < ESTRELAS_PARA_MOTIVO_OPCIONAL;
    document.getElementById('feedback-mensagem-rotulo').textContent = obrigatorio ? 'Descrição (obrigatória):' : 'Descrição (opcional):';
    document.getElementById('feedback-mensagem').placeholder = obrigatorio ? 'O que não foi bom?' : 'O que achou?';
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
    if (feedbackEstrelasSelecionadas < ESTRELAS_PARA_MOTIVO_OPCIONAL && !mensagem) {
        errorMsg.textContent = 'Conte o motivo: a descrição é obrigatória para menos de 3 estrelas.';
        document.getElementById('feedback-mensagem').focus();
        return;
    }
    const semConta = !currentToken;
    const anterior = feedbackJaExiste && !semConta ? meuFeedbackCache : null;
    if (anterior?.existe && anterior.estrelas === feedbackEstrelasSelecionadas && ((anterior.mensagem || '').trim() || null) === (mensagem || null)) {
        fecharFeedback();
        showToast('Nada foi alterado no seu feedback.');
        return;
    }
    const btn = document.getElementById('btn-enviar-feedback');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span> Salvando...';
    btn.disabled = true;

    try {
        const idAnonimo = semConta ? idFeedbackAnonimo() : null;
        if (semConta && !idAnonimo) {
            errorMsg.textContent = 'Não consegui guardar a avaliação neste aparelho. Permita o armazenamento e tente novamente.';
            return;
        }
        const res = await fetch(`${API_URL}/feedback${semConta ? '/anonimo' : ''}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(semConta ? {} : { 'Authorization': `Bearer ${currentToken}` })
            },
            body: JSON.stringify({ estrelas: feedbackEstrelasSelecionadas, mensagem: mensagem || null, ...(semConta ? { idAnonimo } : {}) })
        });

        if (res.status === 401 && !semConta) {
            logout('Sua sessão expirou. Faça login novamente.', true);
            return;
        }

        const data = await res.json().catch(() => ({}));

        if (res.ok && data.semAlteracao) {
            fecharFeedback();
            showToast('Nada foi alterado no seu feedback.');
        } else if (res.ok) {
            fecharFeedback();
            const textoObrigado = document.getElementById('feedback-obrigado-texto');
            if (textoObrigado) {
                textoObrigado.textContent = feedbackJaExiste
                    ? 'Sua avaliação foi atualizada! Obrigado por nos contar como está sendo sua experiência agora.'
                    : 'Recebemos seu feedback! Ele nos ajuda a melhorar o Churrasdora.';
            }
            if (semConta) {
                try { localStorage.setItem(CHAVE_FEEDBACK_ANONIMO_ENVIADO, '1'); } catch (e) { }
            } else {
                meuFeedbackCache = { existe: true, estrelas: feedbackEstrelasSelecionadas, mensagem: mensagem || null };
                atualizarTextoFeedbackPerfil();
            }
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

    if (n.destino.startsWith('churrasco:')) {
        await abrirChurrascoPorId(n.destino.slice('churrasco:'.length));
    } else if (n.destino.startsWith('convidados:')) {
        const idChurrasco = n.destino.slice('convidados:'.length);
        if (n.titulo === TITULO_NOTIFICACAO_PAGAMENTO) await abrirDivisaoPorId(idChurrasco);
        else await abrirConvidadosPorId(idChurrasco);
    } else if (DESTINOS_NOTIFICACAO[n.destino]) {
        navigate(DESTINOS_NOTIFICACAO[n.destino].secao);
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

function showToast(message, type = 'success', duracaoMs = 4000, icone = null) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icon = icone || (type === 'success' ? 'check_circle' : 'error');
    
    toast.innerHTML = `
        <span class="material-symbols-outlined toast-icon" aria-hidden="true">${icon}</span>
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
    }, duracaoMs);
}

// Ação some da tela na hora, mas só é confirmada no servidor (aoConfirmar) se a pessoa deixar
// os `duracaoMs` passarem sem clicar em "Desfazer" (aoDesfazer). "nome" (variável, trunca com
// reticências) e "sufixo" (fixo, sempre visível por inteiro) ficam em spans separados.
function showUndoToast(nome, sufixo, aoDesfazer, aoConfirmar, duracaoMs = 5000, icone = 'delete') {
    const container = document.getElementById('toast-container');
    if (!container) { aoConfirmar(); return; }

    const toast = document.createElement('div');
    toast.className = 'toast toast-undo';
    toast.style.setProperty('--toast-undo-duracao', `${duracaoMs}ms`);
    toast.innerHTML = `
        <span class="material-symbols-outlined toast-icon" aria-hidden="true">${icone}</span>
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
        <span class="material-symbols-outlined toast-icon" aria-hidden="true">check_circle</span>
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
        const quantidade = item.avulso ? '' : ` (${formatarQuantidade(item.quantidade, item.unidadeMedida)} ${uni})`;
        itensStr += `- ${item.nome}${quantidade}\n`;
    });
    
    const divisao = calcularDivisao(c, await convidadosParaDivisao(c.id));

    let texto = `🔥 ${c.nomeEvento} 🔥\n\n`;
    texto += `📅 Data: ${dataStr}\n`;
    texto += `⏰ Horário: ${horario}\n`;
    texto += `📍 Local: ${local}\n`;
    if (pontoDoChurrasco(c)) texto += `🗺️ Mapa: ${urlDoMapa(pontoDoChurrasco(c))}\n`;
    texto += await linhaDeClimaParaTexto(c);
    texto += '\n';
    texto += `👥 Pessoas: ${convidados.join(', ')}${textoRestricoes(c.convidados)}\n\n`;
    texto += `🍖 CARDÁPIO:\n${itensStr}\n`;
    texto += `💰 Total estimado total: R$ ${formatarMoeda(c.valorTotal)}\n`;
    if (c.dividirConta === false) {
        texto += '🧾 A conta fica por minha conta (sem divisão).\n';
    } else {
        const perfis = perfisDaDivisao(divisao);
        if (perfis.length === 1) {
            texto += `🧾 Valor estimado ${divisao.porcoesAtivas ? 'para porção média' : 'por pessoa'} (${divisao.pagantes} ${divisao.pagantes === 1 ? 'pessoa' : 'pessoas'}): ${reais(perfis[0].valor).replace('\u00A0', ' ')}\n`;
        } else {
            perfis.forEach(p => { texto += `${p.bebe && divisao.alcoolSoParaQuemBebe ? '🍺' : '🧾'} ${p.rotulo} (${divisao.porcoesAtivas ? 'porção média' : 'valor por pessoa'}): ${reais(p.valor).replace('\u00A0', ' ')}\n`; });
        }
        if (divisao.criancasFora > 0) texto += `👶 ${divisao.criancasFora === 1 ? 'A criança não paga' : `As ${divisao.criancasFora} crianças não pagam`} e não entra${divisao.criancasFora === 1 ? '' : 'm'} nessa divisão.\n`;
    }

    document.getElementById('export-modal-titulo').textContent = 'Exportar Evento';
    document.getElementById('export-modal-descricao').textContent = 'Copie o texto abaixo para enviar aos seus convidados:';
    atualizarBotoesAgenda(true);
    document.getElementById('export-textarea').value = await prepararEdicaoDaExportacao(c, texto);
    document.getElementById('export-modal').classList.add('active');
    prepararLinkNaExportacao(c);
}

function fecharExportacao() {
    aoFecharExportacao();
    document.getElementById('export-modal').classList.remove('active');
    const btn = document.getElementById('btn-copiar-exportacao');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">content_copy</span> Copiar';
}

function copiarExportacao() {
    const textEl = document.getElementById('export-textarea');
    textEl.select();
    textEl.setSelectionRange(0, 99999);
    navigator.clipboard.writeText(textEl.value).then(() => {
        const btn = document.getElementById('btn-copiar-exportacao');
        if (btn) btn.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">check</span> Copiado!';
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
        linhas.push(`🍖 Carnes: ${textoKg(totalKg)} (${carnes.map(r => `${r.label} ${textoKg(r.kg)}`).join(', ')})`);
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
        descricao: textoEditadoDaExportacao(c) || descricaoDaAgenda(c)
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
    const detalhes = d.descricao.length > 1800 ? `${d.descricao.slice(0, 1800)}…` : d.descricao;
    const params = new URLSearchParams({ action: 'TEMPLATE', text: d.titulo, dates: `${d.inicio}/${d.fim}`, details: detalhes });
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
let churrascoComoFoiAtual = null;
const respostasComoFoiPendentes = new Map();

function htmlResumoComoFoi(resumo) {
    const dinheiro = valor => `R$ ${formatarMoeda(valor)}`;
    const linha = (nome, r) => {
        const valores = r.quantidades
            ? ['planejado', 'comprado', 'sobrou'].map(k => `${String(Math.round(r.quantidades[k] * 100) / 100).replace('.', ',')} ${escapeHtml(r.unidade)}`)
            : ['planejado', 'comprado', 'sobrou'].map(k => dinheiro(r[k]));
        return `<p><strong>${nome}</strong>: planejado ${valores[0]} · comprado ${valores[1]} · sobrou ${valores[2]}</p>`;
    };
    return `<dl class="comofoi-totais"><div><dt>Planejado</dt><dd>${dinheiro(resumo.planejado)}</dd></div><div><dt>Comprado</dt><dd>${dinheiro(resumo.comprado)}</dd></div><div><dt>Sobrou</dt><dd>${dinheiro(resumo.sobrou)}</dd></div><div><dt>Faltou</dt><dd>${resumo.faltou} ${resumo.faltou === 1 ? 'item' : 'itens'}</dd></div></dl>
        <p>${resumo.respondidos} de ${resumo.total} itens respondidos. A sobra considera apenas as respostas.</p>
        ${resumo.carnes.total ? linha('Carnes', resumo.carnes) : ''}${resumo.bebidas.total ? linha('Bebidas', resumo.bebidas) : ''}`;
}

function abrirComoFoi(churras) {
    if (!Colaboracao.podeEditar(churras)) return;
    churrascoComoFoiAtual = churras;
    comofoiPopoverId = null;
    comofoiExatoId = null;
    document.getElementById('comofoi-nome').textContent = churras.nomeEvento;
    renderizarComoFoi();
    navigate('comofoi-section');
}

const OPCOES_COMO_FOI = [
    ['sobrou', 'Sobrou', 'trending_up'],
    ['medida', 'Na medida', 'check'],
    ['faltou', 'Faltou', 'trending_down']
];
// Quanto do planejado sobrou, em níveis. Tocar em "Sobrou" registra "um pouco" (¼) e o ajuste é opcional.
const NIVEIS_SOBRA_COMO_FOI = [
    ['pouco', 'Pouco', '¼', 0.25],
    ['metade', 'Metade', '½', 0.5],
    ['muito', 'Muito', '¾', 0.75],
    ['tudo', 'Tudo', '', 1]
];
// Item cujo balão "Quanto sobrou?" está aberto (um só por vez) e se ele já mostra o campo do valor exato.
let comofoiPopoverId = null;
let comofoiExatoId = null;

function tipoRespostaComoFoi(item) {
    return item.faltou ? 'faltou' : item.quantidadeSobra == null ? '' : item.quantidadeSobra > 0 ? 'sobrou' : 'medida';
}

function nivelSobraComoFoi(item) {
    const fracao = item.quantidade > 0 ? item.quantidadeSobra / item.quantidade : 0;
    return NIVEIS_SOBRA_COMO_FOI.find(n => Math.abs(fracao - n[3]) < 0.011) || null;
}

function textoSobraComoFoi(item) {
    const nivel = nivelSobraComoFoi(item);
    if (nivel) return nivel[3] === 1 ? 'Sobrou tudo' : `Sobrou ~${nivel[2]}`;
    return `Sobrou ${String(item.quantidadeSobra).replace('.', ',')} ${item.unidadeMedida}`;
}

function atualizarProgressoComoFoi() {
    const r = resumoComoFoi(churrascoComoFoiAtual?.listaDeCompras);
    document.getElementById('comofoi-progresso').textContent = `${r.respondidos} de ${r.total} itens respondidos`;
    document.getElementById('comofoi-barra-preenchida').style.width = (r.total ? Math.round(r.respondidos / r.total * 100) : 0) + '%';
    const faltam = r.total - r.respondidos;
    document.getElementById('comofoi-rodape-aviso').textContent = faltam > 0
        ? `Faltam ${faltam} ${faltam === 1 ? 'item' : 'itens'}. Você pode confirmar assim mesmo.`
        : 'Tudo respondido.';
}

function htmlItemComoFoi(item) {
    const tipo = tipoRespostaComoFoi(item);
    const id = escapeAttr(item.id);
    const nome = escapeHtml(item.nome);
    const unidade = escapeHtml(item.unidadeMedida);
    const estado = tipo
        ? `<small class="comofoi-estado">${tipo === 'sobrou' ? `<span class="comofoi-sobra">${escapeHtml(textoSobraComoFoi(item))}</span><button type="button" class="comofoi-ajustar" onclick="abrirSobraComoFoi('${id}')" aria-label="Ajustar quanto sobrou de ${nome}">ajustar</button>` : ''}<button type="button" class="comofoi-limpar" onclick="responderComoFoi('${id}', 'limpar')" aria-label="Limpar resposta de ${nome}">Limpar</button></small>`
        : '';
    const botoes = OPCOES_COMO_FOI.map(([valor, texto, icone]) =>
        `<button type="button" class="comofoi-op comofoi-op-${valor}" id="comofoi-${id}-${valor}" aria-pressed="${tipo === valor}" aria-label="${texto}" title="${texto}" onclick="responderComoFoi('${id}', '${valor}')"><span class="material-symbols-outlined" aria-hidden="true">${icone}</span><span class="comofoi-op-texto">${texto}</span></button>`).join('');
    let balao = '';
    if (tipo === 'sobrou' && comofoiPopoverId === item.id) {
        const nivelAtual = nivelSobraComoFoi(item);
        const exato = comofoiExatoId === item.id || !nivelAtual;
        const niveis = NIVEIS_SOBRA_COMO_FOI.map(([valor, texto, simbolo]) =>
            `<button type="button" class="comofoi-nivel" ${!exato && nivelAtual?.[0] === valor ? 'data-foco ' : ''}aria-pressed="${nivelAtual?.[0] === valor}" onclick="responderComoFoi('${id}', '${valor}')">${texto}${simbolo ? ' · ' + simbolo : ''}</button>`).join('');
        const valorExato = String(item.quantidadeSobra).replace('.', ',');
        balao = `<div class="comofoi-popover" role="dialog" aria-label="Quanto sobrou de ${nome}" onkeydown="teclaSobraComoFoi(event, '${id}')">
            <div class="comofoi-popover-topo"><span>Quanto sobrou de ${nome}?</span><button type="button" class="comofoi-fechar" onclick="fecharSobraComoFoi('${id}', true, true)" aria-label="Fechar"><span class="material-symbols-outlined" aria-hidden="true">close</span></button></div>
            <div class="comofoi-niveis" role="group" aria-label="Quanto sobrou">${niveis}</div>
            ${exato
                ? `<div class="comofoi-popover-linha"><label for="comofoi-q-${id}">Valor exato (${unidade})</label><input id="comofoi-q-${id}" data-foco type="text" inputmode="decimal" value="${valorExato}" aria-label="Quanto sobrou de ${nome}, em ${unidade}" oninput="digitarSobra('${id}', this)"><button type="button" class="btn primary-btn" onclick="fecharSobraComoFoi('${id}')">OK</button></div>`
                : `<button type="button" class="comofoi-exato-link" onclick="mostrarExatoComoFoi('${id}')">Digitar em ${unidade}</button>`}
        </div>`;
    }
    return `<div class="comofoi-item" data-item="${id}"><div class="comofoi-linha">
        <div class="comofoi-nome"><strong>${nome}</strong><small>${escapeHtml(textoQuantidadeItem(item, item.quantidade))}</small>${estado}</div>
        <div class="comofoi-opcoes" role="group" aria-label="Como foi com ${nome}?">${botoes}</div></div>${balao}</div>`;
}

function renderizarComoFoi() {
    const foco = document.activeElement?.id;
    const itens = (churrascoComoFoiAtual?.listaDeCompras || []).filter(i => !i.avulso);
    document.getElementById('comofoi-grupos').innerHTML = CHECKLIST_CATEGORIAS.map(categoria => {
        const grupo = itens.filter(i => i.categoria === CHECKLIST_CATEGORIAS.indexOf(categoria));
        if (!grupo.length) return '';
        const respondidos = grupo.filter(i => tipoRespostaComoFoi(i)).length;
        return `<div class="material-card section-card comofoi-grupo"><div class="comofoi-grupo-cab"><h3>${escapeHtml(categoria.label)}</h3><span class="comofoi-contador">${respondidos}/${grupo.length}</span></div>${grupo.map(htmlItemComoFoi).join('')}</div>`;
    }).join('');
    atualizarProgressoComoFoi();
    const alvo = comofoiPopoverId ? document.querySelector('.comofoi-popover [data-foco]') || document.querySelector('.comofoi-popover .comofoi-nivel') : (foco ? document.getElementById(foco) : null);
    alvo?.focus({ preventScroll: true });
    // Balão perto da borda da tela (ou sob o botão Confirmar fixo): rola até ele aparecer inteiro.
    const balao = document.querySelector('.comofoi-popover');
    if (balao) {
        const r = balao.getBoundingClientRect();
        if (r.bottom > innerHeight - 150 || r.top < 80) balao.scrollIntoView({ block: 'center' });
    }
}

function responderComoFoi(id, tipo) {
    const item = churrascoComoFoiAtual?.listaDeCompras.find(i => i.id === id);
    if (!item) return;
    if (tipo === 'sobrou' && tipoRespostaComoFoi(item) === 'sobrou') { abrirSobraComoFoi(id); return; }
    const nivel = NIVEIS_SOBRA_COMO_FOI.find(n => n[0] === tipo);
    const sobra = tipo === 'sobrou' ? Math.round(item.quantidade * 0.25 * 100) / 100
        : nivel ? (nivel[3] === 1 ? item.quantidade : Math.round(item.quantidade * nivel[3] * 100) / 100)
        : tipo === 'medida' ? 0 : null;
    guardarRespostaComoFoi(item, sobra, tipo === 'faltou');
    comofoiPopoverId = null;
    comofoiExatoId = null;
    renderizarComoFoi();
}

function abrirSobraComoFoi(id) {
    comofoiPopoverId = id;
    comofoiExatoId = null;
    renderizarComoFoi();
}

function mostrarExatoComoFoi(id) {
    comofoiExatoId = id;
    renderizarComoFoi();
}

// forcar: Esc, ✕ e clique fora fecham mesmo com texto inválido (vale a última sobra válida, que já está salva).
function fecharSobraComoFoi(id, devolverFoco = true, forcar = false) {
    const campo = document.getElementById(`comofoi-q-${id}`);
    if (!forcar && campo?.getAttribute('aria-invalid') === 'true') { campo.reportValidity?.(); return; }
    comofoiPopoverId = null;
    comofoiExatoId = null;
    renderizarComoFoi();
    if (devolverFoco) document.getElementById(`comofoi-${id}-sobrou`)?.focus({ preventScroll: true });
}

function teclaSobraComoFoi(evento, id) {
    if (evento.key === 'Escape') { evento.preventDefault(); fecharSobraComoFoi(id, true, true); }
    else if (evento.key === 'Enter' && evento.target.tagName === 'INPUT') { evento.preventDefault(); fecharSobraComoFoi(id); }
}

document.addEventListener('click', evento => {
    if (!comofoiPopoverId) return;
    if (evento.target.closest?.('.comofoi-popover, .comofoi-op-sobrou, .comofoi-ajustar')) return;
    fecharSobraComoFoi(comofoiPopoverId, false, true);
});

// As respostas já são salvas a cada toque; confirmar espera os últimos salvamentos e volta aos detalhes do churrasco.
async function confirmarComoFoi() {
    const botao = document.getElementById('comofoi-confirmar');
    comofoiPopoverId = null;
    comofoiExatoId = null;
    botao.disabled = true;
    botao.textContent = 'Salvando…';
    const limite = Date.now() + 8000;
    while (respostasComoFoiPendentes.size && Date.now() < limite) await new Promise(r => setTimeout(r, 100));
    botao.disabled = false;
    botao.textContent = 'Confirmar';
    if (respostasComoFoiPendentes.size) { showToast('Ainda estou salvando as respostas. Tente confirmar de novo em instantes.', 'error'); return; }
    showToast('Respostas salvas.', 'success');
    voltarPara('detalhes-section');
}

function digitarSobra(id, campo) {
    const item = churrascoComoFoiAtual?.listaDeCompras.find(i => i.id === id);
    const texto = campo.value.trim().replace(',', '.');
    const sobra = Number(texto);
    const valida = item && /^\d+(\.\d+)?$/.test(texto) && Number.isFinite(sobra) && sobra >= 0 && sobra <= item.quantidade;
    campo.setAttribute('aria-invalid', String(!valida));
    campo.setCustomValidity(valida ? '' : 'Informe uma sobra entre zero e a quantidade planejada.');
    if (valida) guardarRespostaComoFoi(item, sobra, false);
}

function guardarRespostaComoFoi(item, sobra, faltou) {
    let estado = respostasComoFoiPendentes.get(item.id);
    if (!estado) {
        estado = { item, salvo: { quantidadeSobra: item.quantidadeSobra ?? null, faltou: !!item.faltou }, versao: 0, emCurso: false };
        respostasComoFoiPendentes.set(item.id, estado);
    }
    item.quantidadeSobra = sobra;
    item.faltou = faltou;
    estado.versao++;
    detalhesDesatualizados = true;
    atualizarProgressoComoFoi();
    clearTimeout(estado.timer);
    estado.timer = setTimeout(() => salvarRespostaComoFoi(estado), 350);
}

async function salvarRespostaComoFoi(estado) {
    if (estado.emCurso) return;
    estado.emCurso = true;
    const { item, versao } = estado;
    const resposta = { quantidadeSobra: item.quantidadeSobra, faltou: item.faltou };
    try {
        const res = await fetch(`/api/churrasco/item/${item.id}/como-foi`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${currentToken}` },
            body: JSON.stringify({ sobra: resposta.quantidadeSobra, faltou: resposta.faltou })
        });
        if (!res.ok) throw new Error((await res.json()).mensagem || 'Não consegui salvar a resposta.');
        estado.salvo = resposta;
        carregarAjusteHistorico();
        agendarRecarregarHistorico();
    } catch (e) {
        if (estado.versao === versao) {
            Object.assign(item, estado.salvo);
            if (telaAtiva() === 'comofoi-section') renderizarComoFoi();
        }
        showToast(e.message || 'Não consegui salvar a resposta. Tente novamente.', 'error');
    } finally {
        estado.emCurso = false;
        if (estado.versao !== versao) salvarRespostaComoFoi(estado);
        else respostasComoFoiPendentes.delete(item.id);
    }
}

let ajusteHistoricoSugerido = {};
let historicoEscolhaManual = false;
let consultaHistoricoAtual = 0;

function atualizarSugestaoHistorico() {
    const texto = textoAjusteHistorico(ajusteHistoricoSugerido);
    const bloco = document.getElementById('ajuste-historico-bloco');
    if (!bloco) return;
    bloco.hidden = !texto;
    document.getElementById('ajuste-historico-texto').textContent = texto;
    if (!churrascoEditandoId && !historicoEscolhaManual) document.getElementById('usarHistorico').checked = !!texto;
}

async function carregarAjusteHistorico() {
    if (modoVisitante || !currentToken) return;
    const consulta = ++consultaHistoricoAtual;
    const token = currentToken;
    const rota = churrascoEditandoId ? `/${encodeURIComponent(churrascoEditandoId)}/ajuste-historico` : '/ajuste-historico';
    let ajustes = {};
    try {
        const res = await fetch(`/api/churrasco${rota}`, { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) ajustes = await res.json();
    } catch (e) { ajustes = {}; }
    if (consulta !== consultaHistoricoAtual || token !== currentToken) return;
    ajusteHistoricoSugerido = ajustes;
    atualizarSugestaoHistorico();
}

let corpoVisitante = null;
let previaVisitante = null;
let visitanteIniciado = false;
let salvandoRascunhoVisitante = false;

function definirModoVisitante(ativo) {
    modoVisitante = ativo;
    document.body.classList.toggle('modo-visitante', ativo);
    document.getElementById('wizard-inicio-ajuda').textContent = ativo
        ? 'Comece em “Personalizado” e escolha os itens do seu churrasco nos próximos passos.'
        : 'Escolha um cardápio pronto ou comece em "Personalizado". Dá para ajustar tudo nos próximos passos.';
    if (ativo) limparEstadoNotificacoes();
}

function atualizarContextoRascunho() {
    const rascunho = lerRascunho(new Date());
    const contexto = document.getElementById('auth-rascunho-contexto');
    contexto.hidden = !rascunho;
    contexto.textContent = rascunho ? `Entre ou crie sua conta para salvar o churrasco ${rascunho.nomeEvento}.` : '';
}

function mostrarAuthVisitante(registrar = true) {
    definirModoVisitante(false);
    showView('auth-view');
    atualizarContextoRascunho();
    if (registrar) {
        try {
            const idx = (history.state?.idx ?? 0) + 1;
            history.pushState({ secao: 'auth-view', idx, visitante: true }, '', '#entrar');
            pilhaTelas[idx] = 'auth-view';
        } catch (e) { }
    }
    document.getElementById('tab-login')?.focus();
}

function entrarComoVisitante() {
    if (currentToken) return;
    visitanteIniciado = true;
    definirModoVisitante(true);
    if (!corpoVisitante) {
        cancelarEdicao();
        corpoVisitante = lerRascunho(new Date());
        if (corpoVisitante) preencherWizardVisitante(corpoVisitante);
    }
    comboSelecionadoId = '';
    renderizarChipsCombos();
    document.getElementById('usarHistorico').checked = false;
    document.getElementById('btn-submit-churras').innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">check_circle</span> Calcular meu churrasco';
    showView('main-view');
    try { history.replaceState({ secao: 'auth-view', idx: 0, visitante: true }, '', '#entrar'); } catch (e) { }
    pilhaTelas = ['auth-view'];
    navigate('calculator-section');
    mostrarPasso(2, { historico: 'replace' });
}

function preencherWizardVisitante(corpo) {
    document.getElementById('nomeEvento').value = corpo.nomeEvento;
    document.getElementById('dataEvento').value = corpo.dataEvento || '';
    document.getElementById('horarioEvento').value = corpo.horarioEvento || '';
    definirDuracaoEvento(corpo.duracaoHoras);
    for (const [campo, id] of Object.entries({ homens: 'qtdHomens', mulheres: 'qtdMulheres', criancas: 'qtdCriancas' })) document.getElementById(id).value = corpo.convidados[campo] || '';
    const grupos = { bovino: 'cortesBovinos', suino: 'cortesSuinos', frango: 'cortesFrango', cordeiro: 'cortesCordeiro', petisco: 'petiscos', bebida: 'bebidas', outros: 'itensExtras', molho: 'molhos', tempero: 'temperos' };
    for (const [prefixo, campo] of Object.entries(grupos)) {
        document.querySelectorAll(`input[name="chk_${prefixo}"]`).forEach(cb => { cb.checked = corpo.configuracao[campo].includes(Number(cb.value)); });
        atualizarContadorAccordion(prefixo);
        definirAberturaAccordion(prefixo, corpo.configuracao[campo].length > 0);
    }
    document.getElementById('calcCarvao').checked = corpo.configuracao.calcularCarvao;
    document.getElementById('margemExtra').value = corpo.configuracao.margemExtra;
    atualizarMargemExtra(document.getElementById('margemExtra'));
    prepararWizardParaEdicao(corpo.convidados);
}

function abrirPreviaVisitante() {
    if (!previaVisitante || !modoVisitante) return;
    const churras = previaVisitante;
    document.getElementById('previa-titulo').textContent = churras.nomeEvento;
    renderizarResumoCarnes('previa-resumo-carnes', churras, true);
    document.getElementById('previa-lista').innerHTML = CHECKLIST_CATEGORIAS.map((categoria, indice) => {
        const itens = churras.listaDeCompras.filter(i => i.categoria === indice);
        if (!itens.length) return '';
        return `<h4>${escapeHtml(categoria.label)}</h4>${itens.map(i => `<div class="item-row"><span class="item-row-nome">${escapeHtml(i.nome)} (${escapeHtml(textoQuantidadeItem(i, i.quantidade))})</span><strong>R$ ${formatarMoeda(i.valorAproximado)}</strong></div>`).join('')}`;
    }).join('');
    document.getElementById('previa-total').textContent = `R$ ${formatarMoeda(churras.valorTotal)}`;
    const c = corpoVisitante.convidados;
    document.getElementById('previa-por-pessoa').textContent = `R$ ${formatarMoeda(churras.valorTotal / (c.homens + c.mulheres + c.criancas))}`;
    navigate('previa-section');
    considerarPopupAvaliacaoVisitante();
}

function editarPreviaVisitante() {
    navigate('calculator-section');
    mostrarPasso(2, { historico: 'replace' });
}

function salvarPreviaVisitante() {
    if (!guardarRascunho(corpoVisitante, new Date())) {
        showToast('Não consegui guardar o rascunho neste aparelho. Permita o armazenamento e tente novamente.', 'error');
        return;
    }
    mostrarAuthVisitante();
    switchAuthTab('register');
    document.getElementById('auth-name').focus();
}

async function salvarRascunhoAposLogin() {
    if (salvandoRascunhoVisitante) return;
    const corpo = lerRascunho(new Date());
    if (!corpo) return;
    salvandoRascunhoVisitante = true;
    const token = currentToken;
    try {
        const res = await fetch(`${API_URL}/churrasco`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(corpo)
        });
        if (currentToken !== token) return;
        if (!res.ok) {
            if (res.status === 400) {
                limparRascunho();
                const erro = await res.json().catch(() => ({}));
                showToast(erro.mensagem || 'Não foi possível salvar este churrasco. Revise os dados e calcule novamente.', 'error');
                return;
            }
            throw new Error();
        }
        const churras = await res.json();
        limparRascunho();
        corpoVisitante = null;
        previaVisitante = null;
        cancelarEdicao();
        await carregarHistorico();
        abrirDetalhes(churras, true);
        showToast('Churrasco salvo na sua conta.', 'success');
    } catch (e) {
        showToast('Não consegui salvar agora. Seu rascunho continua guardado.', 'error');
    } finally {
        salvandoRascunhoVisitante = false;
        atualizarContextoRascunho();
    }
}
