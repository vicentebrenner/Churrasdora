// Link para os convidados confirmarem presença (card #91): criar/copiar/trocar/desativar o link e aprovar ou recusar as respostas.
// Carregado ANTES de app.js; só usa coisas dele (chamarApiChurrasco, showToast, escapeHtml...) dentro de funções, nunca no carregamento.

const BASE_CONVITE = document.currentScript
    ? new URL('convidado.html', document.currentScript.src).href
    : `${location.origin}/churrasdora/convidado.html`;

const LINHA_CONVITE_EXPORTACAO = '✅ Confirme sua presença: ';

// Por churrasco: { token, pendentes, carregado }. O token só existe no servidor depois que a pessoa cria o link.
const convites = new Map();

function conviteDe(churrascoId) {
    if (!convites.has(churrascoId)) convites.set(churrascoId, { token: null, pendentes: [], pagamentos: [], carregado: false, recusando: new Set(), conferindo: new Set() });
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
    estado.pagamentos = resposta.pagamentos || [];
    estado.carregado = true;
    return estado;
}

function churrascoDoConvite(churrascoId) {
    return [churrascoConvidadosAtual, churrascoDivisaoAtual, churrascoExibindoModal, churrascoChecklistAtual].find(c => c?.id === churrascoId) || null;
}

let resolverPixDoConvite = null;
let pedidoPixDoConvite = null;

// Ao criar o link de um churrasco sem chave Pix, pergunta se a pessoa quer adicionar uma agora. Resolve 'cancelar' se ela fechar o pop-up.
async function oferecerPixAoCriarLink(churrascoId) {
    const churras = churrascoDoConvite(churrascoId);
    if (!churras || chaveEfetivaDoChurrasco(churras)) return 'seguir';
    try { await carregarPixPadrao(); } catch (e) { /* sem a chave padrão: segue só com o campo */ }

    const padrao = pixPadrao?.chave ? pixPadrao : null;
    pedidoPixDoConvite = { churrascoId, padrao };
    document.getElementById('convite-pix-titulo').textContent = padrao ? 'Usar a sua chave Pix?' : 'Adicionar uma chave Pix?';
    document.getElementById('convite-pix-texto').textContent = padrao
        ? `Este churrasco ainda não tem chave Pix. Quer usar a sua chave padrão (${formatarChavePix(padrao.chave, padrao.tipo)}) para os convidados também pagarem por este link?`
        : 'Você não tem nenhuma chave Pix neste churrasco. Quer adicionar uma para os convidados também pagarem por este link?';
    document.getElementById('convite-pix-campo').hidden = !!padrao;
    document.getElementById('convite-pix-chave').value = '';
    document.getElementById('convite-pix-sim').textContent = padrao ? 'Sim, usar essa chave' : 'Adicionar e criar link';
    atualizarDicaPixDoConvite();
    document.getElementById('convite-pix-modal').classList.add('active');
    if (!padrao) document.getElementById('convite-pix-chave').focus({ preventScroll: true });
    return new Promise(resolve => { resolverPixDoConvite = resolve; });
}

function fecharPixDoConvite(resultado) {
    document.getElementById('convite-pix-modal').classList.remove('active');
    limparErroConvidado();
    const resolver = resolverPixDoConvite;
    resolverPixDoConvite = null;
    pedidoPixDoConvite = null;
    if (resolver) resolver(resultado);
}

// false = "Agora não" (cria o link sem Pix); 'cancelar' = fechou o pop-up (não cria nada).
function responderPixDoConvite(resposta) {
    fecharPixDoConvite(resposta === false ? 'seguir' : 'cancelar');
}

function atualizarDicaPixDoConvite() {
    const dica = document.getElementById('convite-pix-dica');
    const r = normalizarChavePix(document.getElementById('convite-pix-chave').value);
    if (r.vazio) dica.textContent = 'CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';
    else if (r.erro) dica.textContent = 'Ainda não é uma chave válida: use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';
    else dica.textContent = `Reconhecida como ${ROTULO_TIPO_PIX[r.tipo]}: ${formatarChavePix(r.chave, r.tipo)}`;
}

let salvandoPixDoConvite = false;

