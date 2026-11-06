// Controlador do wizard do Novo Churrasco (DOM). As regras ficam em wizard.js; usa funções e variáveis do app.js só em tempo de execução.

let passoAtual = 1;
let passoMaisAlto = 1;
let geracaoDoWizard = 0;
const passosPorEntrada = {};

const GRUPOS_ITENS_WIZARD_DOM = ['bovino', 'suino', 'frango', 'cordeiro', 'petisco', 'molho', 'tempero', 'bebida', 'outros', 'generico'];
const GRUPOS_DA_RESTRICAO = { alcool: ['homens', 'mulheres'], carne: ['homens', 'mulheres', 'criancas'] };
const CAMPOS_DE_QUANTIDADE = { homens: 'qtdHomens', mulheres: 'qtdMulheres', criancas: 'qtdCriancas' };
const ULTIMO_PASSO = PASSOS_DO_WIZARD.length;

const porIdDoWizard = id => document.getElementById(id);

// Sem conta (ou editando) não há cardápio pronto para escolher: o único caminho do passo 1 é "Personalizado".
function primeiroPassoDoWizard() {
    return churrascoEditandoId || modoVisitante ? 2 : 1;
}

// Só os dígitos: este listener roda antes do que limpa o campo, então "a12" ou "1.000" já valem como 12 e 1000.
function quantidadeDoCampo(grupo) {
    return parseInt(String(porIdDoWizard(CAMPOS_DE_QUANTIDADE[grupo]).value).replace(/\D/g, ''), 10) || 0;
}

function respostaSim(prefixo) {
    return document.querySelector(`input[name="wz-${prefixo}"]:checked`)?.value === 'sim';
}

function valorDoControle(prefixo, grupo) {
    return parseInt(porIdDoWizard(`wz-${prefixo}-${grupo}`).value, 10) || 0;
}

function lerDadosDoWizard() {
    return {
        nome: porIdDoWizard('nomeEvento').value,
        homens: quantidadeDoCampo('homens'),
        mulheres: quantidadeDoCampo('mulheres'),
        criancas: quantidadeDoCampo('criancas'),
        naoBebe: { sim: respostaSim('alcool'), homens: valorDoControle('alcool', 'homens'), mulheres: valorDoControle('alcool', 'mulheres') },
        semCarne: { sim: respostaSim('carne'), homens: valorDoControle('carne', 'homens'), mulheres: valorDoControle('carne', 'mulheres'), criancas: valorDoControle('carne', 'criancas') }
    };
}

function atualizarValorDoControle(range) {
    const total = Number(range.max);
    const valor = Number(range.value);
    const texto = textoValorRestricao(valor, total);
    range.closest('.wizard-controle').querySelector('output').textContent = texto;
    range.setAttribute('aria-valuetext', texto);
    range.style.setProperty('--pct', `${total > 0 ? (valor / total) * 100 : 0}%`);
}

// Mostra as perguntas de álcool e carne só quando existe quem responder, e limita cada controle ao tamanho do grupo.
function atualizarRestricoesDoWizard() {
    const totais = { homens: quantidadeDoCampo('homens'), mulheres: quantidadeDoCampo('mulheres'), criancas: quantidadeDoCampo('criancas') };
    Object.keys(GRUPOS_DA_RESTRICAO).forEach(prefixo => {
        porIdDoWizard(`wizard-${prefixo}-controles`).hidden = !respostaSim(prefixo);
        const dica = porIdDoWizard(`wizard-${prefixo}-dica`);
        dica.textContent = dicaDaRestricao(prefixo, totais);
        dica.hidden = !dica.textContent;
        GRUPOS_DA_RESTRICAO[prefixo].forEach(grupo => {
            const range = porIdDoWizard(`wz-${prefixo}-${grupo}`);
            range.closest('.wizard-controle').hidden = totais[grupo] === 0;
            range.max = totais[grupo];
            range.value = valorDoControleRestrito(range.dataset.escolhido ?? range.value, totais[grupo]);
            atualizarValorDoControle(range);
        });
    });
}

