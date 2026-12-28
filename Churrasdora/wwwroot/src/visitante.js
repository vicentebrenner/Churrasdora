let corpoVisitante = null;
let previaVisitante = null;
let visitanteIniciado = false;
let veioDaPaginaInicial = false;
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
        corpoVisitante = lerDadosDaPaginaInicial() || lerRascunho(new Date());
        if (corpoVisitante) preencherWizardVisitante(corpoVisitante);
    }
    comboSelecionadoId = '';
    renderizarChipsCombos();
    document.getElementById('usarHistorico').checked = false;
    atualizarModoMargem();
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
    document.getElementById('previa-baixar').hidden = !podeBaixarNaPlay();
    document.getElementById('previa-por-pessoa').textContent = `R$ ${formatarMoeda(churras.valorTotal / (c.homens + c.mulheres + c.criancas))}`;
    navigate('previa-section');
    considerarPopupAvaliacaoVisitante();
}

function podeBaixarNaPlay() {
    return /Android/i.test(navigator.userAgent) && !document.documentElement.classList.contains('is-native-app');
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