async function confirmarPixDoConvite(evento) {
    evento?.preventDefault();
    const pedido = pedidoPixDoConvite;
    if (!pedido || salvandoPixDoConvite) return;

    let chave = pedido.padrao?.chave;
    if (!chave) {
        const campo = document.getElementById('convite-pix-chave');
        const r = normalizarChavePix(campo.value);
        if (r.erro || r.vazio) {
            marcarErroConvidado(campo, r.erro || 'Informe a chave Pix.');
            campo.focus();
            return;
        }
        chave = r.chave;
    }

    salvandoPixDoConvite = true;
    const botoes = document.querySelectorAll('#convite-pix-modal .modal-footer .btn');
    botoes.forEach(b => { b.disabled = true; });
    try {
        const salvo = await executarNaFila(() => chamarApiChurrasco(`/${pedido.churrascoId}/chave-pix`, 'PUT', { chave }));
        if (!salvo) return;
        atualizarChurrascoNaMemoria({ id: pedido.churrascoId, chavePix: salvo.chave });
        const churras = churrascoDoConvite(pedido.churrascoId);
        if (churras) churras.chavePix = salvo.chave;
        showToast('Chave Pix do churrasco salva.');
        fecharPixDoConvite('seguir');
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        salvandoPixDoConvite = false;
        botoes.forEach(b => { b.disabled = false; });
    }
}

// Cria o link se ainda não existe (o servidor devolve o mesmo se já existir).
async function obterLinkConvite(churrascoId) {
    const estado = conviteDe(churrascoId);
    if (estado.token) return estado.token;
    if (await oferecerPixAoCriarLink(churrascoId) === 'cancelar') {
        const cancelado = new Error('cancelado');
        cancelado.cancelado = true;
        throw cancelado;
    }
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
        if (!e.cancelado) showToast(e.message, 'error');
    }
}

// No app Android usa o compartilhar nativo (plugin Share do Capacitor); no navegador, o Web Share quando existe.
function podeCompartilharLink() {
    return !!(window.Capacitor?.Plugins?.Share || navigator.share);
}

async function compartilharLinkConvite(churrascoId) {
    let token;
    try {
        token = await obterLinkConvite(churrascoId);
    } catch (e) {
        if (!e.cancelado) showToast(e.message, 'error');
        return;
    }
    const nome = churrascoDoConvite(churrascoId)?.nomeEvento;
    const dados = {
        title: 'Convite para o churrasco',
        text: nome ? `Confirme sua presença no churrasco "${nome}":` : 'Confirme sua presença no churrasco:',
        url: urlDoConvite(token)
    };
    try {
        const nativo = window.Capacitor?.Plugins?.Share;
        if (nativo) await nativo.share({ ...dados, dialogTitle: 'Compartilhar convite' });
        else await navigator.share(dados);
    } catch (e) {
        if (e.name !== 'AbortError' && !/cancel/i.test(e?.message || '')) showToast('Não consegui compartilhar. Use "Copiar link".', 'error');
    }
}

function htmlBotaoCopiarConvite(churrascoId) {
    return `<div class="convite-linha">
        <button type="button" class="btn secondary-btn convite-copiar" onclick="copiarLinkConvite('${churrascoId}')">
            <span class="material-symbols-outlined" aria-hidden="true">link</span><span class="convite-copiar-texto">Copiar link para confirmar presença</span>
        </button>
        ${podeCompartilharLink() ? `<button type="button" class="btn secondary-btn convite-compartilhar" onclick="compartilharLinkConvite('${churrascoId}')" aria-label="Compartilhar link para confirmar presença">
            <span class="material-symbols-outlined" aria-hidden="true">share</span><span class="convite-compartilhar-texto">Compartilhar</span>
        </button>` : ''}
    </div>`;
}

function htmlTagsPendente(p) {
    const tags = [];
    if (p.naoBebeAlcool && p.tipo !== 2) tags.push('não bebe');
    if (p.naoComeCarne) tags.push('não come carne');
    return [TIPOS_CONVIDADO[p.tipo] ?? 'Convidado', ...tags].join(' · ');
}

function textoLevaPendente(p) {
    const detalhes = new Map((p.levaDetalhes || []).map(d => [d.chave, d]));
    return (p.leva || []).map(chave => {
        const nome = chave.slice(chave.indexOf('|') + 1);
        const extra = extraDaLeva(detalhes.get(chave));
        return extra ? `${nome} (${extra})` : nome;
    }).join(', ');
}

function quantoPagou(valor) {
    return valor > 0 ? ` ${reais(valor)}` : '';
}

function seloPagamentoPendente(p) {
    if (p.pagamentoStatus === 1) return `Disse que pagou${quantoPagou(p.pagamentoValor)} (a conferir)`;
    if (p.pagamentoStatus === 2) return `Pagou${quantoPagou(p.pagamentoValor)}`;
    return '';
}

