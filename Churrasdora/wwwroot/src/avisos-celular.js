let lembretesLigados = false;
try { lembretesLigados = localStorage.getItem('churras_lembretes') === '1'; } catch (e) {}
let filaLembretes = Promise.resolve();

function lembretesNativosDisponiveis() {
    return document.documentElement.classList.contains('is-native-app') && window.LembretesNativos?.disponivel === true;
}

function configurarLembretesDoPerfil() {
    document.getElementById('profile-lembretes').hidden = !lembretesNativosDisponiveis();
    document.getElementById('profile-lembretes-checkbox').checked = lembretesLigados;
}

function guardarEscolhaLembretes(ligados) {
    lembretesLigados = ligados;
    try { localStorage.setItem('churras_lembretes', ligados ? '1' : '0'); } catch (e) {}
    configurarLembretesDoPerfil();
}

function atualizarLembretesNativos() {
    if (!lembretesNativosDisponiveis()) return Promise.resolve(true);
    filaLembretes = filaLembretes.catch(() => false).then(async () => {
        const nativo = window.LembretesNativos;
        if (!await nativo.cancelar()) return false;
        if (!lembretesLigados || !currentToken) return true;
        const token = currentToken;
        if (!await nativo.permitido()) {
            guardarEscolhaLembretes(false);
            return false;
        }
        if (token !== currentToken || !lembretesLigados) return true;
        return await nativo.agendar(churrascosCarregados.flatMap(c => lembretesDoChurrasco(c)));
    }).catch(() => false);
    return filaLembretes;
}

async function alternarLembretesDoChurrasco(caixa) {
    if (!lembretesNativosDisponiveis()) return;
    const ligar = caixa.checked;
    caixa.disabled = true;
    try {
        if (ligar && !await window.LembretesNativos.pedirPermissao()) {
            guardarEscolhaLembretes(false);
            showToast('Permita as notificações nas configurações do celular para receber os lembretes.', 'error');
            await atualizarLembretesNativos();
            return;
        }
        guardarEscolhaLembretes(ligar);
        if (!await atualizarLembretesNativos()) {
            guardarEscolhaLembretes(false);
            showToast('Não foi possível atualizar os lembretes no celular. Tente novamente.', 'error');
        }
    } catch (e) {
        guardarEscolhaLembretes(false);
        showToast('Não foi possível ativar os lembretes no celular.', 'error');
    } finally {
        caixa.disabled = false;
    }
}

window.addEventListener('churras-app-ativo', () => {
    if (currentToken) carregarHistorico();
    else atualizarLembretesNativos();
});

// Aviso no celular quando um convidado responde (Firebase). Só existe no app Android com o plugin de push.
const CHAVE_AVISOS_CONVIDADOS = 'churras_avisos_convidados';
const CHAVE_TOKEN_AVISOS = 'churras_avisos_token';
let destinoDoAvisoPendente = null;

function avisosDeConvidadosDisponiveis() {
    return window.AvisosNativos?.disponivel === true;
}

function lerPreferenciaDoAparelho(chave) {
    try { return localStorage.getItem(chave); } catch (e) { return null; }
}

function guardarPreferenciaDoAparelho(chave, valor) {
    try {
        if (valor) localStorage.setItem(chave, valor);
        else localStorage.removeItem(chave);
    } catch (e) { return; }
}

function configurarAvisosDeConvidadosDoPerfil() {
    document.getElementById('profile-avisos-convidados').hidden = !avisosDeConvidadosDisponiveis();
    document.getElementById('profile-avisos-convidados-checkbox').checked = lerPreferenciaDoAparelho(CHAVE_AVISOS_CONVIDADOS) === '1';
}

async function registrarAvisosDeConvidados(pedirPermissao) {
    const sessao = currentToken;
    const token = await window.AvisosNativos.ativar(pedirPermissao);
    if (!token || !sessao || sessao !== currentToken) return false;
    await chamarApi('/notificacoes', '/dispositivo', 'POST', { token });
    if (sessao !== currentToken) return false;
    guardarPreferenciaDoAparelho(CHAVE_TOKEN_AVISOS, token);
    return true;
}

function removerAvisosDoServidor() {
    const token = lerPreferenciaDoAparelho(CHAVE_TOKEN_AVISOS);
    if (!token) return Promise.resolve();
    guardarPreferenciaDoAparelho(CHAVE_TOKEN_AVISOS, null);
    return fetch(`${API_URL}/notificacoes/dispositivo/remover`, {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token })
    }).catch(() => null);
}

// O Firebase troca o token de tempos em tempos: com o aviso ligado, cada entrada no app confirma o atual.
function renovarAvisosDeConvidados() {
    if (!avisosDeConvidadosDisponiveis() || !notificacoesDisponiveis() || lerPreferenciaDoAparelho(CHAVE_AVISOS_CONVIDADOS) !== '1') return;
    registrarAvisosDeConvidados(false).catch(() => null);
}

async function alternarAvisosDeConvidados(caixa) {
    if (!avisosDeConvidadosDisponiveis()) return;
    const ligar = caixa.checked;
    caixa.disabled = true;
    try {
        if (!ligar) {
            guardarPreferenciaDoAparelho(CHAVE_AVISOS_CONVIDADOS, null);
            await removerAvisosDoServidor();
            return;
        }
        if (await registrarAvisosDeConvidados(true)) guardarPreferenciaDoAparelho(CHAVE_AVISOS_CONVIDADOS, '1');
        else showToast('Permita as notificações nas configurações do celular para receber os avisos.', 'error');
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        caixa.disabled = false;
        configurarAvisosDeConvidadosDoPerfil();
    }
}

async function abrirAvisoPendente() {
    if (!destinoDoAvisoPendente || !notificacoesDisponiveis() || !document.getElementById('main-view').classList.contains('active')) return;
    const { destino, titulo } = destinoDoAvisoPendente;
    destinoDoAvisoPendente = null;
    await abrirDestinoDaNotificacao(destino, titulo);
}

window.addEventListener('churras-aviso-aberto', evento => {
    const { destino, titulo } = evento.detail || {};
    if (typeof destino !== 'string') return;
    destinoDoAvisoPendente = { destino, titulo };
    abrirAvisoPendente();
});

window.addEventListener('churras-aviso-recebido', () => carregarNotificacoes());