function atualizarEstadoDoProximo() {
    const bloqueado = passoAtual < ULTIMO_PASSO && validarPasso(passoAtual, lerDadosDoWizard()).length > 0;
    const botao = porIdDoWizard('wizard-proximo');
    botao.classList.toggle('bloqueado', bloqueado);
    botao.setAttribute('aria-disabled', String(bloqueado));
}

function criarEtapaDoWizard(passo, primeiro) {
    const li = document.createElement('li');
    li.className = passo.numero === passoAtual ? 'atual' : passo.numero < passoAtual ? 'feita' : '';
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'wizard-etapa';
    botao.dataset.passo = passo.numero;
    botao.setAttribute('aria-label', textoDoPasso(passo.numero, primeiro));
    if (passo.numero === passoAtual) botao.setAttribute('aria-current', 'step');
    botao.disabled = !churrascoEditandoId && passo.numero > passoMaisAlto;
    const icone = document.createElement('span');
    icone.className = 'material-symbols-outlined';
    icone.setAttribute('aria-hidden', 'true');
    icone.textContent = li.className === 'feita' ? 'check' : passo.icone;
    botao.appendChild(icone);
    li.appendChild(botao);
    return li;
}

function atualizarProgressoDoWizard() {
    const primeiro = primeiroPassoDoWizard();
    porIdDoWizard('wizard-passo-texto').textContent = textoDoPasso(passoAtual, primeiro, !!churrascoEditandoId);
    porIdDoWizard('wizard-etapas').replaceChildren(...PASSOS_DO_WIZARD.filter(p => p.numero >= primeiro).map(p => criarEtapaDoWizard(p, primeiro)));
    porIdDoWizard('wizard-voltar').hidden = passoAtual === primeiro && !modoVisitante;
    porIdDoWizard('wizard-proximo').hidden = passoAtual === ULTIMO_PASSO;
    porIdDoWizard('btn-submit-churras').hidden = passoAtual !== ULTIMO_PASSO;
    atualizarEstadoDoProximo();
}

function gravarPassoNoHistorico(modo) {
    try {
        const estado = history.state;
        if (!estado || typeof estado.idx !== 'number' || estado.secao !== 'calculator-section') return;
        const novo = { secao: 'calculator-section', visitante: modoVisitante, idx: estado.idx, churrascoId: null, passo: passoAtual, geracao: geracaoDoWizard };
        if (modo === 'replace') {
            history.replaceState(novo, '', hashDaTela('calculator-section'));
        } else {
            novo.idx = estado.idx + 1;
            history.pushState(novo, '', hashDaTela('calculator-section'));
            pilhaTelas.length = novo.idx;
            pilhaTelas[novo.idx] = 'calculator-section';
        }
        passosPorEntrada[novo.idx] = passoAtual;
    } catch (e) { /* sem History API: o wizard funciona sem o Voltar */ }
}

// historico: 'push' (padrão) cria uma entrada do Voltar, 'replace' troca a atual, false só mostra (usado ao voltar).
function mostrarPasso(numero, { historico = 'push' } = {}) {
    // O orçamento só faz sentido em "Personalizado": com um combo escolhido, ele trocaria o que a pessoa já selecionou.
    porIdDoWizard('orcamento-card').hidden = modoVisitante || !!churrascoEditandoId || !!comboSelecionadoId;
    const destino = Math.min(ULTIMO_PASSO, Math.max(primeiroPassoDoWizard(), numero));
    const mudou = destino !== passoAtual;
    passoAtual = destino;
    passoMaisAlto = Math.max(passoMaisAlto, destino);
    document.querySelectorAll('#churrasco-form .wizard-passo').forEach(el => { el.hidden = Number(el.dataset.passo) !== destino; });
    if (destino === ULTIMO_PASSO) renderizarResumoDoWizard();
    if (destino === 2) iniciarMapaInline();
    atualizarProgressoDoWizard();
    if (historico && (mudou || historico === 'replace')) gravarPassoNoHistorico(historico);
    if (!mudou) return;
    const principal = document.querySelector('.main-content');
    if (principal) principal.scrollTop = 0;
    const titulo = document.querySelector(`.wizard-passo[data-passo="${destino}"] .wizard-passo-titulo`);
    if (titulo) {
        titulo.tabIndex = -1;
        titulo.focus({ preventScroll: true });
    }
}

