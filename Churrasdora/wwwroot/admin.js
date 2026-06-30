// admin.js - Lógica do Super Painel Administrativo

const API_BASE_URL = '/api';

// Verifica segurança ao carregar
document.addEventListener('DOMContentLoaded', () => {
    verificarAcesso();
    setupNavigation();
    carregarDashboard();
    carregarUsuarios();
    carregarChurrascos();
    setupFilters();
    setupModals();
});

// Segurança
function verificarAcesso() {
    const token = localStorage.getItem('churras_token');
    const isSuperAdmin = localStorage.getItem('isSuperAdmin');

    if (!token || isSuperAdmin !== 'true') {
        window.location.href = 'index.html';
    }
}

// Utilitário de fetch com token
async function fetchAdmin(endpoint, options = {}) {
    const token = localStorage.getItem('churras_token');
    
    if (!options.headers) {
        options.headers = {};
    }
    
    options.headers['Authorization'] = `Bearer ${token}`;
    options.headers['Content-Type'] = 'application/json';

    try {
        const response = await fetch(`${API_BASE_URL}/admin${endpoint}`, options);
        
        if (response.status === 401 || response.status === 403) {
            localStorage.clear();
            window.location.href = 'index.html';
            throw new Error('Acesso negado');
        }

        const isJson = response.headers.get('content-type')?.includes('application/json');
        const data = isJson ? await response.json() : null;

        if (!response.ok) {
            throw new Error(data?.mensagem || `Erro na requisição: ${response.status}`);
        }

        return data;
    } catch (error) {
        console.error('API Error:', error);
        throw error;
    }
}

// Navegação
function setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.admin-section');
    const btnMenuMobile = document.getElementById('btnMenuMobile');
    const sidebar = document.getElementById('sidebar');

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            // Remove active de todos
            navItems.forEach(nav => nav.classList.remove('active'));
            sections.forEach(sec => sec.classList.remove('active'));

            // Adiciona active no clicado
            item.classList.add('active');
            const targetId = `sec-${item.getAttribute('data-target')}`;
            document.getElementById(targetId).classList.add('active');

            // Fecha menu no mobile se aberto
            if (window.innerWidth <= 768) {
                sidebar.classList.remove('open');
            }
        });
    });

    // Mobile Toggle
    if (btnMenuMobile) {
        btnMenuMobile.addEventListener('click', () => {
            sidebar.classList.toggle('open');
        });
    }

    // Logout
    document.getElementById('btnSair').addEventListener('click', () => {
        Swal.fire({
            title: 'Sair do Painel?',
            text: 'Deseja realmente encerrar a sessão de Super Admin?',
            icon: 'question',
            showCancelButton: true,
            cancelButtonText: 'Cancelar',
            confirmButtonColor: '#ff5252',
            cancelButtonColor: '#1e1e1e',
            confirmButtonText: 'Sim, sair'
        }).then((result) => {
            if (result.isConfirmed) {
                localStorage.removeItem('churras_token');
                localStorage.removeItem('churras_email');
                localStorage.removeItem('churras_name');
                localStorage.removeItem('isSuperAdmin');
                window.location.href = 'index.html';
            }
        });
    });
}

// Dashboard
async function carregarDashboard() {
    try {
        const data = await fetchAdmin('/dashboard');
        
        document.getElementById('dashTotalUsuarios').innerText = data.totalUsuarios;
        document.getElementById('dashTotalChurrascos').innerText = data.totalChurrascos;
        document.getElementById('dashFuturos').innerText = data.churrascosFuturos;
        document.getElementById('dashPassados').innerText = data.churrascosPassados;
        
        // Novas métricas
        document.getElementById('dashCarne').innerText = `${data.totalCarneKg || 0} kg`;
        document.getElementById('dashPessoas').innerText = data.totalPessoas || 0;
        document.getElementById('dashValor').innerText = `R$ ${(data.valorTotalEstimado || 0).toFixed(2).replace('.', ',')}`;
    } catch (error) {
        Swal.fire('Erro', 'Não foi possível carregar as métricas do dashboard', 'error');
    }
}

