// Link para os convidados confirmarem presença (card #91): criar/copiar/trocar/desativar o link e aprovar ou recusar as respostas.
// Carregado ANTES de app.js; só usa coisas dele (chamarApiChurrasco, showToast, escapeHtml...) dentro de funções, nunca no carregamento.

const BASE_CONVITE = document.currentScript
    ? new URL('convidado.html', document.currentScript.src).href
    : `${location.origin}/churrasdora/convidado.html`;

const LINHA_CONVITE_EXPORTACAO = '✅ Confirme sua presença: ';

// Por churrasco: { token, pendentes, carregado }. O token só existe no servidor depois que a pessoa cria o link.
const convites = new Map();

function conviteDe(churrascoId) {
    if (!convites.has(churrascoId)) convites.set(churrascoId, { token: null, pendentes: [], carregado: false, recusando: new Set() });
    return convites.get(churrascoId);
}

function urlDoConvite(token) {
    return `${BASE_CONVITE}#${token}`;
}

async function carregarConvite(churrascoId) {
    const resposta = await chamarApiChurrasco(`/${churrascoId}/convite`);
    if (!resposta) return conviteDe(churrascoId);
    const estado = conviteDe(churrascoId);
    estado.token = resposta.token || null;
    estado.pendentes = resposta.pendentes || [];
    estado.carregado = true;
    return estado;
}

// Cria o link se ainda não existe (o servidor devolve o mesmo se já existir).
async function obterLinkConvite(churrascoId) {
    const estado = conviteDe(churrascoId);
    if (estado.token) return estado.token;
    const resposta = await chamarApiChurrasco(`/${churrascoId}/convite/link`, 'POST');
    if (!resposta?.token) throw new Error('Não consegui criar o link. Tente de novo.');
    estado.token = resposta.token;
    atualizarTelasDoConvite(churrascoId);
    return estado.token;
}

async function copiarLinkConvite(churrascoId) {
    try {
        const criando = !conviteDe(churrascoId).token;
        const token = await obterLinkConvite(churrascoId);
        copiarTexto(urlDoConvite(token), criando ? 'Link criado e copiado.' : 'Link para confirmar presença copiado.');
    } catch (e) {
        showToast(e.message, 'error');
    }
}

function htmlBotaoCopiarConvite(churrascoId) {
    return `<button type="button" class="btn secondary-btn convite-copiar" onclick="copiarLinkConvite('${churrascoId}')">
        <span class="material-symbols-outlined" aria-hidden="true">link</span><span class="convite-copiar-texto">Copiar link para confirmar presença</span>
    </button>`;
}

function htmlTagsPendente(p) {
    const tags = [];
    if (p.naoBebeAlcool && p.tipo !== 2) tags.push('não bebe');
    if (p.naoComeCarne) tags.push('não come carne');
    return [TIPOS_CONVIDADO[p.tipo] ?? 'Convidado', ...tags].join(' · ');
}

function nomesDaLeva(leva) {
    return (leva || []).map(chave => chave.slice(chave.indexOf('|') + 1));
}

function htmlPendenteConvite(churrascoId, p) {
    return `
        <div class="convite-pendente" data-pendente-id="${p.id}">
            <div class="convite-pendente-info">
                <span class="convite-pendente-nome">${escapeHtml(p.nome)}</span>
                <span class="convite-pendente-sub">${escapeHtml(htmlTagsPendente(p))}</span>
                ${p.leva?.length ? `<span class="convite-pendente-sub">Vai levar: ${escapeHtml(nomesDaLeva(p.leva).join(', '))}</span>` : ''}
            </div>
            <div class="convite-pendente-acoes">
                <button type="button" class="btn text-btn" onclick="recusarPendenteConvite('${churrascoId}', '${p.id}')">Recusar</button>
                <button type="button" class="btn primary-btn" onclick="aprovarPendenteConvite('${churrascoId}', '${p.id}')">Aprovar</button>
            </div>
        </div>`;
}