const ALVOS_DO_ERRO = {
    nome: () => ({ campos: [porIdDoWizard('nomeEvento')], ancora: porIdDoWizard('nomeEvento').closest('.input-field') }),
    convidados: () => ({ campos: GRUPO_CONVIDADOS.map(porIdDoWizard), ancora: porIdDoWizard('qtdHomens').closest('.section-card') }),
    alcool: () => ({ campos: [porIdDoWizard('wizard-alcool-grupo')], ancora: porIdDoWizard('wizard-alcool-card') }),
    carne: () => ({ campos: [porIdDoWizard('wizard-carne-grupo')], ancora: porIdDoWizard('wizard-carne-card') })
};

function mostrarErrosDoPasso(erros) {
    limparErrosFormulario();
    const marcados = erros.map(erro => {
        const { campos, ancora } = ALVOS_DO_ERRO[erro.chave]();
        return marcarErroFormulario(erro.chave, campos, ancora, erro.mensagem);
    });
    const primeiro = marcados[0];
    primeiro.aviso.scrollIntoView({ behavior: 'smooth', block: 'center' });
    (primeiro.campos[0].querySelector?.('input') || primeiro.campos[0]).focus({ preventScroll: true });
}

// Avançar valida cada passo do caminho: o primeiro com problema é mostrado, com o erro em vermelho.
function tentarIrParaPasso(destino) {
    for (let n = passoAtual; n < destino; n++) {
        const erros = validarPasso(n, lerDadosDoWizard());
        if (erros.length > 0) {
            if (n !== passoAtual) mostrarPasso(n);
            mostrarErrosDoPasso(erros);
            return false;
        }
    }
    limparErrosFormulario();
    mostrarPasso(destino);
    return true;
}

function proximoPasso() {
    tentarIrParaPasso(passoAtual + 1);
}

function passoAnterior() {
    const destino = passoAtual - 1;
    if (destino < primeiroPassoDoWizard()) { if (modoVisitante) history.back(); return; }
    const estado = history.state;
    const entradaAnteriorEhOPasso = estado && estado.secao === 'calculator-section' && typeof estado.idx === 'number'
        && pilhaTelas[estado.idx - 1] === 'calculator-section' && passosPorEntrada[estado.idx - 1] === destino;
    if (entradaAnteriorEhOPasso) history.back();
    else mostrarPasso(destino);
}

function restaurarPassoDaEntrada(estado) {
    mostrarPasso(passoParaEntrada(estado, geracaoDoWizard, primeiroPassoDoWizard()) ?? passoAtual, { historico: false });
}

// Antes de salvar: confere os passos obrigatórios (2 e 3) e leva a pessoa ao primeiro com problema.
function validarWizardCompleto() {
    for (const numero of [2, 3]) {
        const erros = validarPasso(numero, lerDadosDoWizard());
        if (erros.length > 0) {
            mostrarPasso(numero);
            mostrarErrosDoPasso(erros);
            return false;
        }
    }
    return true;
}

function itensMarcadosDoGrupo(grupo) {
    return Array.from(document.querySelectorAll(`input[name="chk_${grupo}"]:checked`)).map(caixa => caixa.closest('label').textContent.replace(/\s+/g, ' ').trim());
}

function criarBlocoDoResumo(bloco) {
    const secao = document.createElement('section');
    secao.className = 'wizard-nota-bloco';
    const topo = document.createElement('div');
    topo.className = 'wizard-nota-topo';
    const titulo = document.createElement('h4');
    titulo.textContent = bloco.titulo;
    const editar = document.createElement('button');
    editar.type = 'button';
    editar.className = 'wizard-editar';
    editar.dataset.passo = bloco.passo;
    editar.setAttribute('aria-label', `Editar ${bloco.titulo}`);
    editar.title = `Editar ${bloco.titulo}`;
    editar.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">edit</span>';
    topo.append(titulo, editar);
    secao.appendChild(topo);
    bloco.linhas.forEach(linha => {
        const item = document.createElement('div');
        item.className = 'wizard-nota-linha';
        const rotulo = document.createElement('span');
        rotulo.textContent = linha.rotulo;
        const valor = document.createElement('span');
        valor.textContent = linha.valor;
        item.append(rotulo, valor);
        secao.appendChild(item);
    });
    return secao;
}

