const API_URL = '/api';
let currentToken = localStorage.getItem('churras_token');
let currentEmail = localStorage.getItem('churras_email');

let churrascosCarregados = [];
let churrascoEditandoId = null;

// --- DICIONÁRIOS DE ENUMS ---
const EnumBovino = ["Picanha", "Costela", "Fraldinha", "Alcatra", "Contra File", "Maminha", "Vazio", "Entrecot", "Chuleta", "Cupim", "File Mignon", "Matambre"];
const EnumSuino = ["Costelinha", "Lombo", "Pernil", "Barriga", "Picanha Suina", "Copa Lombo", "File Mignon Suino"];
const EnumFrango = ["Coxa", "Sobrecoxa", "Asa", "Peito", "Tulipa", "Coxinha Da Asa", "File De Peito"];
const EnumPetisco = ["Pao De Alho", "Coracaozinho", "Salsichao", "Linguica", "Farofa", "Pao", "Queijo Coalho", "Maionese", "Vinagrete", "Batata Assada", "Abacaxi Assado"];

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
    renderizarOpcoes('grid-bovino', EnumBovino, 'bovino');
    renderizarOpcoes('grid-suino', EnumSuino, 'suino');
    renderizarOpcoes('grid-frango', EnumFrango, 'frango');
    renderizarOpcoes('grid-petisco', EnumPetisco, 'petisco');

    if (currentToken) {
        showView('main-view');
        document.getElementById('user-email-display').innerText = currentEmail;
        carregarHistorico();
    } else {
        showView('auth-view');
    }
});

function renderizarOpcoes(containerId, opcoesArray, prefixo) {
    const container = document.getElementById(containerId);
    container.innerHTML = opcoesArray.map((nome, index) => `
        <label class="md-checkbox">
            <input type="checkbox" name="chk_${prefixo}" value="${index}">
            <span class="checkmark"></span>
            ${nome}
        </label>
    `).join('');
}

function obterSelecionados(prefixo) {
    const checkboxes = document.querySelectorAll(`input[name="chk_${prefixo}"]:checked`);
    return Array.from(checkboxes).map(cb => parseInt(cb.value));
}

// ---- NAVEGAÇÃO E VIEWS ----
function showView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
}

function navigate(sectionId) {
    // Esconder todas as seções
    document.querySelectorAll('.content-section').forEach(s => s.classList.remove('active'));
    // Mostrar a seção desejada
    document.getElementById(sectionId).classList.add('active');
    
    // Atualizar aba ativa no menu lateral se houver um evento
    if (event && event.currentTarget && event.currentTarget.classList.contains('drawer-item')) {
        document.querySelectorAll('.drawer-item').forEach(i => i.classList.remove('active'));
        event.currentTarget.classList.add('active');
    }

    // Fecha o menu lateral após o clique
    const drawer = document.getElementById('nav-drawer');
    if (drawer.classList.contains('open')) {
        toggleDrawer();
    }
}

function toggleDrawer() {
    const drawer = document.getElementById('nav-drawer');
    const overlay = document.getElementById('drawer-overlay');
    drawer.classList.toggle('open');
    overlay.classList.toggle('active');
}

// ---- AUTENTICAÇÃO ----
let authMode = 'login'; // 'login' ou 'register'

function switchAuthTab(mode) {
    authMode = mode;
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');
    document.getElementById('auth-submit-btn').innerText = mode === 'login' ? 'ENTRAR' : 'REGISTRAR';
    document.getElementById('auth-error').innerText = '';
}