// Usuários
async function carregarUsuarios() {
    try {
        const usuarios = await fetchAdmin('/usuarios');
        const tbody = document.getElementById('listaUsuarios');
        const filtroUsuario = document.getElementById('filtroUsuario');
        
        tbody.innerHTML = '';
        filtroUsuario.innerHTML = '<option value="">Todos os usuários</option>';
        
        usuarios.forEach(u => {
            // Preenche tabela
            const tr = document.createElement('tr');
            
            const initial = u.nome ? u.nome.charAt(0).toUpperCase() : '?';
            
            // Formatamos a data de criação
            const dataCriacaoStr = u.dataCriacao ? new Date(u.dataCriacao).toLocaleDateString('pt-BR') : 'N/D';

            tr.innerHTML = `
                <td data-label="Usuário">
                    <div class="user-cell">
                        <div class="user-avatar">${initial}</div>
                        <div class="user-details">
                            <span class="user-name">${u.nome}</span>
                            <span class="user-email">${u.email}</span>
                        </div>
                    </div>
                </td>
                <td data-label="Cadastro">${dataCriacaoStr}</td>
                <td data-label="Qtd Churrascos"><span class="badge primary">${u.totalChurrascos} eventos</span></td>
                <td data-label="Ações">
                    <div class="action-buttons">
                        <button class="btn-icon" title="Editar" onclick="abrirModalEditarUsuario('${u.id}', '${u.nome}', '${u.email}')">
                            <span class="material-symbols-outlined">edit</span>
                        </button>
                        <button class="btn-icon" title="Alterar Senha" onclick="abrirModalSenha('${u.id}')">
                            <span class="material-symbols-outlined">key</span>
                        </button>
                        <button class="btn-icon danger" title="Excluir Usuário" onclick="excluirUsuario('${u.id}', '${u.nome}')">
                            <span class="material-symbols-outlined">delete</span>
                        </button>
                    </div>
                </td>
            `;
            tbody.appendChild(tr);

            // Preenche select de filtros
            const option = document.createElement('option');
            option.value = u.id;
            option.textContent = u.nome;
            filtroUsuario.appendChild(option);
        });

    } catch (error) {
        console.error(error);
    }
}

async function excluirUsuario(id, nome) {
    Swal.fire({
        title: 'Tem certeza?',
        html: `Deseja realmente excluir o usuário <b>${nome}</b>?<br><br><span style="color:#ff5252">ATENÇÃO: Todos os churrascos pertencentes a este usuário também serão apagados permanentemente!</span>`,
        icon: 'warning',
        showCancelButton: true,
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252',
        cancelButtonColor: '#1e1e1e',
        confirmButtonText: 'Sim, excluir tudo'
    }).then(async (result) => {
        if (result.isConfirmed) {
            try {
                await fetchAdmin(`/usuarios/${id}`, { method: 'DELETE' });
                Swal.fire('Excluído!', 'Usuário e churrascos removidos com sucesso.', 'success');
                carregarUsuarios();
                carregarChurrascos();
                carregarDashboard();
            } catch (error) {
                Swal.fire('Erro', error.message, 'error');
            }
        }
    });
}

// Churrascos
let todosChurrascos = [];

async function carregarChurrascos() {
    try {
        todosChurrascos = await fetchAdmin('/churrascos');
        renderizarChurrascos(todosChurrascos);
    } catch (error) {
        console.error(error);
    }
}