function renderizarResumoDoWizard() {
    const dados = lerDadosDoWizard();
    const grupos = {};
    GRUPOS_ITENS_WIZARD_DOM.forEach(grupo => { grupos[grupo] = itensMarcadosDoGrupo(grupo); });
    const combo = !churrascoEditandoId && comboSelecionadoId ? todosCombos().find(c => c.id === comboSelecionadoId) : null;
    const resumo = resumoDoWizard({
        comboNome: combo ? combo.nome : null,
        nome: dados.nome,
        data: porIdDoWizard('dataEvento').value,
        horario: normalizarHora(porIdDoWizard('horarioEvento').value) || '',
        duracao: porIdDoWizard('duracaoEventoValor').textContent,
        local: porIdDoWizard('localEvento').value,
        temPonto: !!pontoLocal,
        homens: dados.homens,
        mulheres: dados.mulheres,
        criancas: dados.criancas,
        restricoes: restricoesNormalizadas(dados),
        carvao: porIdDoWizard('calcCarvao').checked,
        margem: Math.min(100, Math.max(0, parseFloat(porIdDoWizard('margemExtra').value) || 0)),
        grupos
    });
    const nota = document.createElement('div');
    if (modoVisitante) resumo.blocos.forEach(bloco => { bloco.linhas = bloco.linhas.filter(linha => !['Local', 'Mapa'].includes(linha.rotulo)); });
    nota.className = 'material-card section-card wizard-nota';
    nota.append(...resumo.blocos.map(criarBlocoDoResumo));
    const blocos = [nota];
    if (resumo.semItens) {
        const aviso = document.createElement('p');
        aviso.className = 'wizard-resumo-aviso';
        aviso.setAttribute('role', 'status');
        aviso.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">error</span><span></span>';
        aviso.lastElementChild.textContent = 'Você ainda não escolheu nenhum item. Volte aos passos de carnes e extras para marcar o que vai comprar.';
        blocos.unshift(aviso);
    }
    porIdDoWizard('wizard-resumo').replaceChildren(...blocos);
}

function definirRespostaDoWizard(prefixo, sim) {
    document.querySelector(`input[name="wz-${prefixo}"][value="${sim ? 'sim' : 'nao'}"]`).checked = true;
}

function zerarRestricoesDoWizard() {
    definirRespostaDoWizard('alcool', false);
    definirRespostaDoWizard('carne', false);
    document.querySelectorAll('#churrasco-form .wizard-controle input[type="range"]').forEach(range => { range.value = 0; delete range.dataset.escolhido; });
    atualizarRestricoesDoWizard();
}

function reiniciarWizard() {
    limparOpcoesOrcamento();
    historicoEscolhaManual = false;
    porIdDoWizard('usarHistorico').checked = false;
    atualizarSugestaoHistorico();
    geracaoDoWizard++;
    passoAtual = 1;
    passoMaisAlto = 1;
    zerarRestricoesDoWizard();
    mostrarPasso(1, { historico: 'replace' });
}

function prepararWizardParaEdicao(convidados) {
    const iniciais = restricoesIniciais(convidados);
    definirRespostaDoWizard('alcool', iniciais.naoBebe.sim);
    definirRespostaDoWizard('carne', iniciais.semCarne.sim);
    atualizarRestricoesDoWizard();
    GRUPOS_DA_RESTRICAO.alcool.forEach(grupo => { const r = porIdDoWizard(`wz-alcool-${grupo}`); r.value = iniciais.naoBebe[grupo]; r.dataset.escolhido = r.value; });
    GRUPOS_DA_RESTRICAO.carne.forEach(grupo => { const r = porIdDoWizard(`wz-carne-${grupo}`); r.value = iniciais.semCarne[grupo]; r.dataset.escolhido = r.value; });
    atualizarRestricoesDoWizard();
    passoMaisAlto = ULTIMO_PASSO;
    mostrarPasso(2, { historico: 'replace' });
}

