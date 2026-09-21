const API_URL = '/api';

// Rede de segurança: qualquer erro assíncrono que escape de um try/catch (bug, promise
// esquecida, etc.) ainda mostra um aviso em vez de falhar em silêncio sem o usuário entender.
window.addEventListener('unhandledrejection', (event) => {
    console.error('Erro não tratado:', event.reason);
    if (typeof showToast === 'function') {
        showToast('Ocorreu um erro inesperado. Tente novamente.', 'error');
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
// duplas contendo um literal JS entre aspas simples). Precisa escapar o literal JS
// primeiro (aspa simples/barra invertida) e só depois o atributo HTML (aspa dupla).
function escapeAttr(str) {
    return String(str ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

const FONTE_EMAIL_MAX_PX = 18; // valor original definido em .user-email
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
    ajustarFonteEmail(document.getElementById('drawer-user-email'));
});

// --- CONTROLE DE TEMA (DARK/LIGHT) ---
function toggleTheme() {
    const isLight = document.body.classList.toggle('light-theme');
    localStorage.setItem('churras_theme', isLight ? 'light' : 'dark');
    atualizarCheckboxTema(isLight);
    // O botão do Google é um iframe do próprio Google (não segue nosso CSS) -- recria com o
    // tema certo (claro/escuro) toda vez que a pessoa alterna. Sem efeito se o botão ainda não
    // tiver sido inicializado (ex: GOOGLE_CLIENT_ID vazio).
    if (typeof renderGoogleButton === 'function') renderGoogleButton();
}

function atualizarCheckboxTema(isLight) {
    const checkbox = document.getElementById('theme-checkbox');
    if (checkbox) {
        checkbox.checked = isLight;
    }
}

// Inicialização imediata do tema para evitar oscilação de tela (flash)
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
let incluirCriancasDivisao = false;
let mostrarDivisaoBebidaAlcoolica = false;

let currentToken = localStorage.getItem('churras_token') || null;
let currentEmail = localStorage.getItem('churras_email') || null;
let currentAuthMode = 'login';

const EnumBovino = ["Picanha", "Costela", "Fraldinha", "Alcatra", "Contra Filé", "Maminha", "Vazio", "Entrecot", "Chuleta", "Cupim", "Filé Mignon", "Matambre", "Coxão Mole", "Coxão Duro", "Patinho", "Bife Ancho", "Bife Chorizo", "Peixinho", "Lagarto", "Língua Bovina"];
const EnumSuino = ["Costelinha", "Lombo", "Pernil", "Barriga", "Picanha Suína", "Copa Lombo", "Filé Mignon Suíno", "Bisteca Suína", "Panceta", "Joelho Suíno", "Toucinho", "Leitão", "Papada Suína"];
const EnumFrango = ["Coxa", "Sobrecoxa", "Asa", "Peito", "Tulipa", "Coxinha da Asa", "Filé de Peito", "Frango Inteiro", "Sassami", "Frango a Passarinho", "Filé de Coxa", "Meio da Asa", "Peito com Osso"];
// Categoria nova (2026-09-21) -- ver Business/Enums/CorteCordeiro.cs (Cabrito testado e
// descartado, sem produto real em nenhuma fonte do scraper).
const EnumCordeiro = ["Costela de Cordeiro", "Pernil de Cordeiro", "Paleta de Cordeiro", "Carré de Cordeiro"];

// Ordem de EXIBIÇÃO dos checkboxes (mais popular em churrasco -> mais nicho), separada da ordem
// de ARMAZENAMENTO acima -- cada número aqui é o ÍNDICE ORIGINAL no array Enum* (== ordinal do
// enum C#), só a ordem de renderização muda. Isso existe porque o valor do checkbox precisa
// continuar sendo o ordinal certo (ver renderizarOpcoes) -- não dá pra só reordenar o array Enum*
// direto, senão o índice de cada nome mudaria e desalinharia com o que já está salvo no banco.
const OrdemExibicaoBovino = [0, 3, 1, 2, 5, 4, 9, 8, 10, 7, 12, 13, 14, 6, 15, 16, 11, 17, 18, 19];
// Ajuste de ingredientes (2026-09-21): Papada Suína (índice 12) e Sassami (índice 8) saíram da
// ordem de exibição -- enum C# mantido intacto (nunca remover/reordenar), só some da tela.
const OrdemExibicaoSuino = [0, 4, 2, 7, 1, 3, 8, 5, 6, 9, 11, 10];
// Card #60 (2026-09-22): Frango Inteiro (índice 7) e Frango a Passarinho (índice 9) são variações
// de "ave inteira" e precisam ficar ADJACENTES (regra de agrupar famílias de item, ver card #60) --
// antes ficavam separados (posições 5 e 9 na exibição).
const OrdemExibicaoFrango = [0, 1, 2, 3, 7, 9, 4, 5, 6, 11, 10, 12];
const EnumPetisco = ["Pão de Alho", "Coraçãozinho", "Salsichão", "Linguiça", "Farofa", "Pão", "Queijo Coalho", "Maionese", "Vinagrete", "Batata Assada", "Abacaxi Assado", "Sal Grosso", "Arroz", "Linguiça Calabresa", "Linguiça Toscana", "Linguiça Suína", "Linguiça Cuiabana", "Pão de Queijo", "Milho Assado", "Torresmo", "Mandioca", "Provolone", "Coxinha", "Banana Assada", "Kibe", "Bolinho de Aipim", "Pimenta Biquinho", "Alho Frito", "Bacon", "Batata Frita", "Anéis de Cebola", "Polenta Frita", "Cebola Assada", "Pimentão Assado", "Croquete", "Bolinho de Queijo", "Bolinho de Bacalhau", "Maionese de Batata"];
const EnumBebida = ["Cerveja", "Água", "Refrigerante", "Suco", "Vinho", "Água de Coco", "Isotônico", "Energético", "Cerveja Sem Álcool", "Chá Gelado", "Ice", "Água com Gás"];
// Card #60 (2026-09-22): famílias adjacentes -- Cerveja+Cerveja Sem Álcool+Ice (bebidas
// alcoólicas/prontas), Água+Água com Gás+Água de Coco (hidratação), Refrigerante+Chá Gelado
// (não-alcoólicos gelados) -- resto por popularidade em churrasco.
const OrdemExibicaoBebida = [0, 8, 10, 1, 11, 5, 2, 9, 3, 4, 6, 7];
const EnumOutros = ["Gelo", "Copo Descartável", "Prato Descartável", "Guardanapo", "Papel Alumínio", "Palito de Churrasco", "Álcool", "Fósforo/Isqueiro", "Saco de Lixo", "Toalha de Papel"];
const EnumMolho = ["Molho Barbecue", "Molho Chimichurri", "Vinagrete", "Maionese", "Molho de Alho", "Molho de Pimenta", "Ketchup", "Mostarda", "Maionese Verde", "Mostarda e Mel"];
// Card #60 (2026-09-22): famílias adjacentes -- Maionese+Maionese Verde, Mostarda+Mostarda e Mel,
// Molho de Alho+Molho de Pimenta -- resto por popularidade em churrasco (Vinagrete/Barbecue/
// Chimichurri são os mais clássicos, Ketchup mais mainstream/kids).
const OrdemExibicaoMolho = [2, 0, 1, 3, 8, 6, 7, 9, 4, 5];
const EnumTempero = ["Sal Grosso", "Pimenta do Reino", "Pimenta Biquinho", "Alho Frito", "Páprica", "Alecrim", "Orégano", "Cominho", "Alho Picado", "Tempero Pronto para Carne", "Molho Inglês", "Limão", "Tempero Verde", "Sal de Parrilla", "Azeite de Oliva"];
// Cominho (índice 7) saiu da ordem de exibição (ajuste de ingredientes, 2026-09-21) -- enum C#
// mantido intacto (nunca remover/reordenar), só some da tela.
//
// Card #60 (2026-09-22): famílias adjacentes -- Sal Grosso+Sal de Parrilla (sal), Alho
// Picado+Alho Frito, Limão+Azeite de Oliva (finalizadores líquidos), Tempero Pronto para
// Carne+Tempero Verde (temperos prontos), Alecrim+Orégano (ervas) -- resto por popularidade.
const OrdemExibicaoTempero = [0, 13, 8, 3, 11, 14, 1, 2, 9, 12, 10, 4, 5, 6];

// "Sal Grosso" (índice 11), Maionese/Vinagrete (7/8) e Pimenta Biquinho/Alho Frito (26/27)
// deixaram de ser exibidos aqui -- migraram pra Molho/Tempero (card #59). Bolinho de Bacalhau
// (36) foi retirado da tela (ajuste de ingredientes, 2026-09-21). Todos os índices continuam
// existindo no enum C# (Business/Enums/Petisco.cs), só somem da tela.
//
// Card #60 (2026-09-22): ordem final por popularidade em churrasco + famílias de item adjacentes
// (Linguiça+variações; Batata Assada+Frita; Cebola Assada+Anéis de Cebola; Bolinho de
// Aipim+Queijo) -- ver critério completo no card do Trello.
const OrdemExibicaoPetisco = [0, 3, 13, 14, 16, 15, 1, 2, 6, 21, 19, 28, 4, 12, 9, 29, 20, 10, 23, 18, 32, 30, 33, 31, 22, 24, 34, 25, 35, 17, 5, 37];

// Fecha qualquer modal ao clicar fora dele (no fundo escurecido), sem precisar
// clicar no X ou no botão de fechar. Usa a função de fechamento própria de cada
// modal (em vez de só remover a classe) pra também limpar o estado de cada uma
// (ex: churrascoParaDeletarId), igual clicar no X faria.
const FECHAR_MODAL_POR_ID = {
    'details-modal': () => closeModal(),
    'export-modal': () => fecharExportacao(),
    'confirm-modal': () => fecharConfirmacao(),
    'confirm-remover-item-modal': () => fecharRemoverItem(),
    'forgot-password-modal': () => fecharEsqueciSenha(),
    'logout-modal': () => fecharConfirmacaoLogout(),
    'delete-account-modal': () => fecharExclusaoConta(),
    'feedback-modal': () => fecharFeedback(),
    'feedback-obrigado-modal': () => fecharObrigadoFeedback()
};

document.addEventListener('click', (event) => {
    if (!event.target.classList.contains('modal') || !event.target.classList.contains('active')) return;
    const fechar = FECHAR_MODAL_POR_ID[event.target.id];
    if (fechar) fechar();
    else event.target.classList.remove('active');
});

document.addEventListener('DOMContentLoaded', () => {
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

    // Bug achado pelo dono (2026-09-22): no mobile, apertar "Ir" no teclado (equivale a Enter) em
    // qualquer campo do formulário (ex: número de convidados) enviava o churrasco na hora, sem dar
    // chance de selecionar cortes/petiscos -- comportamento padrão de formulário HTML é submeter no
    // Enter de um input. O esperado é só fechar o teclado (blur), deixando o envio de verdade só
    // pro clique no botão. Exclui BUTTON de propósito -- Enter/Espaço com o próprio botão de
    // enviar focado precisa continuar funcionando (acessibilidade via teclado).
    const churrascoForm = document.getElementById('churrasco-form');
    if (churrascoForm) {
        churrascoForm.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' || event.target.tagName === 'BUTTON' || event.target.tagName === 'TEXTAREA') return;
            event.preventDefault();
            event.target.blur();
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

    atualizarCheckboxTema(savedTheme === 'light');

    checkAuth();
});

// `ordemExibicao` (opcional) é uma lista dos ÍNDICES ORIGINAIS de opcoesArray, na ordem em que
// devem aparecer na tela -- permite reordenar a exibição (mais popular primeiro) sem mudar o
// `value` que cada checkbox manda pro backend (que precisa continuar sendo o índice ORIGINAL,
// já que é isso que vira o ordinal do enum C# do lado do servidor). Sem esse parâmetro, mantém o
// comportamento de sempre (exibe na mesma ordem do array, index == posição).
function renderizarOpcoes(containerId, opcoesArray, prefixo, ordemExibicao) {
    const container = document.getElementById(containerId);
    const indices = ordemExibicao || opcoesArray.map((_, i) => i);
    container.innerHTML = indices.map(index => `
        <label class="md-checkbox">
            <input type="checkbox" name="chk_${prefixo}" value="${index}">
            <span class="checkmark"></span>
            ${opcoesArray[index]}
        </label>
    `).join('');
}

// Bug achado pelo dono (2026-09-22): valor.toFixed(2) sozinho (usado espalhado pelo arquivo até
// aqui) NUNCA teve separador de milhar, e em churrascos grandes o valor virava algo como
// "136649.36" (nem separador de milhar, nem vírgula decimal brasileira) -- em alguns lugares um
// .replace('.', ',') coberia só a vírgula decimal, mas continuava sem o separador de milhar
// ("136649,36"). toLocaleString('pt-BR', ...) já fazia isso certo em UM lugar (dashboard, stat
// card animado) -- esse helper generaliza esse jeito certo pro resto do arquivo.
function formatarMoeda(valor) {
    return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// "kg" é a única unidade fracionária de verdade (1,5kg de picanha faz sentido). O resto
// (pacotes, sacos, potes, unidades) é sempre contado em número inteiro -- "4,0 pacotes" ou
// "2,0 sacos" não faz sentido pra quem vai comprar. Não mexe no separador decimal (ponto/vírgula)
// -- cada tela já formata isso do jeito dela, só a quantidade de casas decimais muda aqui.
function formatarQuantidade(quantidade, unidadeMedida) {
    const casasDecimais = unidadeMedida === 'kg' ? 1 : 0;
    return quantidade.toFixed(casasDecimais);
}

// O backend manda a unidade no singular ("pacote", "pote", "saco de 5kg") -- pluraliza aqui na
// exibição conforme a quantidade (1 pote / 2 potes), já que só a tela sabe o número. "kg" nunca
// pluraliza. Pra unidades compostas ("saco de 5kg") só a primeira palavra pluraliza (vira "sacos
// de 5kg", nunca "saco de 5kgs"). Normaliza pro singular antes de decidir (em vez de só acrescentar
// "s" sempre que quantidade > 1) porque churrascos salvos antes desse fix guardaram a unidade já no
// plural ("potes", "unidades") -- sem essa normalização virava "potess" pra quantidade > 1.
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
    return Array.from(checkboxes).map(cb => parseInt(cb.value));
}

// ---- NAVEGAÇÃO E VIEWS ----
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

function navigate(sectionId) {
    console.log(`[navigate] navigating to section: ${sectionId}`);
    const target = document.getElementById(sectionId);
    if (!target) {
        console.warn(`[navigate] section element not found: ${sectionId}`);
        // Se a seção home-section não existir (cache antigo), direciona para a calculadora
        if (sectionId === 'home-section') {
            console.log(`[navigate] home-section not found, falling back to calculator-section`);
            navigate('calculator-section');
        }
        return;
    }
    
    document.querySelectorAll('.content-section').forEach(s => s.classList.remove('active'));
    target.classList.add('active');

    const mainContent = document.querySelector('.main-content');
    if (mainContent) {
        mainContent.scrollTop = 0;
        // Fallback para mobile/Safari e transições de layout
        setTimeout(() => {
            mainContent.scrollTop = 0;
        }, 50);
    }
    
    document.querySelectorAll('.drawer-item').forEach(item => {
        item.classList.remove('active');
        const clickAttr = item.getAttribute('onclick');
        if (clickAttr && clickAttr.includes(sectionId)) {
            item.classList.add('active');
        }
    });

    const drawer = document.getElementById('nav-drawer');
    if (drawer && drawer.classList.contains('open')) {
        toggleDrawer();
    }
}

function toggleDrawer() {
    const drawer = document.getElementById('nav-drawer');
    const overlay = document.getElementById('drawer-overlay');
    drawer.classList.toggle('open');
    overlay.classList.toggle('active');
}

// ---- CRUD CHURRASCO ----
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
            return;
        }
        
        const data = await res.json();
        churrascosCarregados = data;
        
        atualizarDashboardHome(data);
        
        if (data.length === 0) {
            listEl.innerHTML = '<div class="empty-state">Nenhum evento encontrado.<br>Crie sua primeira lista no menu!</div>';
            return;
        }

        listEl.innerHTML = data.map(churras => {
            const dataCriacao = churras.dataCriacao ? new Date(churras.dataCriacao).toLocaleDateString('pt-BR') : 'Data Indefinida';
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
                                    <span class="material-symbols-outlined">payments</span> R$ ${formatarMoeda(churras.valorTotal)}
                                </span>
                            </div>
                        </div>
                    </div>
                    <div class="history-actions">
                        <button type="button" class="icon-btn view-btn" onclick='abrirDetalhes(${escapeHtml(JSON.stringify(churras))})' title="Ver Lista">
                            <span class="material-symbols-outlined">visibility</span>
                        </button>
                        <button type="button" class="icon-btn checklist-btn" onclick='abrirChecklist(${escapeHtml(JSON.stringify(churras))})' title="Checklist de Compras">
                            <span class="material-symbols-outlined">check_circle</span>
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

    } catch (err) {
        listEl.innerHTML = '<div class="empty-state">Erro ao carregar histórico.</div>';
        atualizarDashboardHome([]);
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

function atualizarProximoEvento(data) {
    const container = document.getElementById('home-proximo-evento');
    if (!container) return;

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const futuros = data
        .filter(c => c.dataEvento)
        .map(c => ({ churras: c, data: new Date(c.dataEvento + 'T00:00:00') }))
        .filter(item => item.data >= hoje)
        .sort((a, b) => a.data - b.data);

    if (futuros.length === 0) {
        container.style.display = 'none';
        return;
    }

    const proximo = futuros[0];
    const diffDias = Math.round((proximo.data - hoje) / (1000 * 60 * 60 * 24));
    let quando;
    if (diffDias === 0) quando = 'É hoje!';
    else if (diffDias === 1) quando = 'É amanhã!';
    else quando = `Daqui a ${diffDias} dias`;

    document.getElementById('proximo-evento-nome').textContent = proximo.churras.nomeEvento;
    document.getElementById('proximo-evento-quando').textContent =
        `${quando} — ${proximo.data.toLocaleDateString('pt-BR')}`;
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

// Busca a lista de dicas (gerenciada pelo Super Admin no painel) e sorteia uma
// aleatoriamente. Roda a cada login/carregamento da home, então muda a cada acesso —
// não é mais uma dica fixa por dia.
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

function atualizarDashboardHome(data) {
    const totalChurras = data.length;
    const totalCost = data.reduce((acc, c) => acc + (c.valorTotal || 0), 0);
    const totalMeat = data.reduce((acc, c) => acc + (c.totalCarneKg || 0), 0);

    animarNumero(document.getElementById('stat-total-churras'), totalChurras, v => Math.round(v).toString());
    animarNumero(document.getElementById('stat-total-cost'), totalCost,
        v => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    animarNumero(document.getElementById('stat-total-meat'), totalMeat,
        v => `${v.toFixed(1).replace('.', ',')} kg`);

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
        const dataCriacao = churras.dataCriacao ? new Date(churras.dataCriacao).toLocaleDateString('pt-BR') : 'Data Indefinida';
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
                    <span class="activity-cost">R$ ${formatarMoeda(churras.valorTotal)}</span>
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

    const trackVazio = getComputedStyle(document.body).getPropertyValue('--slider-track-bg').trim() || 'rgba(255,255,255,0.12)';
    const corPrimaria = getComputedStyle(document.body).getPropertyValue('--md-sys-color-primary').trim() || '#FF4E00';
    input.style.background = `linear-gradient(to right, ${corPrimaria} ${pct}%, ${trackVazio} ${pct}%)`;
}

async function criarChurrasco(e) {
    e.preventDefault();
    
    const payload = {
        nomeEvento: document.getElementById('nomeEvento').value,
        dataEvento: document.getElementById('dataEvento').value || null,
        localEvento: document.getElementById('localEvento').value || null,
        horarioEvento: document.getElementById('horarioEvento').value || null,
        convidados: {
            homens: parseInt(document.getElementById('qtdHomens').value) || 0,
            mulheres: parseInt(document.getElementById('qtdMulheres').value) || 0,
            criancas: parseInt(document.getElementById('qtdCriancas').value) || 0,
            adultosSemAlcool: parseInt(document.getElementById('qtdAdultosSemAlcool').value) || 0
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
            margemExtra: Math.min(100, Math.max(0, parseFloat(document.getElementById('margemExtra').value) || 0))
        }
    };

    const btn = document.getElementById('btn-submit-churras');

    const totalPessoas = payload.convidados.homens + payload.convidados.mulheres + payload.convidados.criancas + payload.convidados.adultosSemAlcool;
    if (totalPessoas === 0) {
        showToast("Por favor, informe a quantidade de convidados.", "error");
        return;
    }
    if (totalPessoas > 1000) {
        showToast("A quantidade máxima permitida é de 1.000 convidados.", "error");
        return;
    }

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
            cancelarEdicao();
            carregarHistorico();
            abrirDetalhes(churras);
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
        const icon = churrascoEditandoId ? 'update' : 'check_circle';
        const text = churrascoEditandoId ? 'Atualizar Evento' : 'Calcular & Salvar';
        btn.innerHTML = `<span class="material-symbols-outlined">${icon}</span> ${text}`;
    }
}

function editarChurrasco(id) {
    const churras = churrascosCarregados.find(c => c.id === id);
    if (!churras) return;

    navigate('calculator-section');

    // Atualizar UI do menu lateral manualmente para refletir a navegação
    document.querySelectorAll('.drawer-item').forEach(i => i.classList.remove('active'));
    document.querySelector('.drawer-item[onclick="navigate(\'calculator-section\')"]').classList.add('active');

    churrascoEditandoId = churras.id;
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
    if (churras.horarioEvento) {
        horaEl.type = 'time';
        horaEl.value = churras.horarioEvento;
    } else {
        horaEl.type = 'text';
        horaEl.value = '';
    }

    document.getElementById('qtdHomens').value = churras.convidados.homens || '';
    document.getElementById('qtdMulheres').value = churras.convidados.mulheres || '';
    document.getElementById('qtdCriancas').value = churras.convidados.criancas || '';
    document.getElementById('qtdAdultosSemAlcool').value = churras.convidados.adultosSemAlcool || '';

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

    document.getElementById('calcCarvao').checked = churras.configuracao.calcularCarvao;
    const margemInput = document.getElementById('margemExtra');
    margemInput.value = churras.configuracao.margemExtra || 0;
    atualizarMargemExtra(margemInput);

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
    const horarioInput = document.getElementById('horarioEvento');
    if (horarioInput) {
        horarioInput.value = '';
        horarioInput.type = 'text';
    }
    document.getElementById('churrasco-form').reset();
    document.getElementById('dataEvento').type = 'text';
    atualizarMargemExtra(document.getElementById('margemExtra'));
    const btn = document.getElementById('btn-submit-churras');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined">check_circle</span> Calcular & Salvar';
    document.getElementById('btn-cancelar-edicao').style.display = 'none';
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

// Excluir um churrasco inteiro é uma das 2 ações consideradas importantes o bastante pra ter
// "Desfazer" (pedido do dono) -- perder todo o histórico/cálculo de um evento por engano dói
// mais que perder um item avulso. A exclusão de verdade no servidor só acontece se a pessoa
// deixar o toast expirar sem clicar em "Desfazer" (ver showUndoToast).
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
            // Desfazer -- nunca chegou a chamar a API, só reexibe o card escondido.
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

// ---- MODAL DETALHES ----
function abrirDetalhes(churras) {
    churrascoExibindoModal = churras;
    incluirCriancasDivisao = false;
    mostrarDivisaoBebidaAlcoolica = false;
    
    document.getElementById('modal-title').innerText = churras.nomeEvento;
    
    let html = `
        <div style="margin-bottom: 24px; color: var(--md-sys-color-secondary-text); font-size: 14px;">
            <div style="margin-bottom: 8px;">
                <span class="material-symbols-outlined" style="vertical-align: middle; font-size: 18px;">event</span> 
                ${churras.dataEvento ? new Date(churras.dataEvento + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data não informada'} 
                -  ${churras.horarioEvento ? escapeHtml(churras.horarioEvento) + 'h' : 'Horário não informado'}
            </div>
            <div style="margin-bottom: 8px;">
                <span class="material-symbols-outlined" style="vertical-align: middle; font-size: 18px;">location_on</span> 
                ${churras.localEvento ? escapeHtml(churras.localEvento) : 'Não Definido'}
            </div>
            <div>
                <span class="material-symbols-outlined" style="vertical-align: middle; font-size: 18px;">group</span>
                ${[
                    churras.convidados.homens > 0 ? `${churras.convidados.homens} Homens` : null,
                    churras.convidados.mulheres > 0 ? `${churras.convidados.mulheres} Mulheres` : null,
                    churras.convidados.criancas > 0 ? `${churras.convidados.criancas} Crianças` : null,
                    churras.convidados.adultosSemAlcool > 0 ? `${churras.convidados.adultosSemAlcool} não bebem álcool` : null
                ].filter(Boolean).join(', ')}
            </div>
        </div>
        <h3 style="margin-bottom: 16px;">Lista de Compras</h3>
        <div id="modal-itens-lista"></div>
        <div class="modal-totais-fixos">
            <div class="total-row">
                <span>Total Estimado</span>
                <span id="modal-total-estimado">R$ 0,00</span>
            </div>
            <div class="per-person-row">
                <div class="per-person-left">
                    <span>Por Pessoa</span>
                    ${churras.convidados.criancas > 0 ? `
                    <button type="button" class="child-toggle-btn" id="child-split-toggle" onclick="toggleChildrenInSplit()" data-tooltip="Incluir crianças na conta">
                        <span class="material-symbols-outlined">family_restroom</span>
                    </button>
                    ` : ''}
                </div>
                <button type="button" id="modal-per-person-value" onclick="toggleDivisaoBebidaAlcoolica()">R$ 0,00</button>
            </div>
            <div id="modal-per-person-detalhe" class="per-person-detalhe" style="display: none;"></div>
        </div>
    `;

    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('details-modal').classList.add('active');

    renderizarListaComprasDetalhes();
}

// Reaproveitada pela renderização inicial (abrirDetalhes) e depois de ajustar o preço de um item
// (confirmarAjustarPreco) -- recalcula Total Estimado e Total por Pessoa a partir de
// churrascoExibindoModal.listaDeCompras, sem precisar buscar o churrasco de novo na API. Não
// chama abrirDetalhes() de novo pra não resetar o toggle "incluir crianças na divisão".
function renderizarListaComprasDetalhes() {
    const churras = churrascoExibindoModal;
    if (!churras) return;

    const container = document.getElementById('modal-itens-lista');
    if (container) {
        container.innerHTML = churras.listaDeCompras.map(item => `
            <div class="item-row">
                <span class="item-row-nome">${item.nome} <b>(${formatarQuantidade(item.quantidade, item.unidadeMedida)} ${formatarUnidade(item.quantidade, item.unidadeMedida)})</b></span>
                <span>R$ ${formatarMoeda(item.valorAproximado)}</span>
                <button type="button" class="icon-btn item-preco-editar-btn${item.ajustadoPeloUsuario ? ' item-preco-editar-btn-ajustado' : ''}"
                    title="${item.ajustadoPeloUsuario ? 'Preço ajustado por você -- clique pra mudar de novo' : 'Ajustar preço'}"
                    onclick="abrirAjustarPreco('${item.id}', '${escapeAttr(item.nome)}', ${item.valorAproximado})">
                    <span class="material-symbols-outlined">edit</span>
                </button>
            </div>
        `).join('');
    }

    // Resultado.ValorTotal no backend é uma propriedade calculada a partir da lista -- espelha
    // isso aqui no cliente pra não precisar buscar o churrasco de novo só pra atualizar o total.
    churras.valorTotal = churras.listaDeCompras.reduce((soma, item) => soma + item.valorAproximado, 0);
    const totalEl = document.getElementById('modal-total-estimado');
    if (totalEl) totalEl.textContent = `R$ ${formatarMoeda(churras.valorTotal)}`;

    atualizarValorDivisaoPessoa();
}

// ---- AJUSTAR PREÇO DE UM ITEM (card #22) ----
// Por churrasco, só pro dono do evento -- não mexe no preço de referência do sistema (isso é o
// ajuste manual do admin, PrecoProduto.AjustadoManualmente). Ao salvar, Total Estimado e Total
// por Pessoa recalculam na hora (renderizarListaComprasDetalhes), sem precisar salvar/recarregar
// a tela -- pedido explícito do dono.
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

    // 0 é um valor válido de propósito (a pessoa já tem o item em casa, não precisa comprar) --
    // só bloqueia vazio/não-numérico/negativo, nunca zero.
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

        const item = churrascoExibindoModal?.listaDeCompras?.find(i => i.id === itemId);
        if (item) {
            item.valorAproximado = novoValor;
            item.ajustadoPeloUsuario = true;
        }
        renderizarListaComprasDetalhes();

        // Ajustar preço também pode ser aberto a partir do Checklist (pedido do dono -- é lá que
        // a pessoa realmente está no mercado conferindo preço) -- é uma tela diferente com sua
        // própria cópia do churrasco (churrascoChecklistAtual), então precisa atualizar ela
        // também. Atualização pontual da linha (não a lista inteira), mesmo cuidado de
        // aplicarEstiloItemComprado, pra não perder o scroll/estado da tela.
        const itemChecklist = churrascoChecklistAtual?.listaDeCompras?.find(i => i.id === itemId);
        if (itemChecklist) {
            itemChecklist.valorAproximado = novoValor;
            itemChecklist.ajustadoPeloUsuario = true;
            atualizarLinhaChecklistPreco(itemId, novoValor, true);
        }

        // Recarrega a tela de Meu Histórico em segundo plano (achado pelo dono: ajustar o preço
        // e depois abrir o mesmo churrasco de novo por lá mostrava o valor ANTIGO). O motivo é
        // que o botão "Ver Lista" de cada card carrega o churrasco inteiro num JSON.stringify já
        // "gravado" no atributo onclick no momento em que a lista foi renderizada -- só mutar o
        // objeto em memória (como fazíamos antes aqui) não muda esse texto já impresso no HTML,
        // só recarregar a lista de verdade resolve. Não precisa esperar (nem travar o toast de
        // sucesso por causa disso) -- roda por trás enquanto a pessoa ainda está no modal/checklist.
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

// ---- CHECKLIST DE COMPRAS (card #25) ----
// Tela própria (não mais dentro do modal de detalhes -- ficava poluído), aberta pelo botão
// "Checklist" do modal. Marca/desmarca fica salvo no banco (não só na tela) pra não perder o
// progresso se a pessoa fechar o app no meio das compras no mercado.
// Ordem tem que bater EXATAMENTE com o ordinal do enum CategoriaItem (C#) -- item.categoria
// vem como número (0=Bovino,1=Frango,2=Suino,3=Petisco,4=Outros,5=Bebida,6=Molho,7=Tempero,
// 8=Cordeiro) e
// indexa esse array direto. Nunca reordenar, só adicionar no final se um dia entrar categoria nova.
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

// Reaproveitada tanto no texto do checklist quanto na exportação da lista de compras do
// evento (pedido do dono: a lista vinha numa ordem "crua" do banco, sem nenhum critério --
// confuso pra usar no mercado). Agrupa pela mesma ordem de categoria do checklist (bate com a
// organização típica de supermercado: seção de carne, depois petiscos, depois bebida...) e
// ordena por nome dentro de cada grupo, pra ficar fácil de escanear a lista rápido.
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

function abrirChecklist(churras) {
    churrascoChecklistAtual = churras;
    document.getElementById('checklist-titulo').innerText = churras.nomeEvento;
    renderizarChecklist();
    navigate('checklist-section');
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
            html += `
                <div class="item-row${item.comprado ? ' item-comprado' : ''}" data-item-id="${item.id}">
                    <input type="checkbox" class="item-row-checkbox" id="item-comprado-${item.id}"
                        ${item.comprado ? 'checked' : ''} onchange="alternarItemComprado('${item.id}', this.checked)">
                    <span class="item-row-nome">${item.nome} <b>(${formatarQuantidade(item.quantidade, item.unidadeMedida)} ${formatarUnidade(item.quantidade, item.unidadeMedida)})</b></span>
                    <span id="checklist-item-preco-${item.id}">R$ ${formatarMoeda(item.valorAproximado)}</span>
                    <button type="button" class="icon-btn item-preco-editar-btn${item.ajustadoPeloUsuario ? ' item-preco-editar-btn-ajustado' : ''}"
                        id="checklist-item-editar-btn-${item.id}"
                        title="${item.ajustadoPeloUsuario ? 'Preço ajustado por você -- clique pra mudar de novo' : 'Ajustar preço'}"
                        onclick="abrirAjustarPreco('${item.id}', '${escapeAttr(item.nome)}', ${item.valorAproximado})">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button type="button" class="icon-btn checklist-remover-btn" title="Remover item"
                        onclick="abrirRemoverItem('${item.id}', '${escapeAttr(item.nome)}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            `;
        });
    });

    container.innerHTML = html;
    atualizarChecklistResumo();
}

// Mesmo problema do card #22 (ver comentário em confirmarAjustarPreco) vale pra marcar
// comprado/remover item também: o botão "Ver Lista"/"Checklist" de cada card do Histórico tem o
// churrasco inteiro "gravado" no onclick no momento em que a lista foi renderizada -- sem
// recarregar de novo, reabrir o mesmo churrasco por lá mostraria itens já removidos, ou
// desmarcaria itens que a pessoa já tinha marcado como comprado. Com debounce (1,5s) só pra
// marcar/desmarcar -- é a ação que mais se repete rápido (marcando vários itens seguidos no
// mercado), as outras (remover, marcar tudo, ajustar preço) já são cliques isolados.
let timerRecarregarHistorico = null;
function agendarRecarregarHistorico() {
    clearTimeout(timerRecarregarHistorico);
    timerRecarregarHistorico = setTimeout(() => carregarHistorico(), 1500);
}

async function alternarItemComprado(itemId, comprado) {
    const item = churrascoChecklistAtual?.listaDeCompras?.find(i => i.id === itemId);
    if (!item) return;

    item.comprado = comprado;
    aplicarEstiloItemComprado(itemId, comprado);
    atualizarChecklistResumo();

    try {
        const res = await fetch(`/api/churrasco/item/${itemId}/comprado`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${currentToken}` },
            body: JSON.stringify({ comprado })
        });
        if (!res.ok) throw new Error('Falha ao salvar');
        agendarRecarregarHistorico();
    } catch (e) {
        // Reverte visual -- sem isso o item pareceria marcado na tela mas não estaria salvo,
        // e a pessoa perderia esse progresso ao fechar o app.
        item.comprado = !comprado;
        aplicarEstiloItemComprado(itemId, !comprado);
        atualizarChecklistResumo();
        showToast('Não consegui salvar. Tente marcar de novo.', 'error');
    }
}

// Botão único que marca ou desmarca TODOS os itens de uma vez -- alterna baseado no estado atual
// (se já estiver tudo marcado, desmarca tudo; senão, marca tudo). Reverte só os itens cujo PATCH
// falhou de verdade, mantendo os que salvaram certo.
async function alternarTodosItens() {
    const churras = churrascoChecklistAtual;
    const itens = churras?.listaDeCompras || [];
    if (itens.length === 0) return;

    const novoEstado = !itens.every(i => i.comprado);
    const estadoAnterior = itens.map(i => i.comprado);

    itens.forEach(i => { i.comprado = novoEstado; });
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
            if (!resultados[indice]) item.comprado = estadoAnterior[indice];
        });
        renderizarChecklist();
        showToast(
            falhas === 1 ? '1 item não foi salvo. Tente marcar de novo.' : `${falhas} itens não foram salvos. Tente marcar de novo.`,
            'error'
        );
    }
    agendarRecarregarHistorico();
}

// Exportar checklist (separa o que já foi comprado do que ainda falta, pra colar no grupo do
// WhatsApp e todo mundo saber de relance o que falta comprar) -- reaproveita o mesmo
// #export-modal/#export-textarea do "Exportar" do modal de detalhes (Copiar/Whatsapp/Imagem/PDF
// já funcionam sozinhos, sem mudar nada, porque só leem o texto que a gente põe na textarea).
function abrirExportacaoChecklist() {
    const churras = churrascoChecklistAtual;
    const itens = churras?.listaDeCompras || [];
    if (!churras || itens.length === 0) return;

    // Mesmo agrupamento por categoria + ordem alfabética usado na exportação da lista do
    // evento (ordenarItensPorCategoria) -- achatado numa única ordem antes de separar em
    // comprado/faltando.
    const itensOrdenados = ordenarItensPorCategoria(itens);

    const comprados = itensOrdenados.filter(i => i.comprado);
    const faltando = itensOrdenados.filter(i => !i.comprado);

    const formatarLinhaItem = item => {
        const uni = formatarUnidade(item.quantidade, item.unidadeMedida);
        const qtd = formatarQuantidade(item.quantidade, item.unidadeMedida).replace('.', ',');
        return `- ${item.nome} (${qtd}${uni === 'kg' ? 'kg' : ' ' + uni}) : R$ ${formatarMoeda(item.valorAproximado)}`;
    };

    const totalEstimado = itens.reduce((soma, i) => soma + i.valorAproximado, 0);
    const totalComprado = comprados.reduce((soma, i) => soma + i.valorAproximado, 0);
    const totalFalta = totalEstimado - totalComprado;

    let texto = `🛒 ${churras.nomeEvento} — Lista de Compras 🛒\n\n`;

    if (faltando.length > 0) {
        texto += `🔲 FALTA COMPRAR (${faltando.length}):\n`;
        texto += faltando.map(formatarLinhaItem).join('\n') + '\n\n';
    } else {
        texto += `🎉 Já foi comprado tudo! 🎉\n\n`;
    }

    if (comprados.length > 0) {
        texto += `✅ JÁ COMPRADO (${comprados.length}):\n`;
        texto += comprados.map(formatarLinhaItem).join('\n') + '\n\n';
    }

    texto += `💰 Total estimado: R$ ${formatarMoeda(totalEstimado)}\n`;
    texto += `✅ Já gasto: R$ ${formatarMoeda(totalComprado)}\n`;
    texto += `🔲 Falta gastar: R$ ${formatarMoeda(totalFalta)}`;

    document.getElementById('export-modal-titulo').textContent = 'Exportar Checklist';
    document.getElementById('export-modal-descricao').textContent = 'Copie o texto abaixo para mandar no grupo do WhatsApp:';
    document.getElementById('export-textarea').value = texto;
    document.getElementById('export-modal').classList.add('active');
}

// Checkbox no cabeçalho de cada categoria (exceto Outros) marca/desmarca de uma vez só todos
// os itens daquele grupo -- mesmo padrão de reversão parcial do "Marcar tudo" geral, mas
// filtrado só pros itens da categoria clicada.
async function alternarGrupoInteiro(categoriaClasse, marcar) {
    const churras = churrascoChecklistAtual;
    const itens = (churras?.listaDeCompras || []).filter(item => {
        const categoria = CHECKLIST_CATEGORIAS[item.categoria] ?? CHECKLIST_CATEGORIAS.find(c => c.classe === 'outros');
        return categoria.classe === categoriaClasse;
    });
    if (itens.length === 0) return;

    const estadoAnterior = itens.map(i => i.comprado);
    itens.forEach(i => { i.comprado = marcar; });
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
            if (!resultados[indice]) item.comprado = estadoAnterior[indice];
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

// Atualização pontual da linha do checklist depois de ajustar o preço (card #22) -- mesmo
// cuidado de aplicarEstiloItemComprado logo acima, não re-renderiza a lista inteira. Reescreve o
// onclick do botão com o valor novo -- sem isso, clicar em "ajustar" de novo sem recarregar a
// tela reabriria o modal pré-preenchido com o valor ANTIGO (o onclick foi montado na renderização
// original, com o valorAtual daquele momento).
function atualizarLinhaChecklistPreco(itemId, novoValor, ajustado) {
    const precoEl = document.getElementById(`checklist-item-preco-${itemId}`);
    if (precoEl) precoEl.textContent = `R$ ${formatarMoeda(novoValor)}`;

    const btnEl = document.getElementById(`checklist-item-editar-btn-${itemId}`);
    if (btnEl) {
        const nome = churrascoChecklistAtual?.listaDeCompras?.find(i => i.id === itemId)?.nome || '';
        btnEl.classList.toggle('item-preco-editar-btn-ajustado', ajustado);
        btnEl.title = ajustado ? 'Preço ajustado por você -- clique pra mudar de novo' : 'Ajustar preço';
        btnEl.setAttribute('onclick', `abrirAjustarPreco('${itemId}', '${escapeAttr(nome)}', ${novoValor})`);
    }

    atualizarChecklistResumo();
}

// ---- REMOVER ITEM DA CHECKLIST ----
// Diferente de marcar como comprado: aqui o item é excluído de vez (a pessoa desistiu de
// comprar), some da lista e do Total Estimado. Sempre pede confirmação antes.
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

// Segunda (e última) ação com "Desfazer" (pedido do dono) -- item some da tela na hora, mas o
// DELETE de verdade no servidor só é chamado se o toast expirar sem clicar em "Desfazer" (ver
// showUndoToast). Diferente de excluir churrasco, aqui dá pra restaurar o item em memória direto
// (não precisou nem esconder um elemento do DOM -- é só remontar a lista com o item de volta).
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
            // Desfazer -- nunca chegou a chamar a API, só recoloca o item de volta na posição
            // original (pra não embaralhar a ordem da lista).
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

    const itens = churras.listaDeCompras || [];
    const comprados = itens.filter(i => i.comprado);
    const totalEstimado = itens.reduce((soma, i) => soma + i.valorAproximado, 0);
    const totalComprado = comprados.reduce((soma, i) => soma + i.valorAproximado, 0);

    const contador = document.getElementById('checklist-contador');
    if (contador) contador.textContent = itens.length > 0 ? `${comprados.length} de ${itens.length} comprados` : '';

    const barra = document.getElementById('checklist-progress-fill');
    if (barra) barra.style.width = itens.length > 0 ? `${(comprados.length / itens.length) * 100}%` : '0%';

    const estimadoEl = document.getElementById('checklist-total-estimado');
    if (estimadoEl) estimadoEl.textContent = `R$ ${formatarMoeda(totalEstimado)}`;

    const compradoEl = document.getElementById('checklist-total-comprado');
    if (compradoEl) compradoEl.textContent = `R$ ${formatarMoeda(totalComprado)}`;

    const restanteEl = document.getElementById('checklist-total-restante');
    if (restanteEl) restanteEl.textContent = `R$ ${formatarMoeda(totalEstimado - totalComprado)}`;

    const btnMarcarTodos = document.getElementById('btn-marcar-todos');
    if (btnMarcarTodos) {
        btnMarcarTodos.textContent = itens.length > 0 && comprados.length === itens.length ? 'Desmarcar tudo' : 'Marcar tudo';
    }

    // Sincroniza o checkbox de cada categoria com o estado atual dos itens dela -- assim marcar
    // item por item manualmente também reflete no checkbox do grupo (não só quando ele mesmo é
    // usado pra marcar a categoria toda de uma vez).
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

function toggleChildrenInSplit() {
    incluirCriancasDivisao = !incluirCriancasDivisao;
    const btn = document.getElementById('child-split-toggle');
    if (btn) {
        if (incluirCriancasDivisao) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    }
    atualizarValorDivisaoPessoa();
}

// Cerveja/Vinho/Ice são as bebidas alcoólicas hoje (Business/Enums/Bebida.cs) -- Cerveja Sem
// Álcool fica de FORA de propósito (não é alcoólica de verdade, apesar do nome parecido). Se um
// novo tipo alcoólico for adicionado no futuro, incluir o nome aqui também.
const NOMES_BEBIDA_ALCOOLICA = ['Cerveja', 'Vinho', 'Ice'];

// Card #52: quem não bebe não deveria pagar parte do álcool. Premissa simplificada (decisão do
// dono, 2026-09-21): todo Homem+Mulher é considerado "quem bebe", mesma premissa já usada pra
// calcular a QUANTIDADE de Cerveja/Vinho em CalculadoraService.cs -- sem campo novo no
// formulário. `temSeparacao` só fica true quando faz diferença mostrar dois valores (tem álcool
// comprado E existe pelo menos 1 não-bebedor entre os pagantes); nos outros casos os dois valores
// dariam igual, então não faz sentido complicar a UI.
function calcularDivisaoComBebidaAlcoolica(churras, incluirCriancas) {
    const homens = churras.convidados.homens || 0;
    const mulheres = churras.convidados.mulheres || 0;
    const adultosSemAlcool = churras.convidados.adultosSemAlcool || 0;
    const criancas = churras.convidados.criancas || 0;

    const totalBebedores = homens + mulheres;
    const totalPagantes = (homens + mulheres + adultosSemAlcool) + (incluirCriancas ? criancas : 0);

    const valorBebidaAlcoolica = (churras.listaDeCompras || [])
        .filter(item => NOMES_BEBIDA_ALCOOLICA.includes(item.nome))
        .reduce((soma, item) => soma + item.valorAproximado, 0);

    const valorRestante = churras.valorTotal - valorBebidaAlcoolica;
    const valorBaseGeral = totalPagantes > 0 ? valorRestante / totalPagantes : 0;
    const valorUnico = totalPagantes > 0 ? churras.valorTotal / totalPagantes : 0;

    const temSeparacao = valorBebidaAlcoolica > 0 && totalBebedores > 0 && totalBebedores < totalPagantes;
    const valorExtraBebedor = temSeparacao ? valorBebidaAlcoolica / totalBebedores : 0;

    return {
        temSeparacao,
        valorUnico,
        valorQuemBebe: valorBaseGeral + valorExtraBebedor,
        valorQuemNaoBebe: valorBaseGeral
    };
}

function toggleDivisaoBebidaAlcoolica() {
    if (!churrascoExibindoModal) return;
    const divisao = calcularDivisaoComBebidaAlcoolica(churrascoExibindoModal, incluirCriancasDivisao);
    if (!divisao.temSeparacao) return; // nada pra mostrar, ignora o clique
    mostrarDivisaoBebidaAlcoolica = !mostrarDivisaoBebidaAlcoolica;
    atualizarValorDivisaoPessoa();
}

function atualizarValorDivisaoPessoa() {
    if (!churrascoExibindoModal) return;
    const c = churrascoExibindoModal;

    const divisao = calcularDivisaoComBebidaAlcoolica(c, incluirCriancasDivisao);
    const totalPagantes = (c.convidados.homens || 0) + (c.convidados.mulheres || 0) + (c.convidados.adultosSemAlcool || 0) + (incluirCriancasDivisao ? (c.convidados.criancas || 0) : 0);

    const valueEl = document.getElementById('modal-per-person-value');
    const detalheEl = document.getElementById('modal-per-person-detalhe');
    const temSeparacaoAtiva = totalPagantes > 0 && divisao.temSeparacao;

    if (valueEl) {
        valueEl.classList.toggle('clickable', temSeparacaoAtiva);
        if (temSeparacaoAtiva) {
            valueEl.setAttribute('data-tooltip', 'Ver divisão por bebida alcoólica');
            valueEl.innerHTML = `R$ ${formatarMoeda(divisao.valorUnico)} <span class="per-person-media-tag">média <span class="material-symbols-outlined per-person-chevron">chevron_right</span></span>`;
        } else if (totalPagantes > 0) {
            valueEl.removeAttribute('data-tooltip');
            valueEl.innerText = `R$ ${formatarMoeda(divisao.valorUnico)}`;
        } else {
            valueEl.removeAttribute('data-tooltip');
            valueEl.innerText = `R$ 0,00`;
        }
    }

    if (valueEl && detalheEl) {
        const mostrar = temSeparacaoAtiva && mostrarDivisaoBebidaAlcoolica;
        valueEl.classList.toggle('active', mostrar);
        detalheEl.style.display = mostrar ? 'flex' : 'none';
        if (mostrar) {
            detalheEl.innerHTML = `
                <span class="bebe"><span class="material-symbols-outlined">local_bar</span>quem bebe: R$ ${formatarMoeda(divisao.valorQuemBebe)}</span>
                <span>não bebe: R$ ${formatarMoeda(divisao.valorQuemNaoBebe)}</span>
            `;
        }
    }
}

function closeModal() {
    document.getElementById('details-modal').classList.remove('active');
}

// --- FUNÇÕES DE AUTENTICAÇÃO ---
function checkAuth() {
    currentToken = localStorage.getItem('churras_token');
    currentEmail = localStorage.getItem('churras_email');
    const currentName = localStorage.getItem('churras_name') || 'Churrasqueiro';

    if (!currentToken) {
        // Restaura o que a pessoa tinha digitado (nome/e-mail/senha/aba) antes de sair
        // pra ler a Política de Privacidade — sem isso, voltar da política apagava tudo
        // porque é uma navegação de página cheia, não um modal.
        restaurarRascunhoAuth();
        showView('auth-view');
    } else {
        showView('main-view');
        // Sempre atualiza (mesmo quando currentEmail vier vazio) -- achado ao vivo: um login
        // que não mandasse e-mail de volta (aconteceu com o Google antes desse fix) deixava o
        // texto de uma sessão ANTERIOR parado na tela, parecendo login na conta errada.
        const drawerUserEmail = document.getElementById('drawer-user-email');
        if (drawerUserEmail) {
            drawerUserEmail.textContent = currentEmail || '';
            ajustarFonteEmail(drawerUserEmail);
        }
        const greetingEl = document.getElementById('home-greeting');
        if (greetingEl) {
            greetingEl.textContent = `Bem-vindo, ${currentName}!`;
        }

        const drawerAdminLink = document.getElementById('drawer-admin-link');
        const isSuperAdmin = localStorage.getItem('isSuperAdmin') === 'true';
        if (drawerAdminLink) {
            drawerAdminLink.style.display = isSuperAdmin ? 'flex' : 'none';
        }

        // O Super Admin não é uma conta de usuário real (não existe no banco), então não
        // faz sentido oferecer "excluir minha conta" pra ele.
        const drawerDeleteAccountLink = document.getElementById('drawer-delete-account-link');
        if (drawerDeleteAccountLink) {
            drawerDeleteAccountLink.style.display = isSuperAdmin ? 'none' : 'flex';
        }

        navigate('home-section');
        carregarHistorico();
        definirDicaDoDia();
        atualizarTextoFeedbackDrawer();
    }
}

function switchAuthTab(mode) {
    currentAuthMode = mode;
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
    // "Continuar" só faz sentido pra quem já tem conta -- na aba Registrar ninguém tem conta
    // ainda, então o texto muda pra deixar claro que o Google também serve pra criar a conta
    // (é o mesmo botão/fluxo nos dois casos, só o texto reflete a intenção de quem clica).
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

// --- RASCUNHO DO FORMULÁRIO DE LOGIN/CADASTRO ---
// Guarda o que a pessoa está digitando (nome/e-mail/senha/aba) no sessionStorage, pra
// sobreviver a uma navegação de página cheia (ex: abrir "Política de Privacidade" e
// voltar) sem perder o que já tinha preenchido. Some sozinho ao fechar a aba do
// navegador (sessionStorage) e é limpo assim que o login é concluído com sucesso.
const CHAVE_RASCUNHO_AUTH = 'churrasdora_auth_rascunho';

function salvarRascunhoAuth() {
    try {
        sessionStorage.setItem(CHAVE_RASCUNHO_AUTH, JSON.stringify({
            aba: currentAuthMode,
            nome: document.getElementById('auth-name').value,
            email: document.getElementById('auth-email').value,
            senha: document.getElementById('auth-password').value
        }));
    } catch (e) { /* modo privado etc. */ }
}

function restaurarRascunhoAuth() {
    let rascunho = null;
    try {
        const bruto = sessionStorage.getItem(CHAVE_RASCUNHO_AUTH);
        if (bruto) rascunho = JSON.parse(bruto);
    } catch (e) { /* ignora rascunho corrompido */ }

    // Sempre volta pro estado padrão (aba Entrar) quando não há rascunho — sem isso, um
    // logout/exclusão de conta feito logo após um cadastro deixava o botão preso em
    // "Registrar" mesmo com a aba "Entrar" ativa.
    switchAuthTab(rascunho && rascunho.aba === 'register' ? 'register' : 'login');

    if (rascunho) {
        if (rascunho.nome) document.getElementById('auth-name').value = rascunho.nome;
        if (rascunho.email) document.getElementById('auth-email').value = rascunho.email;
        if (rascunho.senha) document.getElementById('auth-password').value = rascunho.senha;
    }
}

function limparRascunhoAuth() {
    try { sessionStorage.removeItem(CHAVE_RASCUNHO_AUTH); } catch (e) {}
}

// --- ESQUECI MINHA SENHA ---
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
        const data = await res.json().catch(() => ({}));
        showToast(data.mensagem || 'Se esse e-mail estiver cadastrado, enviamos um link de redefinição de senha.', 'success');
        fecharEsqueciSenha();
    } catch (err) {
        msgEl.textContent = 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// Card #11 -- Client ID do OAuth do Google (NÃO é segredo, é seguro deixar exposto no
// front -- é assim que o Google Identity Services sempre funciona). O Client Secret,
// esse sim sensível, nunca aparece aqui -- fica só na env var Google:ClientId no Render,
// usada pelo backend pra validar o token (AuthController.LoginGoogle).
const GOOGLE_CLIENT_ID = '869056646769-predukbi8n05t6dh002puairu8nl2b42.apps.googleusercontent.com';

// O Google BLOQUEIA de propósito login OAuth dentro de WebView (política deles, não é bug nosso
// -- é a mesma razão de apps assim mostrarem "This browser or app may not be secure"). O app
// nativo (Capacitor) carrega o site inteiro dentro de uma WebView, então o botão do site (Google
// Identity Services, script carregado via <script> no <head>) nunca funcionaria ali -- funciona
// normal no navegador do celular (Chrome de verdade) e no PC. Achado ao vivo pelo dono
// (18/09/2026): botão aparecia mas não fazia nada dentro do app baixado pelo teste interno.
// Card #57 (2026-09-20): login nativo de verdade implementado via plugin Capacitor
// (@capgo/capacitor-social-login, ver capacitor-bridge.js) + credencial OAuth tipo "Android" no
// Cloud Console (SHA-1 do keystore de release) -- ver renderGoogleButtonNativo/
// handleGoogleLoginNativo logo abaixo.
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

    // Reflow do botão quando a tela muda de tamanho (o GIS exige largura em pixel fixo, não
    // aceita "100%") -- debounce simples pra não recriar o botão a cada pixel de resize.
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(renderGoogleButton, 200);
    });
}

// Reaproveitado também no toggleTheme() -- o botão do Google não segue nosso CSS (é um
// iframe do próprio Google), então pra combinar com o tema claro/escuro do resto do app
// precisa recriar o botão com o parâmetro "theme" certo toda vez que o tema mudar.
function renderGoogleButton() {
    if (estaNoAppNativo()) return;
    const container = document.getElementById('google-signin-container');
    const wrapper = document.querySelector('.google-signin-wrapper');
    const bloco = document.getElementById('auth-google-block');
    if (!container || !wrapper || !window.google?.accounts?.id || !GOOGLE_CLIENT_ID) return;
    if (bloco) bloco.style.display = '';

    // O tema/formato passados aqui não aparecem pra ninguém (o botão de verdade do Google fica
    // quase invisível, ver .google-signin-overlay em styles.css) -- só precisam gerar um iframe
    // do tamanho certo pra cobrir exatamente o botão visual (.google-btn-visual) por cima.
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

// Dentro do app nativo não existe iframe do Google nenhum sobrepondo o botão (ver
// .is-native-app .google-signin-overlay em styles.css) -- o botão visual (.google-btn-visual,
// já existe no HTML pro site) vira o botão de verdade, chamando o plugin nativo direto.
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

// Compartilhado entre o login por e-mail/senha (handleAuthSubmit) e o login com Google
// (handleGoogleCredentialResponse) -- os dois terminam com o mesmo token/nome/temSenha
// vindos da API, então o "guardar sessão e entrar no app" é idêntico pros dois.
function processarLoginBemSucedido(data, email) {
    localStorage.setItem('churras_token', data.token);
    localStorage.setItem('churras_email', email);
    localStorage.setItem('churras_name', data.nome || 'Churrasqueiro');
    localStorage.setItem('churras_tem_senha', data.temSenha === false ? 'false' : 'true');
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
                // Re-salva o rascunho já na aba "Entrar" e sem a senha antiga — sem isso, ao
                // voltar da Política de Privacidade o formulário voltava pra aba "Registrar"
                // com a senha que acabou de ser limpa.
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
        }
    } catch (err) {
        console.error(err);
        const errMsg = 'Erro de conexão com o servidor.';
        errorMsg.textContent = errMsg;
        showToast(errMsg, 'error');
    } finally {
        submitBtn.disabled = false;
        // Usa currentAuthMode (não originalText) pois um cadastro bem-sucedido
        // troca a aba para "login" antes de chegar aqui — restaurar o texto
        // capturado no início do envio deixaria o botão preso em "Registrar".
        submitBtn.textContent = currentAuthMode === 'login' ? 'Entrar' : 'Registrar';
    }
}

function logout(mensagem = 'Sessão encerrada com sucesso.') {
    localStorage.removeItem('churras_token');
    localStorage.removeItem('churras_email');
    localStorage.removeItem('churras_name');
    localStorage.removeItem('churras_tem_senha');

    churrascosCarregados = [];
    churrascoEditandoId = null;
    meuFeedbackCache = null;

    document.getElementById('auth-form').reset();
    document.getElementById('churrasco-form').reset();

    const drawer = document.getElementById('nav-drawer');
    if (drawer.classList.contains('open')) {
        toggleDrawer();
    }

    showToast(mensagem, 'success');
    checkAuth();
}

function abrirConfirmacaoLogout() {
    document.getElementById('logout-modal').classList.add('active');

    const drawer = document.getElementById('nav-drawer');
    if (drawer.classList.contains('open')) {
        toggleDrawer();
    }
}

function fecharConfirmacaoLogout() {
    document.getElementById('logout-modal').classList.remove('active');
}

function confirmarLogout() {
    document.getElementById('logout-modal').classList.remove('active');
    logout();
}

// --- EXCLUSÃO DA PRÓPRIA CONTA ---
// Contas sem senha (Google) não têm nada equivalente a "digitar a senha" pra confirmar a
// exclusão -- sem isso, o botão "Excluir Conta" ficava a 1 clique de distância, fácil demais
// pra uma ação permanente (pedido do dono, "não fazer a pessoa apagar rápido", mesmo padrão do
// GitHub de digitar uma palavra fixa). Fica desabilitado até o texto bater exatamente.
const PALAVRA_CONFIRMACAO_EXCLUIR_CONTA = 'EXCLUIR';

function abrirExclusaoConta() {
    document.getElementById('delete-account-password').value = '';
    document.getElementById('delete-account-confirmacao').value = '';
    document.getElementById('delete-account-error-msg').textContent = '';

    // Conta cadastrada via Google (card #11) não tem senha -- esconde o campo e mostra o
    // aviso substituto em vez dele (ver mesma checagem em confirmarExclusaoConta).
    const temSenha = localStorage.getItem('churras_tem_senha') !== 'false';
    document.getElementById('delete-account-password-field').style.display = temSenha ? '' : 'none';
    document.getElementById('delete-account-sem-senha-aviso').style.display = temSenha ? 'none' : '';

    atualizarBotaoExcluirConta();

    document.getElementById('delete-account-modal').classList.add('active');

    const drawer = document.getElementById('nav-drawer');
    if (drawer.classList.contains('open')) {
        toggleDrawer();
    }
}

function fecharExclusaoConta() {
    document.getElementById('delete-account-modal').classList.remove('active');
}

// Reaproveitado no listener de input (digitar) e logo ao abrir o modal. Dá uma dica na hora
// (reaproveitando o mesmo #delete-account-error-msg do erro de senha) em vez de só deixar o
// botão desabilitado sem explicação -- pedido do dono, pra quem digitar em minúsculo ou errar
// uma letra entender o que corrigir sem precisar adivinhar.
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

    // A checagem de "maiúsculas" precisa vir ANTES da de prefixo -- um texto igual (só com
    // case errado) também "é um prefixo de si mesmo", então checar prefixo primeiro escondia
    // esse aviso mais específico.
    const errorMsg = document.getElementById('delete-account-error-msg');
    if (!digitado || correto) {
        errorMsg.textContent = '';
    } else if (digitado.toUpperCase() === PALAVRA_CONFIRMACAO_EXCLUIR_CONTA) {
        errorMsg.textContent = `Digite em letras maiúsculas: ${PALAVRA_CONFIRMACAO_EXCLUIR_CONTA}.`;
    } else if (PALAVRA_CONFIRMACAO_EXCLUIR_CONTA.startsWith(digitado.toUpperCase())) {
        // Ainda é um prefixo válido (a pessoa pode só estar no meio de digitar) -- não
        // interrompe com aviso ainda.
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

// --- FEEDBACK ---
let feedbackEstrelasSelecionadas = 0;
const FEEDBACK_LABELS_ESTRELAS = { 1: 'Muito ruim', 2: 'Ruim', 3: 'Regular', 4: 'Bom', 5: 'Muito bom' };

let feedbackJaExiste = false;

// Cache do GET /feedback/meu: sem isso, tanto o checkAuth (pro texto do menu) quanto o
// abrirFeedback (pra pré-preencher o modal) faziam a mesma chamada — o usuário sentia o
// modal "carregar" de novo mesmo a informação já tendo chegado segundos antes, no login.
// meuFeedbackPromise evita duas buscas em paralelo caso as duas rodem quase juntas.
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

// Deixa o item "Enviar feedback" do menu lateral já como "Editar feedback" pra quem já
// avaliou antes, sem precisar abrir o modal pra descobrir. Chamado no login/checkAuth e
// de novo logo após um envio bem-sucedido (primeira vez que o usuário avalia).
async function atualizarTextoFeedbackDrawer() {
    const textoEl = document.getElementById('drawer-feedback-text');
    if (!textoEl) return;

    const data = await obterMeuFeedback();
    if (!data) return;
    textoEl.textContent = data.existe ? 'Editar feedback' : 'Enviar feedback';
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

    const drawer = document.getElementById('nav-drawer');
    if (drawer && drawer.classList.contains('open')) {
        toggleDrawer();
    }

    document.getElementById('feedback-modal').classList.add('active');

    // Reaproveita o cache de obterMeuFeedback (já buscado no login pra decidir o texto do
    // menu) em vez de fazer uma segunda chamada — é o que fazia o modal parecer "carregar"
    // por alguns segundos mesmo quando o dado já tinha chegado antes.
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
            // Atualiza o cache com o que acabou de ser salvo em vez de invalidar — assim o
            // texto do menu já sai correto na hora, sem precisar buscar de novo no servidor.
            meuFeedbackCache = { existe: true, estrelas: feedbackEstrelasSelecionadas, mensagem: mensagem || null };
            atualizarTextoFeedbackDrawer();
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

// Toast com "Desfazer" (pedido do dono) -- só usado nas 2 ações consideradas realmente
// importantes o bastante pra valer a pena (excluir churrasco inteiro, remover item do
// checklist): a ação NÃO acontece na hora -- só fica marcada visualmente como concluída (item/
// card some da tela) e só é confirmada de verdade no servidor (aoConfirmar) se a pessoa deixar
// os `duracaoMs` passarem sem clicar em "Desfazer" (aoDesfazer). Evita ter que "reverter" uma
// exclusão que já aconteceu de verdade no banco.
// "nome" é a parte de tamanho variável (nome do churrasco/item, pode ser bem grande) -- só ELE
// trunca com reticências. "sufixo" (ex: "excluído.", "removido.") é texto fixo, curto, e tem
// que continuar sempre visível por inteiro -- achado do dono: truncar a MENSAGEM inteira de uma
// vez cortava no meio da palavra "removido" ("festa do vicente remov..." em vez de "festa do
// vi... removido!").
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

// --- EXPORTAR WHATSAPP ---
function abrirExportacaoWhatsApp() {
    if (!churrascoExibindoModal) return;
    const c = churrascoExibindoModal;
    
    const diasSemana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    let dataStr = 'a definir';
    if (c.dataEvento) {
        // Correção de timezone para evitar erro no dia
        const d = new Date(c.dataEvento + 'T12:00:00');
        dataStr = `${d.toLocaleDateString('pt-BR')} (${diasSemana[d.getDay()]})`;
    }
    
    const horario = c.horarioEvento ? `${c.horarioEvento}h` : 'a definir';
    const local = c.localEvento || 'Não Definido';
    
    const convidados = [];
    if (c.convidados.homens > 0) convidados.push(`${c.convidados.homens} Homens`);
    if (c.convidados.mulheres > 0) convidados.push(`${c.convidados.mulheres} Mulheres`);
    if (c.convidados.criancas > 0) convidados.push(`${c.convidados.criancas} Crianças`);
    if (c.convidados.adultosSemAlcool > 0) convidados.push(`${c.convidados.adultosSemAlcool} não bebem álcool`);
    
    let itensStr = '';
    ordenarItensPorCategoria(c.listaDeCompras).forEach(item => {
        const uni = formatarUnidade(item.quantidade, item.unidadeMedida);
        itensStr += `- ${item.nome} (${formatarQuantidade(item.quantidade, item.unidadeMedida).replace('.',',')}${uni === 'kg' ? 'kg' : ' ' + uni}) : R$ ${formatarMoeda(item.valorAproximado)}\n`;
    });
    
    const totalAdultos = (c.convidados.homens || 0) + (c.convidados.mulheres || 0) + (c.convidados.adultosSemAlcool || 0);
    const totalComCriancas = totalAdultos + (c.convidados.criancas || 0);

    const divisaoAdultos = calcularDivisaoComBebidaAlcoolica(c, false);

    let texto = `🔥 ${c.nomeEvento} 🔥\n\n`;
    texto += `📅 Data: ${dataStr}\n`;
    texto += `⏰ Horário: ${horario}\n`;
    texto += `📍 Local: ${local}\n\n`;
    texto += `👥 Pessoas: ${convidados.join(', ')}\n\n`;
    texto += `🍖 CARDÁPIO:\n${itensStr}\n`;
    texto += `💰 Total estimado total: R$ ${formatarMoeda(c.valorTotal)}\n`;
    if (divisaoAdultos.temSeparacao) {
        texto += `🍺 Valor por pessoa (${totalAdultos} adultos) quem bebe: R$ ${formatarMoeda(divisaoAdultos.valorQuemBebe)}\n`;
        texto += `🧾 Valor por pessoa (${totalAdultos} adultos) quem não bebe: R$ ${formatarMoeda(divisaoAdultos.valorQuemNaoBebe)}\n`;
    } else {
        texto += `🧾 Valor estimado por pessoa (${totalAdultos} adultos): R$ ${formatarMoeda(divisaoAdultos.valorUnico)}\n`;
    }

    if (c.convidados.criancas > 0) {
        const divisaoComCriancas = calcularDivisaoComBebidaAlcoolica(c, true);
        texto += `se incluir Crianças:\n`;
        if (divisaoComCriancas.temSeparacao) {
            texto += `🍺 Valor por pessoa (${totalComCriancas} no total) quem bebe: R$ ${formatarMoeda(divisaoComCriancas.valorQuemBebe)}\n`;
            texto += `🧾 Valor por pessoa (${totalComCriancas} no total) quem não bebe: R$ ${formatarMoeda(divisaoComCriancas.valorQuemNaoBebe)}\n`;
        } else {
            texto += `🧾 Valor estimado por pessoa (${totalComCriancas} no total): R$ ${formatarMoeda(divisaoComCriancas.valorUnico)}\n`;
        }
    }

    document.getElementById('export-modal-titulo').textContent = 'Exportar Evento';
    document.getElementById('export-modal-descricao').textContent = 'Copie o texto abaixo para enviar aos seus convidados:';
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

function nomeArquivoExportacao(extensao) {
    // Exportação tanto do modal de detalhes (churrascoExibindoModal) quanto da tela de
    // checklist (churrascoChecklistAtual) reaproveitam o mesmo #export-modal -- tenta os dois.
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
            // Dentro do app nativo, <a download> não funciona na WebView do Android (nem
            // com blob: nem com data: URI) — usa o plugin Media do Capacitor pra salvar
            // direto na galeria, exposto por capacitor-bridge.js apenas quando o app
            // roda nativamente.
            if (typeof salvarArquivoNativo === 'function') {
                salvarArquivoNativo(nomeArquivo, reader.result)
                    .then(() => showToast('Imagem salva na galeria!', 'success'))
                    .catch((err) => {
                        showToast('Erro ao salvar imagem: ' + (err && err.message ? err.message : String(err)), 'error');
                    });
                return;
            }

            // Navegador comum (desktop/mobile web): baixa direto via data: URI.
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

// Outro lado do "handshake" contra a corrida de carregamento com o script do Google (ver
// comentário em index.html) -- se o GIS já tiver terminado de carregar ANTES desse ponto
// (o mais comum, já que app.js é um script comum sem defer lá embaixo da página), a flag já
// está true e a gente inicializa direto, sem precisar esperar o onload dele (que já passou).
if (window.__googleGisReady) {
    initGoogleSignIn();
}

// ---- ARRASTAR PRA ROLAR NO MOUSE (PC) ----
// Pedido do dono: no mobile, listas grandes (Lista de Compras, Checklist, Histórico) rolam só de
// arrastar com o dedo; no PC precisava usar a rodinha ou a barra lateral. Delegado no document
// (Pointer Events, não mousedown/mousemove) -- assim funciona em QUALQUER container com scroll
// do app, atual ou futuro, sem precisar listar cada um na mão.
(function habilitarArrastarParaRolar() {
    // Só ativa pra ponteiro tipo mouse -- touch/caneta já rolam nativamente (do jeito certo, com
    // inércia), e tentar aplicar esse mesmo código neles ia só atrapalhar/duplicar o gesto.
    let elementoArrastando = null;
    let inicioX = 0, inicioY = 0, scrollInicialX = 0, scrollInicialY = 0;
    let houveArrasto = false;

    // Em cima desses elementos, "clicar e arrastar" já tem outro significado (digitar, marcar
    // texto, mexer num controle) -- não intercepta o pointerdown neles, deixa o comportamento
    // nativo de cada um funcionar normalmente.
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
        // Limiar de alguns pixels antes de considerar "arrasto" de verdade -- sem isso, um
        // clique parado (sem nenhuma intenção de rolar) já dispararia o cancelamento de click
        // logo abaixo.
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

    // Se rolou de verdade (não foi só um clique parado), cancela o click que seguiria o
    // pointerup -- sem isso, arrastar por cima de um botão/checkbox no meio do caminho acabaria
    // "clicando" nele sem querer, mesmo tendo começado o arrasto numa área vazia da linha.
    document.addEventListener('click', (e) => {
        if (houveArrasto) {
            e.preventDefault();
            e.stopPropagation();
            houveArrasto = false;
        }
    }, true);
})();