function htmlPendenteConvite(churrascoId, p) {
    const selo = seloPagamentoPendente(p);
    return `
        <div class="convite-pendente" data-pendente-id="${p.id}">
            <div class="convite-pendente-info">
                <span class="convite-pendente-nome">${escapeHtml(p.nome)}</span>
                <span class="convite-pendente-sub">${escapeHtml(htmlTagsPendente(p))}</span>
                ${p.leva?.length ? `<span class="convite-pendente-sub">Vai levar: ${escapeHtml(textoLevaPendente(p))}</span>` : ''}
                ${selo ? `<span class="convite-pendente-sub convite-pendente-pagou">${escapeHtml(selo)}</span>` : ''}
            </div>
            <div class="convite-pendente-acoes">
                <button type="button" class="btn text-btn" onclick="recusarPendenteConvite('${churrascoId}', '${p.id}')">Recusar</button>
                <button type="button" class="btn primary-btn" onclick="aprovarPendenteConvite('${churrascoId}', '${p.id}')">Aprovar</button>
            </div>
        </div>`;
}

// Pagamentos que os convidados disseram ter feito: o dono confere no extrato e responde Sim ou Não.
function htmlPagamentosConvite(churrascoId) {
    const estado = conviteDe(churrascoId);
    const pagamentos = estado.pagamentos.filter(p => !estado.conferindo.has(p.id));
    if (pagamentos.length === 0) return '';
    const churras = churrascoDoConvite(churrascoId);
    const pergunta = churras?.pixPublico && chaveEfetivaDoChurrasco(churras) ? 'Caiu o Pix?' : 'Recebeu?';
    return `
        <span class="convidado-bloco-titulo convite-pendentes-titulo">Conferir pagamentos (${pagamentos.length})</span>
        ${pagamentos.map(p => `
        <div class="convite-pendente">
            <div class="convite-pendente-info">
                <span class="convite-pendente-nome">${escapeHtml(p.nome)}</span>
                <span class="convite-pendente-sub">Disse que pagou${quantoPagou(p.valor)}. Confira o extrato.</span>
                <span class="convite-pendente-sub convite-pendente-pagou">${pergunta}</span>
            </div>
            <div class="convite-pendente-acoes">
                <button type="button" class="btn text-btn" onclick="conferirPagamentoConvite('${churrascoId}', '${p.id}', false)">Não</button>
                <button type="button" class="btn primary-btn" onclick="conferirPagamentoConvite('${churrascoId}', '${p.id}', true)">Sim</button>
            </div>
        </div>`).join('')}`;
}

async function conferirPagamentoConvite(churrascoId, respostaId, recebido) {
    const estado = conviteDe(churrascoId);
    if (estado.conferindo.has(respostaId)) return;
    estado.conferindo.add(respostaId);
    atualizarTelasDoConvite(churrascoId);
    try {
        await chamarApiChurrasco(`/${churrascoId}/convite/pendentes/${respostaId}/pagamento`, 'POST', { recebido });
        estado.pagamentos = estado.pagamentos.filter(p => p.id !== respostaId);
        const pendente = estado.pendentes.find(p => p.id === respostaId);
        if (pendente) pendente.pagamentoStatus = recebido ? 2 : 3;
        showToast(recebido ? 'Pagamento confirmado.' : 'Certo. O convidado verá que o pagamento não apareceu.');
        if (recebido && churrascoConvidadosAtual?.id === churrascoId) await carregarConvidados();
    } catch (e) {
        showToast(e.message, 'error');
        atualizarConviteDaTela(churrascoId);
    } finally {
        estado.conferindo.delete(respostaId);
        atualizarTelasDoConvite(churrascoId);
    }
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
        ${htmlPagamentosConvite(churrascoId)}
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
                const resposta = await chamarApiChurrasco(`/${churrascoId}/convite/pendentes/${pendenteId}/recusar`, 'POST');
                estado.pendentes = estado.pendentes.filter(p => p.id !== pendenteId);
                estado.pagamentos = estado.pagamentos.filter(p => p.id !== pendenteId);
                if (resposta?.devolver) showToast(`${pendente.nome} tinha avisado que pagou${quantoPagou(resposta.valor)}. Devolva se o valor caiu.`, 'error');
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
        if (!e.cancelado) showToast(e.message, 'error');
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