function limparErroDaRestricao(campo) {
    const chave = campo.name === 'wz-alcool' || campo.id.startsWith('wz-alcool') ? 'alcool' : 'carne';
    limparErroFormulario(chave);
}

function ligarEventosDoWizard() {
    const formulario = porIdDoWizard('churrasco-form');
    formulario.addEventListener('input', invalidarOpcoesOrcamento);
    formulario.addEventListener('change', invalidarOpcoesOrcamento);
    formulario.addEventListener('input', evento => {
        const alvo = evento.target;
        if (GRUPO_CONVIDADOS.includes(alvo.id)) atualizarRestricoesDoWizard();
        if (alvo.matches('.wizard-controle input[type="range"]')) {
            alvo.dataset.escolhido = alvo.value;
            atualizarValorDoControle(alvo);
            limparErroDaRestricao(alvo);
        }
        atualizarEstadoDoProximo();
    });
    formulario.addEventListener('change', evento => {
        if (!evento.target.matches('input[name="wz-alcool"], input[name="wz-carne"]')) return;
        atualizarRestricoesDoWizard();
        limparErroDaRestricao(evento.target);
        atualizarEstadoDoProximo();
    });
    porIdDoWizard('wizard-etapas').addEventListener('click', evento => {
        const botao = evento.target.closest('.wizard-etapa');
        if (botao && !botao.disabled) tentarIrParaPasso(Number(botao.dataset.passo));
    });
    porIdDoWizard('wizard-resumo').addEventListener('click', evento => {
        const botao = evento.target.closest('.wizard-editar');
        if (botao) tentarIrParaPasso(Number(botao.dataset.passo));
    });
    pintarOrcamento();
}

let opcoesOrcamento = [];        // escada de cardápios com preço, do mais barato ao mais caro
let assinaturaOrcamento = '';
let versaoOrcamento = 0;
let cardapioPendente = null;
let orcamentoMarcado = null;     // { papel, cardapio } marcado na lista
let orcamentoUsado = null;       // { papel, cardapio, orcamento } já aplicado aos itens
let carregandoOrcamento = false;
let erroOrcamento = '';
let timerOrcamento = null;

// O orçamento não entra aqui: mexer na bolinha não refaz o cálculo, só escolhe entre os cardápios já calculados.
function corpoOrcamento() {
    const dados = lerDadosDoWizard();
    return {
        convidados: { homens: dados.homens, mulheres: dados.mulheres, criancas: dados.criancas, ...restricoesNormalizadas(dados) },
        duracaoHoras: duracaoDoSlider(),
        margemExtra: Number(porIdDoWizard('margemExtra').value) || 0,
        calcularCarvao: porIdDoWizard('calcCarvao').checked,
        orcamentoPorPessoa: null
    };
}

function orcamentoDoControle() {
    return passosDoOrcamento()[Number(porIdDoWizard('orcamento-slider').value)] || 0;
}

function recomendadaDoOrcamento() {
    return opcoesDoOrcamento(opcoesOrcamento, orcamentoDoControle()).find(o => o.recomendada) || null;
}

function marcarRecomendadaDoOrcamento() {
    const recomendada = recomendadaDoOrcamento();
    orcamentoMarcado = recomendada ? { papel: recomendada.papel, cardapio: recomendada.cardapio } : null;
}

