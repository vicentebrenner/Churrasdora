// Link para os convidados confirmarem presença: criar/copiar/trocar/desativar o link e aprovar ou recusar as respostas.
// Carregado ANTES de app.js; só usa coisas dele (chamarApiChurrasco, showToast, escapeHtml...) dentro de funções, nunca no carregamento.

const BASE_CONVITE = document.currentScript
    ? new URL('convidado.html', document.currentScript.src).href
    : `${location.origin}/churrasdora/convidado.html`;

const LINHA_CONVITE_EXPORTACAO = '✅ Confirme sua presença: ';

// Por churrasco: token do link (só existe depois que a pessoa cria), respostas pendentes, avisos de pagamento e o estado dos botões do cartão.
const convites = new Map();

function conviteDe(churrascoId) {
    if (!convites.has(churrascoId)) convites.set(churrascoId, { token: null, prazo: null, salvandoPrazo: false, opcoes: opcoesDoConvite(null), pendentes: [], pagamentos: [], carregado: false, recusando: new Set(), conferindo: new Set(), menuAberto: false, salvandoOpcoes: false, mostrarFalta: false });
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
    estado.prazo = resposta.prazo || null;
    estado.opcoes = opcoesDoConvite(resposta.opcoes);
    if (!estado.token) estado.menuAberto = false;
    estado.pendentes = resposta.pendentes || [];
    estado.pagamentos = resposta.pagamentos || [];
    estado.carregado = true;
    return estado;
}

function churrascoDoConvite(churrascoId) {
    return [churrascoConvidadosAtual, churrascoDivisaoAtual, churrascoExibindoModal, churrascoChecklistAtual].find(c => c?.id === churrascoId) || null;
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
        medir('convite_compartilhado', { forma: 'copiar' });
        copiarTexto(urlDoConvite(token), criando ? 'Link criado e copiado.' : 'Link para confirmar presença copiado.');
    } catch (e) {
        showToast(e.message, 'error');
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
        showToast(e.message, 'error');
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
        medir('convite_compartilhado', { forma: 'enviar' });
    } catch (e) {
        if (e.name !== 'AbortError' && !/cancel/i.test(e?.message || '')) showToast('Não consegui compartilhar. Use "Copiar link".', 'error');
    }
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

function htmlPendenteConvite(churrascoId, p) {
    return `
        <div class="convite-pendente" data-pendente-id="${p.id}">
            <div class="convite-pendente-info">
                <span class="convite-pendente-nome">${escapeHtml(p.nome)}</span>
                <span class="convite-pendente-sub">${escapeHtml(htmlTagsPendente(p))}</span>
                ${p.leva?.length ? `<span class="convite-pendente-sub">Vai levar: ${escapeHtml(textoLevaPendente(p))}</span>` : ''}
            </div>
            <div class="convite-pendente-acoes">
                <button type="button" class="btn text-btn" onclick="recusarPendenteConvite('${churrascoId}', '${p.id}')">Recusar</button>
                <button type="button" class="btn primary-btn" onclick="aprovarPendenteConvite('${churrascoId}', '${p.id}')">Aprovar presença</button>
            </div>
        </div>`;
}