async function handleAuth(e) {
    e.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    const errorEl = document.getElementById('auth-error');
    
    errorEl.innerText = 'Processando...';
    errorEl.style.color = 'var(--md-sys-color-outline)';

    const endpoint = authMode === 'login' ? '/auth/login' : '/auth/registrar';
    
    try {
        const response = await fetch(`${API_URL}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (response.ok) {
            if (authMode === 'login') {
                currentToken = data.token;
                currentEmail = email;
                localStorage.setItem('churras_token', currentToken);
                localStorage.setItem('churras_email', currentEmail);
                
                document.getElementById('user-email-display').innerText = currentEmail;
                showView('main-view');
                carregarHistorico();
            } else {
                errorEl.style.color = '#1A73E8'; // Blue success
                errorEl.innerText = 'Sucesso! Agora faça o login.';
                switchAuthTab('login');
                document.querySelector('.tab-btn[onclick="switchAuthTab(\'login\')"]').classList.add('active');
                document.querySelector('.tab-btn[onclick="switchAuthTab(\'register\')"]').classList.remove('active');
            }
        } else {
            errorEl.style.color = 'var(--md-sys-color-error)';
            if (data.mensagem) errorEl.innerText = data.mensagem;
            else if (Array.isArray(data)) errorEl.innerText = data[0].description;
            else errorEl.innerText = 'Erro ao processar requisição.';
        }
    } catch (err) {
        errorEl.style.color = 'var(--md-sys-color-error)';
        errorEl.innerText = 'Erro de conexão com a API.';
    }
}

function logout() {
    currentToken = null;
    currentEmail = null;
    localStorage.removeItem('churras_token');
    localStorage.removeItem('churras_email');
    showView('auth-view');
}

// ---- CRUD CHURRASCO ----
function getAuthHeaders() {
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${currentToken}`
    };
}

async function carregarHistorico() {
    const listEl = document.getElementById('historico-list');
    listEl.innerHTML = '<div class="empty-state">Carregando histórico...</div>';

    try {
        const res = await fetch(`${API_URL}/churrasco`, { headers: getAuthHeaders() });
        if (res.status === 401) { logout(); return; }
        
        const data = await res.json();
        churrascosCarregados = data;
        
        if (data.length === 0) {
            listEl.innerHTML = '<div class="empty-state">Nenhum evento encontrado.<br>Crie sua primeira lista no menu!</div>';
            return;
        }

        listEl.innerHTML = data.map(churras => `
            <div class="history-item">
                <div class="history-info">
                    <h4>${churras.nomeEvento}</h4>
                    <p>${churras.totalCarneKg.toFixed(1)}kg de Carnes • R$ ${churras.valorTotal.toFixed(2)}</p>
                </div>
                <div class="history-actions">
                    <button type="button" class="icon-btn" onclick='abrirDetalhes(${JSON.stringify(churras)})' title="Ver Lista">
                        <span class="material-symbols-outlined">visibility</span>
                    </button>
                    <button type="button" class="icon-btn" onclick="editarChurrasco('${churras.id}')" title="Editar">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button type="button" class="icon-btn danger" onclick="deletarChurrasco('${churras.id}')" title="Apagar">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </div>
        `).join('');

    } catch (err) {
        listEl.innerHTML = '<div class="empty-state">Erro ao carregar histórico.</div>';
    }
}

async function criarChurrasco(e) {
    e.preventDefault();
    
    const payload = {
        nomeEvento: document.getElementById('nomeEvento').value,
        convidados: {
            homens: parseInt(document.getElementById('qtdHomens').value) || 0,
            mulheres: parseInt(document.getElementById('qtdMulheres').value) || 0,
            criancas: parseInt(document.getElementById('qtdCriancas').value) || 0,
            idosos: parseInt(document.getElementById('qtdIdosos').value) || 0
        },
        configuracao: {
            cortesBovinos: obterSelecionados('bovino'),
            cortesSuinos: obterSelecionados('suino'),
            cortesFrango: obterSelecionados('frango'),
            petiscos: obterSelecionados('petisco'),
            calcularCarvao: document.getElementById('calcCarvao').checked
        }
    };

    const btn = document.getElementById('btn-submit-churras');

    const totalPessoas = payload.convidados.homens + payload.convidados.mulheres + payload.convidados.criancas + payload.convidados.idosos;
    if (totalPessoas === 0) {
        alert("Por favor, informe a quantidade de convidados.");
        return;
    }

    btn.innerHTML = '<span class="material-symbols-outlined">hourglass_top</span> Processando...';

    const isEditing = churrascoEditandoId !== null;
    const method = isEditing ? 'PUT' : 'POST';
    const url = isEditing ? `${API_URL}/churrasco/${churrascoEditandoId}` : `${API_URL}/churrasco`;

    try {
        const res = await fetch(url, {
            method: method,
            headers: getAuthHeaders(),
            body: JSON.stringify(payload)
        });

        if (res.ok) {
            const churras = await res.json();
            cancelarEdicao(); // Limpa form e estado de edição
            carregarHistorico();
            abrirDetalhes(churras);
        } else {
            const erroApi = await res.json();
            console.error(erroApi);
            alert("Erro retornado pela API. Verifique o console.");
        }
    } catch (err) {
        console.error(err);
        alert("Erro de conexão ao salvar/atualizar churrasco.");
    } finally {
        const icon = churrascoEditandoId ? 'update' : 'check_circle';
        const text = churrascoEditandoId ? 'Atualizar Evento' : 'Calcular & Salvar';
        btn.innerHTML = `<span class="material-symbols-outlined">${icon}</span> ${text}`;
    }
}

function editarChurrasco(id) {
    const churras = churrascosCarregados.find(c => c.id === id);
    if (!churras) return;

    // Ir para a tela da Calculadora primeiro
    navigate('calculator-section');
    
    // Atualizar UI do menu lateral manualmente para refletir a navegação
    document.querySelectorAll('.drawer-item').forEach(i => i.classList.remove('active'));
    document.querySelector('.drawer-item[onclick="navigate(\'calculator-section\')"]').classList.add('active');

    churrascoEditandoId = churras.id;
    document.getElementById('nomeEvento').value = churras.nomeEvento;
    document.getElementById('qtdHomens').value = churras.convidados.homens;
    document.getElementById('qtdMulheres').value = churras.convidados.mulheres;
    document.getElementById('qtdCriancas').value = churras.convidados.criancas;
    document.getElementById('qtdIdosos').value = churras.convidados.idosos;

    // Reseta todos checkboxes
    document.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);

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
    churras.configuracao.petiscos.forEach(v => {
        const cb = document.querySelector(`input[name="chk_petisco"][value="${v}"]`);
        if (cb) cb.checked = true;
    });

    document.getElementById('calcCarvao').checked = churras.configuracao.calcularCarvao;

    const btn = document.getElementById('btn-submit-churras');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined">update</span> Atualizar Evento';
    document.getElementById('btn-cancelar-edicao').style.display = 'inline-flex';
    
    document.querySelector('.main-content').scrollTop = 0;
}