function pintarOrcamento() {
    const valor = orcamentoDoControle();
    const slider = porIdDoWizard('orcamento-slider');
    porIdDoWizard('orcamento-valor-texto').textContent = valor > 0 ? `R$ ${valor}` : 'R$ 0';
    slider.setAttribute('aria-valuetext', valor > 0 ? `R$ ${valor} por pessoa` : 'sem valor');
    const recomendacao = porIdDoWizard('orcamento-recomendacao');
    const lista = porIdDoWizard('orcamento-opcoes');
    const botao = porIdDoWizard('orcamento-usar');
    const opcoes = opcoesDoOrcamento(opcoesOrcamento, valor);
    const icone = nome => `<span class="material-symbols-outlined" aria-hidden="true">${nome}</span>`;
    const mensagem = (texto, vazio) => { recomendacao.className = `orcamento-rec${vazio ? ' vazio' : ''}`; recomendacao.innerHTML = `${icone(vazio ? 'info' : 'lightbulb')}<span></span>`; recomendacao.lastChild.textContent = texto; };
    lista.replaceChildren();
    if (valor === 0) mensagem('Arraste a bolinha para ver o cardápio mais perto do seu orçamento.', true);
    else if (carregandoOrcamento) mensagem('Calculando as opções…', true);
    else if (erroOrcamento) mensagem(erroOrcamento, true);
    else if (!opcoes.length) mensagem('Não encontrei cardápios com preço de referência agora.', true);
    else {
        const recomendada = opcoes.find(o => o.recomendada);
        mensagem(textoRecomendacaoOrcamento(opcoesOrcamento, valor, recomendada), false);
        lista.innerHTML = opcoes.map((opcao, indice) => {
            const marcada = orcamentoMarcado?.cardapio === opcao.cardapio;
            const etiqueta = opcao.diferenca > 0.005 ? `<span class="orcamento-tag no">${escapeHtml(reaisDoCardapio(opcao.diferenca))} acima</span>` : '<span class="orcamento-tag ok">cabe no orçamento</span>';
            return `<button type="button" role="radio" aria-checked="${marcada}" class="orcamento-opcao${marcada ? ' marcada' : ''}" onclick="marcarOpcaoOrcamento(${indice})">
                <span class="orcamento-radio" aria-hidden="true"></span>
                <span class="orcamento-opcao-texto"><strong>${escapeHtml(opcao.papel)}${opcao.recomendada ? '<span class="orcamento-recomendado">recomendado</span>' : ''}</strong><span>${escapeHtml(opcao.cardapio.descricao)}</span>${etiqueta}</span>
                <span class="orcamento-preco"><strong>${escapeHtml(reaisDoCardapio(opcao.cardapio.porPessoa))}</strong><span>por pessoa</span></span></button>`;
        }).join('');
    }
    botao.disabled = !orcamentoMarcado;
    botao.textContent = orcamentoMarcado ? `Usar o cardápio ${orcamentoMarcado.papel}` : 'Escolha um cardápio';
}

function pintarResumoOrcamento() {
    porIdDoWizard('orcamento-corpo').hidden = !!orcamentoUsado;
    porIdDoWizard('orcamento-resumo').hidden = !orcamentoUsado;
    if (!orcamentoUsado) return;
    porIdDoWizard('orcamento-resumo-titulo').textContent = `Cardápio ${orcamentoUsado.papel} · ${reaisDoCardapio(orcamentoUsado.cardapio.porPessoa)} por pessoa`;
    porIdDoWizard('orcamento-resumo-detalhe').textContent = `Seu orçamento: R$ ${orcamentoUsado.orcamento} por pessoa`;
}

function aoMoverOrcamento() {
    if (orcamentoDoControle() > 0 && !opcoesOrcamento.length && !carregandoOrcamento) carregarEscadaOrcamento();
    marcarRecomendadaDoOrcamento();
    pintarOrcamento();
}

function marcarOpcaoOrcamento(indice) {
    const opcao = opcoesDoOrcamento(opcoesOrcamento, orcamentoDoControle())[indice];
    if (!opcao) return;
    orcamentoMarcado = { papel: opcao.papel, cardapio: opcao.cardapio };
    pintarOrcamento();
}

function alterarOrcamento() {
    orcamentoUsado = null;
    pintarResumoOrcamento();
    porIdDoWizard('orcamento-slider').focus();
}

function limparOpcoesOrcamento() {
    versaoOrcamento++;
    clearTimeout(timerOrcamento);
    opcoesOrcamento = [];
    assinaturaOrcamento = '';
    orcamentoMarcado = null;
    orcamentoUsado = null;
    carregandoOrcamento = false;
    erroOrcamento = '';
    porIdDoWizard('orcamento-slider').value = 0;
    pintarOrcamento();
    pintarResumoOrcamento();
}