// Bloco "Lista de presença" da aba Convidados.
function htmlBlocoConvite(churrascoId) {
    const estado = conviteDe(churrascoId);
    const pendentes = estado.pendentes.filter(p => !estado.recusando.has(p.id));
    return `
        <span class="convidado-bloco-titulo">Lista de presença</span>
        <div class="convite-card">
            ${htmlBotaoCopiarConvite(churrascoId)}
            ${estado.token ? `
            <div class="convite-acoes">
                <button type="button" class="btn secondary-btn convite-sec" onclick="abrirConfirmarConvite('novo', '${churrascoId}')">
                    <span class="material-symbols-outlined" aria-hidden="true">refresh</span>Gerar novo link
                </button>
                <button type="button" class="btn secondary-btn convite-sec" onclick="abrirConfirmarConvite('desativar', '${churrascoId}')">
                    <span class="material-symbols-outlined" aria-hidden="true">link_off</span>Desativar link
                </button>
            </div>` : ''}
        </div>
        ${pendentes.length === 0 ? '' : `
        <span class="convidado-bloco-titulo convite-pendentes-titulo">Aguardando aprovação (${pendentes.length})</span>
        ${pendentes.map(p => htmlPendenteConvite(churrascoId, p)).join('')}`}`;
}

// Bloco da aba Divisão: só o botão de copiar.
function htmlConviteDivisao(churrascoId) {
    return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Convidados</span>
            ${htmlBotaoCopiarConvite(churrascoId)}
        </div>`;
}

function atualizarTelasDoConvite(churrascoId) {
    const caixa = document.getElementById('convidados-convite');
    if (caixa && typeof churrascoConvidadosAtual !== 'undefined' && churrascoConvidadosAtual?.id === churrascoId) {
        caixa.innerHTML = htmlBlocoConvite(churrascoId);
    }
}

async function atualizarConviteDaTela(churrascoId) {
    atualizarTelasDoConvite(churrascoId);
    try {
        await carregarConvite(churrascoId);
        atualizarTelasDoConvite(churrascoId);
    } catch (e) { /* sem rede: segue com o que já tem na tela */ }
}

async function aprovarPendenteConvite(churrascoId, pendenteId) {
    const estado = conviteDe(churrascoId);
    const pendente = estado.pendentes.find(p => p.id === pendenteId);
    if (!pendente || churrascoConvidadosAtual?.id !== churrascoId) return;

    const marcas = { naoBebeAlcool: pendente.naoBebeAlcool, naoComeCarne: pendente.naoComeCarne };
    const excessos = excessosDoCalculo(convidadosLista, [...convidadosLista, { tipo: pendente.tipo, ...marcas }]);
    try {
        const novo = await executarNaFila(() => chamarApiChurrasco(`/${churrascoId}/convite/pendentes/${pendenteId}/aprovar`, 'POST'));
        if (!novo) return;
        estado.pendentes = estado.pendentes.filter(p => p.id !== pendenteId);
        atualizarTelasDoConvite(churrascoId);
        if (churrascoConvidadosAtual?.id !== churrascoId) return;
        convidadosLista.push(novo);
        renderizarConvidados();
        showToast(`${novo.nome} entrou na lista.`);
        if (excessos.length) await ajustarCalculoPelaLista(excessos, () => chamarConvidados(churrascoId, `/${novo.id}`, 'DELETE'));
    } catch (e) {
        showToast(e.message, 'error');
        atualizarConviteDaTela(churrascoId);
    }
}

// Recusar tem "Desfazer": a resposta some da lista na hora e só é recusada de verdade quando o aviso termina sem desfazer.
function recusarPendenteConvite(churrascoId, pendenteId) {
    const estado = conviteDe(churrascoId);
    const pendente = estado.pendentes.find(p => p.id === pendenteId);
    if (!pendente || estado.recusando.has(pendenteId)) return;

    estado.recusando.add(pendenteId);
    atualizarTelasDoConvite(churrascoId);

    showUndoToast(
        pendente.nome, 'recusado.',
        () => {
            estado.recusando.delete(pendenteId);
            atualizarTelasDoConvite(churrascoId);
        },
        async () => {
            try {
                await chamarApiChurrasco(`/${churrascoId}/convite/pendentes/${pendenteId}/recusar`, 'POST');
                estado.pendentes = estado.pendentes.filter(p => p.id !== pendenteId);
            } catch (e) {
                showToast(e.message, 'error');
            } finally {
                estado.recusando.delete(pendenteId);
                atualizarTelasDoConvite(churrascoId);
            }
        },
        5000,
        'person_off'
    );
}

let confirmandoConvite = null;

function abrirConfirmarConvite(acao, churrascoId) {
    confirmandoConvite = { acao, churrascoId };
    const novo = acao === 'novo';
    document.getElementById('convite-confirmar-titulo').textContent = novo ? 'Gerar um novo link?' : 'Desativar o link?';
    document.getElementById('convite-confirmar-texto').textContent = novo
        ? 'O link atual para de funcionar e vale o novo. Quem já respondeu continua na lista.'
        : 'Ninguém mais consegue responder por esse link. Você pode criar outro quando quiser.';
    document.getElementById('convite-confirmar-sim').textContent = novo ? 'Sim, gerar novo' : 'Sim, desativar';
    document.getElementById('convite-confirmar-modal').classList.add('active');
}

async function responderConfirmarConvite(sim) {
    const pedido = confirmandoConvite;
    confirmandoConvite = null;
    document.getElementById('convite-confirmar-modal').classList.remove('active');
    if (!sim || !pedido) return;

    const estado = conviteDe(pedido.churrascoId);
    try {
        if (pedido.acao === 'novo') {
            const resposta = await chamarApiChurrasco(`/${pedido.churrascoId}/convite/link/regenerar`, 'POST');
            if (resposta?.token) estado.token = resposta.token;
            copiarTexto(urlDoConvite(estado.token), 'Novo link criado e copiado.');
        } else {
            await chamarApiChurrasco(`/${pedido.churrascoId}/convite/link`, 'DELETE');
            estado.token = null;
            showToast('Link desativado.');
        }
        atualizarTelasDoConvite(pedido.churrascoId);
    } catch (e) {
        showToast(e.message, 'error');
    }
}

// Mensagem "Exportar Evento" (WhatsApp): linha opcional com o link, ligada por uma caixa de seleção.
function textoSemLinkNaExportacao(texto) {
    return texto.replace(/\n*✅ Confirme sua presença: \S+\s*$/, '\n');
}

function aplicarLinkNaExportacao(token) {
    const area = document.getElementById('export-textarea');
    const base = textoSemLinkNaExportacao(area.value).replace(/\s+$/, '\n');
    area.value = token ? `${base}\n${LINHA_CONVITE_EXPORTACAO}${urlDoConvite(token)}\n` : base;
}

let churrascoDaExportacao = null;

async function alternarLinkNaExportacao(marcado) {
    const churras = churrascoDaExportacao;
    const caixa = document.getElementById('export-incluir-link');
    if (!churras) return;
    try {
        aplicarLinkNaExportacao(marcado ? await obterLinkConvite(churras.id) : null);
    } catch (e) {
        caixa.checked = false;
        showToast(e.message, 'error');
    }
}

// Ao abrir a exportação: se o link já existe, a linha vem incluída; senão a caixa começa desmarcada.
async function prepararLinkNaExportacao(churras) {
    const caixa = document.getElementById('export-incluir-link');
    churrascoDaExportacao = churras;
    caixa.checked = false;
    try {
        const estado = await carregarConvite(churras.id);
        if (estado.token && churrascoDaExportacao === churras) {
            caixa.checked = true;
            aplicarLinkNaExportacao(estado.token);
        }
    } catch (e) { /* sem rede: a pessoa ainda pode marcar a caixa depois */ }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (typeof telaAtiva !== 'function' || telaAtiva() !== 'convidados-section') return;
    const churras = typeof churrascoConvidadosAtual !== 'undefined' ? churrascoConvidadosAtual : null;
    if (churras && conviteDe(churras.id).carregado) atualizarConviteDaTela(churras.id);
});
