// Mensagem de exportação do evento editável. Carregado ANTES de app.js; usa API_URL, currentToken, showToast, showUndoToast
// e textoSemLinkNaExportacao/aplicarLinkNaExportacao (convite.js) só em tempo de execução. O texto editado fica salvo por churrasco no servidor.

const ASSINATURA_EXPORTACAO = '🍖 Feito com o Churrasdora. Calcule o seu churrasco também:\nhttps://churrasdora.vicentebrenner.com';

const exportacaoEdicao = {
    ativo: false,
    editando: false,
    churrascoId: null,
    gerado: '',
    salvo: null,
    desatualizada: false,
    versao: 0
};

const normalizarTextoDaExportacao = texto => texto.replace(/\r\n?/g, '\n').trim();

function separarAssinaturaDaExportacao(texto) {
    const aparado = texto.trimEnd();
    return aparado.endsWith(ASSINATURA_EXPORTACAO)
        ? { corpo: aparado.slice(0, -ASSINATURA_EXPORTACAO.length), assinatura: ASSINATURA_EXPORTACAO }
        : { corpo: texto, assinatura: '' };
}

// Ignora a assinatura e o rótulo antigo do total: textos salvos antes deles não podem aparecer como desatualizados.
function dadosDaExportacao(texto) {
    return separarAssinaturaDaExportacao(normalizarTextoDaExportacao(texto)).corpo.trim().replace('Total estimado total:', 'Total estimado:');
}

function chamarApiTextoEvento(churrascoId, metodo, corpo) {
    return fetch(`${API_URL}/churrasco/${churrascoId}/texto-evento`, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
        body: corpo ? JSON.stringify(corpo) : undefined
    });
}

function atualizarEdicaoDaExportacao() {
    const e = exportacaoEdicao;
    const area = document.getElementById('export-textarea');
    const botao = document.getElementById('btn-export-editar');
    botao.hidden = !e.ativo;
    document.getElementById('export-desatualizada').hidden = !(e.ativo && e.desatualizada && !e.editando);
    area.readOnly = e.ativo && !e.editando;
    document.getElementById('btn-export-original').hidden = !(e.ativo && (e.salvo || e.editando));
    document.getElementById('export-edicao-estado').textContent = !e.ativo ? '' : (e.editando ? 'Editando' : (e.salvo ? 'Editada por você' : ''));
    if (!e.ativo) return;

    botao.innerHTML = e.editando
        ? '<span class="material-symbols-outlined" aria-hidden="true">check</span>Concluir'
        : '<span class="material-symbols-outlined" aria-hidden="true">edit</span>Editar';
    botao.setAttribute('aria-label', e.editando ? 'Concluir a edição da mensagem' : 'Editar a mensagem');
}

function desativarEdicaoDaExportacao() {
    exportacaoEdicao.ativo = false;
    exportacaoEdicao.editando = false;
    atualizarEdicaoDaExportacao();
}

// Devolve o texto que a tela deve mostrar: o que o dono editou antes, se houver, ou o gerado agora.
async function prepararEdicaoDaExportacao(churras, textoGerado) {
    const e = exportacaoEdicao;
    e.ativo = true;
    e.editando = false;
    e.churrascoId = churras.id;
    e.gerado = textoGerado;
    e.salvo = null;
    e.desatualizada = false;

    const limite = new AbortController();
    const prazo = setTimeout(() => limite.abort(), 4000);
    try {
        const resposta = await fetch(`${API_URL}/churrasco/${churras.id}/texto-evento`, { headers: { 'Authorization': `Bearer ${currentToken}` }, signal: limite.signal });
        if (resposta.ok) {
            const corpo = await resposta.json();
            if (corpo.texto) {
                e.salvo = corpo.texto;
                e.desatualizada = dadosDaExportacao(corpo.base || '') !== dadosDaExportacao(textoGerado);
            }
        }
    } catch (erro) { /* sem rede: mostra o texto gerado e a pessoa ainda pode copiar */ }
    clearTimeout(prazo);

    atualizarEdicaoDaExportacao();
    return e.salvo || textoGerado;
}

// Com a mensagem editada (salva ou em edição), a agenda leva o texto que a pessoa vê, em vez do resumo padrão.
function textoEditadoDaExportacao(churras) {
    const e = exportacaoEdicao;
    if (!e.ativo || e.churrascoId !== churras?.id || !(e.salvo || e.editando)) return null;
    return normalizarTextoDaExportacao(document.getElementById('export-textarea').value) || null;
}