function renderizarChurrascos(churrascos) {
    const tbody = document.getElementById('listaChurrascos');
    tbody.innerHTML = '';

    if (churrascos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center">Nenhum churrasco encontrado com os filtros atuais.</td></tr>';
        return;
    }

    churrascos.forEach(c => {
        const tr = document.createElement('tr');
        
        const dataEv = c.dataEvento ? new Date(c.dataEvento + 'T12:00:00').toLocaleDateString('pt-BR') : 'N/D';
        const hoje = new Date().toISOString().split('T')[0];
        const isPassado = c.dataEvento && c.dataEvento < hoje;
        const statusBadge = isPassado 
            ? '<span class="badge" style="background:#ba68c8;color:#fff">Realizado</span>'
            : '<span class="badge" style="background:#81c784;color:#fff">Futuro</span>';

        tr.innerHTML = `
            <td data-label="Evento">
                <div style="font-weight: 500;">${c.nomeEvento}</div>
                <div style="font-size: 12px; color: var(--admin-text-secondary);">${c.localEvento || 'Local não definido'}</div>
            </td>
            <td data-label="Dono (Usuário)">
                <div style="font-weight: 500;">${c.usuarioNome}</div>
                <div style="font-size: 12px; color: var(--admin-text-secondary);">${c.usuarioEmail}</div>
            </td>
            <td data-label="Data">
                <div>${dataEv}</div>
                <div style="margin-top: 4px;">${statusBadge}</div>
            </td>
            <td data-label="Total Kg">${c.totalCarneKg.toFixed(1).replace('.', ',')} kg</td>
            <td data-label="Ações">
                <div class="action-buttons">
                    <button class="btn-icon info" title="Ver Detalhes" onclick="visualizarChurrasco('${c.id}')">
                        <span class="material-symbols-outlined">visibility</span>
                    </button>
                    <button class="btn-icon danger" title="Excluir Churrasco" onclick="excluirChurrasco('${c.id}', '${c.nomeEvento}')">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

async function excluirChurrasco(id, nome) {
    Swal.fire({
        title: 'Excluir Churrasco?',
        text: `Tem certeza que deseja excluir o evento "${nome}"?`,
        icon: 'warning',
        showCancelButton: true,
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#ff5252',
        cancelButtonColor: '#1e1e1e',
        confirmButtonText: 'Sim, excluir'
    }).then(async (result) => {
        if (result.isConfirmed) {
            try {
                await fetchAdmin(`/churrascos/${id}`, { method: 'DELETE' });
                Swal.fire('Excluído!', 'O churrasco foi removido.', 'success');
                carregarChurrascos();
                carregarUsuarios(); // Atualiza contador
                carregarDashboard();
            } catch (error) {
                Swal.fire('Erro', error.message, 'error');
            }
        }
    });
}

function visualizarChurrasco(id) {
    const c = todosChurrascos.find(x => x.id === id);
    if (!c) return;

    const diasSemana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    let dataFormatada = 'N/D';
    if (c.dataEvento) {
        const d = new Date(c.dataEvento + 'T12:00:00');
        dataFormatada = `${d.toLocaleDateString('pt-BR')} (${diasSemana[d.getDay()]})`;
    }
    const horario = c.isNoite ? '19h (noite)' : '12h (tarde)';

    let cardapio = '';
    if (c.listaDeCompras && c.listaDeCompras.length > 0) {
        c.listaDeCompras.forEach(item => {
            const val = item.valorAproximado > 0 ? ` : R$ ${item.valorAproximado.toFixed(2).replace('.', ',')}` : '';
            const un = item.unidadeMedida ? ` ${item.unidadeMedida}` : '';
            cardapio += `- ${item.nome} (${item.quantidade.toFixed(1).replace('.', ',')}${un})${val}\n`;
        });
    } else {
        cardapio = 'Nenhum item registrado.\n';
    }

    const totalAdultos = c.convidados.homens + c.convidados.mulheres + c.convidados.idosos;
    const valorPorPessoa = totalAdultos > 0 ? (c.valorTotal / totalAdultos).toFixed(2).replace('.', ',') : '0,00';
    const valorComCriancas = c.totalPessoas > 0 ? (c.valorTotal / c.totalPessoas).toFixed(2).replace('.', ',') : '0,00';

    const texto = `🔥 ${c.nomeEvento} 🔥\n
📅 Data: ${dataFormatada}
⏰ Horário: ${horario}
📍 Local: ${c.localEvento || 'Não definido'}\n
👥 Pessoas: ${c.convidados.homens} Homens, ${c.convidados.mulheres} Mulheres, ${c.convidados.criancas} Crianças\n
🍖 CARDÁPIO:
${cardapio}
💰 Total estimado total: R$ ${(c.valorTotal || 0).toFixed(2).replace('.', ',')}
🧾 Valor estimado por pessoa (${totalAdultos} adultos): R$ ${valorPorPessoa}
se incluir Crianças:
🧾 Valor estimado por pessoa (${c.totalPessoas} no total): R$ ${valorComCriancas}`;

    Swal.fire({
        title: 'Detalhes do Churrasco',
        html: `<pre style="text-align:left; font-family:inherit; white-space: pre-wrap; font-size:14px; background: rgba(0,0,0,0.2); padding: 16px; border-radius: 8px; color: var(--admin-text-primary); margin:0;">${texto}</pre>`,
        width: '600px',
        confirmButtonColor: 'var(--admin-accent)',
        confirmButtonText: 'Fechar'
    });
}

// Filtros
function setupFilters() {
    const filtroUser = document.getElementById('filtroUsuario');
    const filtroStatus = document.getElementById('filtroStatus');

    const aplicarFiltros = () => {
        const userVal = filtroUser.value;
        const statusVal = filtroStatus.value;
        const hoje = new Date().toISOString().split('T')[0];

        let filtrados = todosChurrascos;

        if (userVal) {
            filtrados = filtrados.filter(c => c.usuarioId === userVal);
        }

        if (statusVal) {
            if (statusVal === 'futuro') {
                filtrados = filtrados.filter(c => c.dataEvento && c.dataEvento >= hoje);
            } else if (statusVal === 'passado') {
                filtrados = filtrados.filter(c => c.dataEvento && c.dataEvento < hoje);
            }
        }

        renderizarChurrascos(filtrados);
    };

    filtroUser.addEventListener('change', aplicarFiltros);
    filtroStatus.addEventListener('change', aplicarFiltros);
}

// Modais
function setupModals() {
    // Fechar modais
    document.querySelectorAll('.close-modal').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const modalId = e.currentTarget.getAttribute('data-modal');
            document.getElementById(modalId).classList.remove('active');
        });
    });

    // Salvar Edição Usuário
    document.getElementById('btnSalvarUsuario').addEventListener('click', async () => {
        const id = document.getElementById('editUserId').value;
        const nome = document.getElementById('editUserNome').value;
        const email = document.getElementById('editUserEmail').value;

        if (!nome || !email) {
            Swal.fire('Aviso', 'Preencha nome e e-mail', 'warning');
            return;
        }

        try {
            await fetchAdmin(`/usuarios/${id}`, {
                method: 'PUT',
                body: JSON.stringify({ nome, email })
            });
            document.getElementById('modalEditarUsuario').classList.remove('active');
            Swal.fire('Sucesso', 'Usuário atualizado!', 'success');
            carregarUsuarios();
            carregarChurrascos(); // Para atualizar nomes nas tabelas
        } catch (error) {
            Swal.fire('Erro', error.message, 'error');
        }
    });

    // Salvar Nova Senha
    document.getElementById('btnSalvarSenha').addEventListener('click', async () => {
        const id = document.getElementById('senhaUserId').value;
        const novaSenha = document.getElementById('novaSenhaInput').value;

        if (!novaSenha || novaSenha.length < 6) {
            Swal.fire('Aviso', 'A senha deve ter pelo menos 6 caracteres', 'warning');
            return;
        }

        try {
            await fetchAdmin(`/usuarios/${id}/senha`, {
                method: 'PUT',
                body: JSON.stringify({ novaSenha })
            });
            document.getElementById('modalAlterarSenha').classList.remove('active');
            Swal.fire('Sucesso', 'Senha alterada com sucesso!', 'success');
            carregarUsuarios();
        } catch (error) {
            Swal.fire('Erro', error.message, 'error');
        }
    });
}

function abrirModalEditarUsuario(id, nome, email) {
    document.getElementById('editUserId').value = id;
    document.getElementById('editUserNome').value = nome;
    document.getElementById('editUserEmail').value = email;
    document.getElementById('modalEditarUsuario').classList.add('active');
}

function abrirModalSenha(id) {
    document.getElementById('senhaUserId').value = id;
    document.getElementById('novaSenhaInput').value = '';
    document.getElementById('modalAlterarSenha').classList.add('active');
}