// Hóspedes, duração, margem ou carvão mudaram: os preços calculados não valem mais; refaz sozinho se já havia um orçamento.
function invalidarOpcoesOrcamento() {
    if (!assinaturaOrcamento || assinaturaOrcamento === JSON.stringify(corpoOrcamento())) return;
    versaoOrcamento++;
    clearTimeout(timerOrcamento);
    assinaturaOrcamento = '';
    opcoesOrcamento = [];
    orcamentoMarcado = null;
    orcamentoUsado = null;
    carregandoOrcamento = false;
    erroOrcamento = '';
    pintarResumoOrcamento();
    pintarOrcamento();
    if (orcamentoDoControle() > 0) timerOrcamento = setTimeout(carregarEscadaOrcamento, 500);
}

async function carregarEscadaOrcamento() {
    if (modoVisitante || !currentToken || churrascoEditandoId) return;
    const corpo = corpoOrcamento();
    const versao = ++versaoOrcamento;
    const token = currentToken;
    assinaturaOrcamento = JSON.stringify(corpo);
    carregandoOrcamento = true;
    erroOrcamento = '';
    pintarOrcamento();
    try {
        const resposta = await fetch(`${API_URL}/churrasco/orcamento`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: assinaturaOrcamento
        });
        if (versao !== versaoOrcamento || token !== currentToken || modoVisitante) return;
        if (resposta.status === 401) { logout('Sua sessão expirou. Faça login novamente.', true); return; }
        const dados = await resposta.json().catch(() => ({}));
        if (versao !== versaoOrcamento || token !== currentToken || modoVisitante) return;
        if (!resposta.ok) throw new Error(dados.mensagem || 'Não consegui calcular as opções. Tente de novo.');
        opcoesOrcamento = escadaDoOrcamento(dados.opcoes);
        marcarRecomendadaDoOrcamento();
    } catch (erro) {
        if (versao === versaoOrcamento) {
            assinaturaOrcamento = '';
            erroOrcamento = erro instanceof TypeError ? 'Não consegui calcular as opções. Confira sua conexão e mexa na barra para tentar de novo.' : erro.message;
        }
    } finally {
        if (versao === versaoOrcamento) { carregandoOrcamento = false; pintarOrcamento(); }
    }
}

function usarOrcamentoMarcado() {
    escolherCardapioOrcamento(orcamentoMarcado);
}

function escolherCardapioOrcamento(marcado) {
    if (modoVisitante || !currentToken || !marcado) return;
    cardapioPendente = { ...marcado.cardapio, nome: marcado.papel, papel: marcado.papel, orcamento: orcamentoDoControle() };
    if (document.querySelector('#churrasco-form input[name^="chk_"]:checked')) {
        porIdDoWizard('orcamento-confirmar-texto').textContent = `Substituir os itens que você já marcou pelo cardápio ${marcado.papel}?`;
        porIdDoWizard('modal-orcamento').classList.add('active');
    } else aplicarCardapioOrcamento();
}

function fecharModalOrcamento() {
    porIdDoWizard('modal-orcamento').classList.remove('active');
    cardapioPendente = null;
}

function aplicarCardapioOrcamento() {
    if (!cardapioPendente || modoVisitante || !currentToken) return;
    const opcao = cardapioPendente;
    fecharModalOrcamento();
    CATALOGO_COMBO.forEach(grupo => {
        const selecionados = new Set(opcao.selecao[grupo.campo] || []);
        document.querySelectorAll(`input[name="chk_${grupo.prefixo}"]`).forEach(cb => { cb.checked = selecionados.has(Number(cb.value)); });
    });
    definirSelecaoGenericos([]);
    ACCORDION_SECOES.forEach(nome => {
        atualizarContadorAccordion(nome);
        definirAberturaAccordion(nome, obterSelecionados(nome).length > 0);
    });
    porIdDoWizard('usarHistorico').checked = false;
    atualizarModoMargem();
    historicoEscolhaManual = true;
    comboSelecionadoId = '';
    renderizarChipsCombos();
    renderizarResumoDoWizard();
    orcamentoUsado = { papel: opcao.papel, cardapio: opcao, orcamento: opcao.orcamento };
    pintarResumoOrcamento();
    showToast(`Cardápio ${opcao.nome} selecionado, sem ajuste pelo histórico.`);
}