function colocarTextoNaExportacao(texto) {
    document.getElementById('export-textarea').value = texto;
    const caixa = document.getElementById('export-incluir-link');
    if (caixa.checked) alternarLinkNaExportacao(true);
}

async function salvarTextoDaExportacao() {
    const e = exportacaoEdicao;
    const texto = normalizarTextoDaExportacao(textoSemLinkNaExportacao(document.getElementById('export-textarea').value));
    if (!texto) {
        showToast('A mensagem não pode ficar vazia.', 'error');
        return false;
    }
    const geradoNormalizado = normalizarTextoDaExportacao(e.gerado);
    try {
        if (texto === geradoNormalizado) {
            if (e.salvo) await excluirTextoSalvoDaExportacao();
            return true;
        }
        if (texto === e.salvo && !e.desatualizada) return true;
        const resposta = await chamarApiTextoEvento(e.churrascoId, 'PUT', { texto, base: geradoNormalizado });
        if (!resposta.ok) {
            const corpo = await resposta.json().catch(() => null);
            showToast(corpo?.mensagem || 'Não consegui salvar a mensagem.', 'error');
            return false;
        }
        e.salvo = texto;
        e.desatualizada = false;
        e.versao++;
        showToast('Mensagem salva.');
        return true;
    } catch (erro) {
        showToast('Sem conexão. A mensagem não foi salva.', 'error');
        return false;
    }
}

async function excluirTextoSalvoDaExportacao() {
    const e = exportacaoEdicao;
    const resposta = await chamarApiTextoEvento(e.churrascoId, 'DELETE');
    if (!resposta.ok) throw new Error('falha ao apagar');
    e.salvo = null;
    e.desatualizada = false;
    e.versao++;
}

async function alternarEdicaoDaExportacao() {
    const e = exportacaoEdicao;
    if (!e.editando) {
        e.editando = true;
        atualizarEdicaoDaExportacao();
        const area = document.getElementById('export-textarea');
        area.focus();
        area.setSelectionRange(area.value.length, area.value.length);
        return;
    }
    if (await salvarTextoDaExportacao()) {
        e.editando = false;
        atualizarEdicaoDaExportacao();
    }
}

function voltarAoOriginalDaExportacao() {
    const e = exportacaoEdicao;
    const area = document.getElementById('export-textarea');
    const anterior = area.value;
    const salvoAnterior = e.salvo;
    const versao = ++e.versao;
    e.editando = false;
    e.salvo = null;
    e.desatualizada = false;
    colocarTextoNaExportacao(e.gerado);
    atualizarEdicaoDaExportacao();
    showUndoToast('Sua mensagem', 'voltou ao original.', () => {
        e.salvo = salvoAnterior;
        e.versao++;
        area.value = anterior;
        atualizarEdicaoDaExportacao();
    }, async () => {
        if (e.versao !== versao || !salvoAnterior) return;
        try {
            await excluirTextoSalvoDaExportacao();
        } catch (erro) {
            showToast('Não consegui apagar a mensagem salva.', 'error');
        }
    }, 6000, 'restart_alt');
}

async function usarTextoNovoDaExportacao() {
    const e = exportacaoEdicao;
    try {
        await excluirTextoSalvoDaExportacao();
    } catch (erro) {
        showToast('Não consegui atualizar agora. Tente de novo.', 'error');
        return;
    }
    colocarTextoNaExportacao(e.gerado);
    atualizarEdicaoDaExportacao();
}

async function manterTextoEditadoDaExportacao() {
    const e = exportacaoEdicao;
    try {
        const resposta = await chamarApiTextoEvento(e.churrascoId, 'PUT', { texto: e.salvo, base: normalizarTextoDaExportacao(e.gerado) });
        if (!resposta.ok) throw new Error('falha ao salvar');
        e.desatualizada = false;
        e.versao++;
        atualizarEdicaoDaExportacao();
    } catch (erro) {
        showToast('Não consegui atualizar agora. Tente de novo.', 'error');
    }
}

// Fechar no meio da edição salva o que foi escrito, para não perder nada.
function aoFecharExportacao() {
    if (exportacaoEdicao.ativo && exportacaoEdicao.editando) {
        salvarTextoDaExportacao();
        exportacaoEdicao.editando = false;
        atualizarEdicaoDaExportacao();
    }
}
