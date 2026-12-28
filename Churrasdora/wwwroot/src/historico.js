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
                    <button type="button" class="history-menu-item" onclick="abrirDoHistorico(abrirRepetirChurrasco, '${churras.id}')">
                        <span class="material-symbols-outlined" aria-hidden="true">restart_alt</span>Repetir churrasco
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