// Pagamentos que os convidados disseram ter feito: o dono confere no extrato e responde Sim ou Não.
function htmlPagamentosConvite(churrascoId) {
    const estado = conviteDe(churrascoId);
    const pagamentos = estado.pagamentos.filter(p => !estado.conferindo.has(p.id));
    if (pagamentos.length === 0) return '';
    const churras = churrascoDoConvite(churrascoId);
    const pergunta = estado.opcoes.pagamento && churras && chaveEfetivaDoChurrasco(churras) ? 'Caiu o Pix?' : 'Recebeu?';
    return `
        <span class="convidado-bloco-titulo convite-pendentes-titulo">Avisos de pagamento (${pagamentos.length})</span>
        ${pagamentos.map(p => `
        <div class="convite-pendente">
            <div class="convite-pendente-info">
                <span class="convite-pendente-nome">${escapeHtml(p.nome)}</span>
                <span class="convite-pendente-sub">Avisou que pagou${quantoPagou(p.valor)}. Confira o extrato.</span>
            </div>
            <div class="convite-pagamento-acao">
                <span class="convite-pergunta">${pergunta}</span>
                <div class="convite-pendente-acoes">
                    <button type="button" class="btn text-btn" onclick="conferirPagamentoConvite('${churrascoId}', '${p.id}', false)">Não</button>
                    <button type="button" class="btn primary-btn" onclick="conferirPagamentoConvite('${churrascoId}', '${p.id}', true)">Sim</button>
                </div>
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

function alternarMenuConvite(churrascoId) {
    const estado = conviteDe(churrascoId);
    estado.menuAberto = !estado.menuAberto;
    atualizarTelasDoConvite(churrascoId);
    document.querySelector('#convidados-convite [aria-label="Mais opções do link"]')?.focus();
}

function htmlAcoesConvite(churrascoId, estado) {
    return `<div class="convite-linha">
        <button type="button" class="btn secondary-btn convite-copiar" onclick="copiarLinkConvite('${churrascoId}')">
            <span class="material-symbols-outlined" aria-hidden="true">link</span><span class="convite-copiar-texto">Copiar link</span>
        </button>
        ${podeCompartilharLink() ? `<button type="button" class="btn secondary-btn convite-compartilhar" onclick="compartilharLinkConvite('${churrascoId}')" aria-label="Enviar link para confirmar presença">
            <span class="material-symbols-outlined" aria-hidden="true">share</span><span class="convite-compartilhar-texto">Enviar</span>
        </button>` : ''}
        ${estado.token ? `<button type="button" class="btn secondary-btn convite-compartilhar" onclick="alternarMenuConvite('${churrascoId}')" aria-expanded="${estado.menuAberto}" aria-label="Mais opções do link">
            <span class="material-symbols-outlined" aria-hidden="true">more_horiz</span>
        </button>` : ''}
    </div>`;
}

// Cartão "Chamar por link" da aba Convidados.
function htmlBlocoConvite(churrascoId) {
    const estado = conviteDe(churrascoId);
    const pendentes = estado.pendentes.filter(p => !estado.recusando.has(p.id));
    return `
        <div class="convite-card">
            <div class="convite-cabeca">
                <span class="convite-titulo">Chamar por link</span>
                ${pendentes.length === 0 ? '' : `<span class="convite-selo">${pendentes.length} para aprovar</span>`}
            </div>
            <p class="convite-ajuda">${escapeHtml(resumoDoConvite(estado.opcoes))}${estado.prazo ? ' ' + escapeHtml(resumoPrazoDoConvite(estado.prazo)) + '.' : ''}</p>
            ${htmlAcoesConvite(churrascoId, estado)}
            ${estado.token && estado.menuAberto ? `
            <div class="convite-acoes">
                <button type="button" class="btn secondary-btn convite-sec convite-personalizar" onclick="abrirPersonalizarConvite('${churrascoId}')">
                    <span class="material-symbols-outlined" aria-hidden="true">tune</span>Personalizar link
                </button>
                <button type="button" class="btn secondary-btn convite-sec" onclick="abrirConfirmarConvite('novo', '${churrascoId}')">
                    <span class="material-symbols-outlined" aria-hidden="true">refresh</span>Gerar novo link
                </button>
                <button type="button" class="btn secondary-btn convite-sec" onclick="abrirConfirmarConvite('desativar', '${churrascoId}')">
                    <span class="material-symbols-outlined" aria-hidden="true">link_off</span>Desativar link
                </button>
            </div>` : ''}
            ${pendentes.length === 0 ? '' : `
            <span class="convidado-bloco-titulo convite-pendentes-titulo">Presenças para aprovar</span>
            ${pendentes.map(p => htmlPendenteConvite(churrascoId, p)).join('')}`}
        </div>`;
}

function atualizarTelasDoConvite(churrascoId) {
    const caixa = document.getElementById('convidados-convite');
    if (caixa && typeof churrascoConvidadosAtual !== 'undefined' && churrascoConvidadosAtual?.id === churrascoId) {
        caixa.innerHTML = htmlBlocoConvite(churrascoId);
    }
    if (typeof telaAtiva === 'function' && telaAtiva() === 'divisao-section' && typeof churrascoDivisaoAtual !== 'undefined' && churrascoDivisaoAtual?.id === churrascoId) renderizarDivisao();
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
        medir('convidado_confirmado');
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

let personalizandoConvite = null;

function htmlOpcaoDoConvite(churrascoId, opcao, estado) {
    return `
        <label class="convite-opcao">
            <span class="material-symbols-outlined" aria-hidden="true">${opcao.icone}</span>
            <span class="convite-opcao-texto"><strong>${escapeHtml(opcao.titulo)}</strong><small>${escapeHtml(opcao.ajuda)}</small></span>
            <input type="checkbox" role="switch" data-chave="${opcao.chave}" ${estado.opcoes[opcao.chave] ? 'checked' : ''} onchange="alternarOpcaoDoConvite('${churrascoId}', '${opcao.chave}', this)">
            <span class="convite-chave" aria-hidden="true"></span>
        </label>`;
}

function faltaPagamentoDoConvite(churrascoId) {
    const churras = churrascoDoConvite(churrascoId);
    return faltaParaPagamento({ dividirConta: churras?.dividirConta, temChave: !!(churras && chaveEfetivaDoChurrasco(churras)) });
}

function desenharPersonalizarConvite() {
    if (!personalizandoConvite) return;
    const estado = conviteDe(personalizandoConvite);
    const falta = estado.mostrarFalta && !estado.opcoes.pagamento ? faltaPagamentoDoConvite(personalizandoConvite) : null;
    const avisoDoPagamento = falta ? `
        <div class="convite-opcao-falta" role="alert">
            <span>${escapeHtml(falta.texto)}</span>
            <button type="button" class="btn secondary-btn convite-sec" onclick="resolverFaltaPagamento('${personalizandoConvite}', '${falta.motivo}')">${escapeHtml(falta.acao)}</button>
        </div>` : '';
    const campoAtual = document.getElementById('convite-prazo');
    const valorDoPrazo = campoAtual && !campoAtual.validity.badInput ? campoAtual.value : (estado.prazo || '');
    const linhas = OPCOES_DO_CONVITE.filter(o => o.grupo === 'extras').map(o => htmlOpcaoDoConvite(personalizandoConvite, o, estado) + (o.chave === 'pagamento' ? avisoDoPagamento : '')).join('');
    document.getElementById('convite-personalizar-corpo').innerHTML = `
        <div class="convite-opcao convite-opcao-fixa">
            <span class="material-symbols-outlined" aria-hidden="true">check_circle</span>
            <span class="convite-opcao-texto"><strong>Confirmar presença</strong><small>Nome e se é homem, mulher ou criança.</small></span>
            <span class="convite-sempre">Sempre</span>
        </div>
        <span class="convidado-bloco-titulo convite-grupo-titulo">Perguntas junto com a presença</span>
        ${OPCOES_DO_CONVITE.filter(o => o.grupo === 'perguntas').map(o => htmlOpcaoDoConvite(personalizandoConvite, o, estado)).join('')}
        <span class="convidado-bloco-titulo convite-grupo-titulo">Extras (você escolhe)</span>
        ${linhas}
        <span class="convidado-bloco-titulo convite-grupo-titulo">Prazo (opcional)</span>
        <div class="convite-opcao convite-opcao-fixa">
            <span class="material-symbols-outlined" aria-hidden="true">hourglass_top</span>
            <span class="convite-opcao-texto"><strong>Aceitar respostas até</strong><small id="convite-prazo-resumo" aria-live="polite">${escapeHtml(ajudaPrazoDoConvite(estado.prazo))}</small></span>
        </div>
        <div class="convite-prazo-campo">
        <div class="input-field">
            <input id="convite-prazo" aria-label="Data limite para responder ao convite" type="date" min="${hojeDoConvite()}" ${dataValidaDoConvite(churrascoDoConvite(personalizandoConvite)?.dataEvento) ? 'max="' + escapeHtml(churrascoDoConvite(personalizandoConvite).dataEvento) + '"' : ''} value="${escapeHtml(valorDoPrazo)}" aria-describedby="convite-prazo-resumo convite-prazo-erro" oninput="mostrarErroPrazoDoConvite(null)">
        </div>
        <button type="button" id="convite-prazo-limpar" class="convite-prazo-limpar" aria-label="Remover o prazo" ${estado.prazo ? '' : 'hidden'} onclick="salvarPrazoDoConvite(null)"><span class="material-symbols-outlined" aria-hidden="true">close</span></button>
        </div>
        <small id="convite-prazo-erro" class="convite-prazo-erro" role="alert" hidden></small>
        `;
    marcarDatasVazias();
}

function mostrarErroPrazoDoConvite(texto) {
    const campo = document.getElementById('convite-prazo');
    const aviso = document.getElementById('convite-prazo-erro');
    if (!campo || !aviso) return;
    campo.setAttribute('aria-invalid', texto ? 'true' : 'false');
    campo.closest('.input-field').classList.toggle('invalido', !!texto);
    aviso.textContent = texto || '';
    aviso.hidden = !texto;
}

function erroDoCampoPrazoDoConvite(id) {
    const campo = document.getElementById('convite-prazo');
    if (campo.validity.badInput) return 'Informe a data completa.';
    return erroPrazoDoConvite(campo.value || null, churrascoDoConvite(id)?.dataEvento);
}

async function salvarPrazoDoConvite(prazo, id = personalizandoConvite) {
    if (!id) return false;
    const estado = conviteDe(id);
    const campo = document.getElementById('convite-prazo');
    if (estado.salvandoPrazo) return false;
    estado.salvandoPrazo = true;
    campo.disabled = true;
    document.getElementById('convite-prazo-limpar').disabled = true;
    let salvou = false;
    try {
        const resposta = await chamarApiChurrasco('/' + id + '/convite/prazo', 'PUT', { prazo });
        if (resposta) estado.prazo = resposta.prazo || null;
        atualizarTelasDoConvite(id);
        salvou = true;
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        estado.salvandoPrazo = false;
        if (personalizandoConvite === id) {
            const atual = document.getElementById('convite-prazo');
            atual.disabled = false;
            atual.value = estado.prazo || '';
            marcarDataVazia(atual);
            mostrarErroPrazoDoConvite(null);
            const limpar = document.getElementById('convite-prazo-limpar');
            limpar.disabled = false;
            limpar.hidden = !estado.prazo;
            document.getElementById('convite-prazo-resumo').textContent = ajudaPrazoDoConvite(estado.prazo);
        }
    }
    return salvou;
}

async function concluirPersonalizarConvite() {
    const id = personalizandoConvite;
    if (!id) return;
    const campo = document.getElementById('convite-prazo');
    const prazo = campo.value || null;
    if (!campo.validity.badInput && prazo === conviteDe(id).prazo) {
        fecharPersonalizarConvite();
        return;
    }
    const erro = erroDoCampoPrazoDoConvite(id);
    if (erro) {
        mostrarErroPrazoDoConvite(erro);
        campo.focus();
        return;
    }
    if (await salvarPrazoDoConvite(prazo, id)) fecharPersonalizarConvite();
}

async function abrirPersonalizarConvite(churrascoId) {
    const estado = conviteDe(churrascoId);
    if (!estado.carregado) {
        try {
            await carregarConvite(churrascoId);
        } catch (e) {
            showToast(e.message, 'error');
            return;
        }
    }
    personalizandoConvite = churrascoId;
    estado.mostrarFalta = false;
    document.getElementById('convite-personalizar-corpo').innerHTML = '';
    desenharPersonalizarConvite();
    document.getElementById('convite-personalizar-modal').classList.add('active');
    document.getElementById('convite-personalizar-corpo').scrollTop = 0;
}

function fecharPersonalizarConvite() {
    const id = personalizandoConvite;
    const campo = document.getElementById('convite-prazo');
    personalizandoConvite = null;
    document.getElementById('convite-personalizar-modal').classList.remove('active');
    if (!id || !campo || campo.validity.badInput) return;
    const prazo = campo.value || null;
    if (prazo !== conviteDe(id).prazo && !erroPrazoDoConvite(prazo, churrascoDoConvite(id)?.dataEvento)) salvarPrazoDoConvite(prazo, id);
}

async function alternarOpcaoDoConvite(churrascoId, chave, caixa) {
    const estado = conviteDe(churrascoId);
    const ligar = caixa.checked;
    if (estado.salvandoOpcoes) {
        caixa.checked = !ligar;
        return;
    }
    if (chave === 'pagamento' && ligar && faltaPagamentoDoConvite(churrascoId)) {
        estado.mostrarFalta = true;
        desenharPersonalizarConvite();
        document.querySelector('#convite-personalizar-corpo .convite-opcao-falta')?.scrollIntoView({ block: 'nearest' });
        return;
    }

    const anterior = estado.opcoes;
    const caixas = document.querySelectorAll('#convite-personalizar-corpo input[type="checkbox"]');
    estado.salvandoOpcoes = true;
    caixas.forEach(c => { c.disabled = true; });
    estado.opcoes = { ...anterior, [chave]: ligar };
    estado.mostrarFalta = false;
    atualizarTelasDoConvite(churrascoId);
    try {
        const resposta = await chamarApiChurrasco(`/${churrascoId}/convite/opcoes`, 'PUT', estado.opcoes);
        if (resposta?.opcoes) estado.opcoes = opcoesDoConvite(resposta.opcoes);
    } catch (e) {
        estado.opcoes = anterior;
        caixa.checked = !ligar;
        showToast(e.message, 'error');
    }
    estado.salvandoOpcoes = false;
    caixas.forEach(c => { c.disabled = false; });
    atualizarTelasDoConvite(churrascoId);
    caixa.focus();
}

// O aviso "Antes, ligue a divisão / cadastre a chave" leva direto ao lugar de resolver.
function resolverFaltaPagamento(churrascoId, motivo) {
    const churras = churrascoDoConvite(churrascoId);
    fecharPersonalizarConvite();
    if (!churras) return;
    if (motivo === 'dividir') {
        if (telaAtiva() !== 'divisao-section') abrirDivisao(churras, telaAtiva());
        showToast('Escolha dividir a conta entre os convidados e depois ligue no Personalizar.');
    } else {
        churrascoDivisaoAtual = churras;
        abrirPixChurrasco();
    }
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
    estado.menuAberto = false;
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
        atualizarTelasDoConvite(pedido.churrascoId);
    }
}

// Mensagem "Exportar Evento" (WhatsApp): linha opcional com o link, ligada por uma caixa de seleção.
function textoSemLinkNaExportacao(texto) {
    const { corpo, assinatura } = separarAssinaturaDaExportacao(texto);
    const semLink = corpo.replace(/\n*✅ Confirme sua presença: \S+\s*$/, '\n');
    return assinatura ? `${semLink.trimEnd()}\n\n${assinatura}\n` : semLink;
}

function aplicarLinkNaExportacao(token) {
    const area = document.getElementById('export-textarea');
    const { corpo, assinatura } = separarAssinaturaDaExportacao(textoSemLinkNaExportacao(area.value));
    const linhaDoLink = token ? `${LINHA_CONVITE_EXPORTACAO}${urlDoConvite(token)}` : '';
    area.value = [corpo.trimEnd(), linhaDoLink, assinatura].filter(Boolean).join('\n\n') + '\n';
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

function ocultarLinkNaExportacao() {
    churrascoDaExportacao = null;
    document.getElementById('export-incluir-link').checked = false;
    document.querySelector('.export-convite').hidden = true;
}

// Ao abrir a exportação do evento: se o link já existe, a linha vem incluída; senão a caixa começa desmarcada.
async function prepararLinkNaExportacao(churras) {
    const caixa = document.getElementById('export-incluir-link');
    document.querySelector('.export-convite').hidden = !Colaboracao.podeGerenciar(churras);
    if (!Colaboracao.podeGerenciar(churras)) { caixa.checked = false; churrascoDaExportacao = null; return; }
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
    if (document.visibilityState !== 'visible' || !currentToken) return;
    if (typeof telaAtiva !== 'function' || !['convidados-section', 'divisao-section'].includes(telaAtiva())) return;
    const churras = churrascoDaTela(telaAtiva());
    if (Colaboracao.podeGerenciar(churras)) carregarConvite(churras.id).then(() => atualizarTelasDoConvite(churras.id)).catch(() => {});
});