function cancelarEdicao() {
    churrascoEditandoId = null;
    document.getElementById('churrasco-form').reset();
    const btn = document.getElementById('btn-submit-churras');
    if (btn) btn.innerHTML = '<span class="material-symbols-outlined">check_circle</span> Calcular & Salvar';
    document.getElementById('btn-cancelar-edicao').style.display = 'none';
}

async function deletarChurrasco(id) {
    if (!confirm('Tem certeza que deseja apagar permanentemente este churrasco?')) return;

    try {
        const res = await fetch(`${API_URL}/churrasco/${id}`, {
            method: 'DELETE',
            headers: getAuthHeaders()
        });

        if (res.ok) {
            carregarHistorico();
        }
    } catch (err) {
        alert('Erro ao apagar');
    }
}

// ---- MODAL DETALHES ----
function abrirDetalhes(churras) {
    document.getElementById('modal-title').innerText = churras.nomeEvento;
    
    let html = `
        <div style="margin-bottom: 24px; color: var(--md-sys-color-outline); font-size: 14px;">
            <span class="material-symbols-outlined" style="vertical-align: middle; font-size: 18px;">group</span> 
            ${churras.convidados.homens} Homens, ${churras.convidados.mulheres} Mulheres, 
            ${churras.convidados.criancas} Crianças, ${churras.convidados.idosos} Idosos
        </div>
        <h3 style="margin-bottom: 16px;">Lista de Compras</h3>
    `;

    churras.listaDeCompras.forEach(item => {
        html += `
            <div class="item-row">
                <span>${item.nome} <b>(${item.quantidade.toFixed(1)} ${item.unidadeMedida})</b></span>
                <span>R$ ${item.valorAproximado.toFixed(2)}</span>
            </div>
        `;
    });

    html += `
        <div class="total-row">
            <span>Total Estimado</span>
            <span>R$ ${churras.valorTotal.toFixed(2)}</span>
        </div>
    `;

    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('details-modal').classList.add('active');
}

function closeModal() {
    document.getElementById('details-modal').classList.remove('active');
}
