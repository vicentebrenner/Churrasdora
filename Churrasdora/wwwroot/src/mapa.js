// Mapa do local do churrasco (card #86): janela com o mapa para marcar, mover e remover o ponto. Carregado ANTES de app.js;
// usa showToast, escapeHtml e chamarApiChurrasco/API_URL do app só em tempo de execução. O Leaflet (lib/leaflet) só é baixado ao abrir o mapa.

let pontoLocal = null;
let rascunhoMapa = null;
let mapaLeaflet = null;
let marcadorMapa = null;
let carregandoLeaflet = null;

const CENTRO_PADRAO_MAPA = [-14.235, -51.925];
const ZOOM_PADRAO_MAPA = 4;
const ZOOM_PONTO_MAPA = 16;

const arredondarCoordenada = valor => Math.round(valor * 1e6) / 1e6;

function urlDoMapa(ponto) {
    return `https://www.google.com/maps/search/?api=1&query=${ponto.latitude},${ponto.longitude}`;
}

function pontoDoChurrasco(churras) {
    return churras?.latitude != null && churras?.longitude != null ? { latitude: churras.latitude, longitude: churras.longitude } : null;
}

function definirPontoLocal(ponto) {
    pontoLocal = ponto;
    const botao = document.getElementById('btn-mapa-local');
    if (!botao) return;
    botao.classList.toggle('marcado', !!ponto);
    const texto = ponto ? 'Local marcado no mapa. Tocar para alterar' : 'Marcar o local no mapa';
    botao.title = texto;
    botao.setAttribute('aria-label', texto);
}

function carregarLeaflet() {
    if (window.L) return Promise.resolve();
    if (!carregandoLeaflet) {
        carregandoLeaflet = new Promise((resolve, reject) => {
            const estilo = document.createElement('link');
            estilo.rel = 'stylesheet';
            estilo.href = 'lib/leaflet/leaflet.css?v=1.9.4';
            document.head.appendChild(estilo);
            const script = document.createElement('script');
            script.src = 'lib/leaflet/leaflet.js?v=1.9.4';
            script.onload = resolve;
            script.onerror = () => {
                carregandoLeaflet = null;
                script.remove();
                estilo.remove();
                reject(new Error('Não consegui carregar o mapa. Tente de novo.'));
            };
            document.head.appendChild(script);
        });
    }
    return carregandoLeaflet;
}

function iconeDoPino() {
    return window.L.divIcon({
        className: 'mapa-pino',
        html: '<span class="material-symbols-outlined" aria-hidden="true">location_on</span>',
        iconSize: [44, 44],
        iconAnchor: [22, 42]
    });
}

const enderecosBuscados = new Map();
let esperaDoEndereco = null;

// Começa a buscar o endereço assim que o pino é colocado, para já estar pronto quando a pessoa tocar em Salvar.
function adiantarEnderecoDoPonto() {
    clearTimeout(esperaDoEndereco);
    if (!rascunhoMapa) return;
    const ponto = rascunhoMapa;
    esperaDoEndereco = setTimeout(() => buscarEnderecoDoPonto(ponto), 500);
}

function buscarEnderecoDoPonto(ponto) {
    const chave = `${ponto.latitude},${ponto.longitude}`;
    if (!enderecosBuscados.has(chave)) {
        const busca = fetch(`${API_URL}/geocodificar/reverso?lat=${ponto.latitude}&lng=${ponto.longitude}`, { headers: { 'Authorization': `Bearer ${currentToken}` } })
            .then(resposta => resposta.ok ? resposta.json() : null)
            .then(corpo => corpo?.endereco || null)
            .catch(() => null);
        enderecosBuscados.set(chave, busca);
        busca.then(endereco => {
            if (!endereco) enderecosBuscados.delete(chave);
        });
        if (enderecosBuscados.size > 20) enderecosBuscados.delete(enderecosBuscados.keys().next().value);
    }
    return enderecosBuscados.get(chave);
}

function atualizarBotoesDoMapa() {
    document.getElementById('btn-mapa-remover').hidden = !rascunhoMapa;
}

function reajustarMapa() {
    setTimeout(() => mapaLeaflet?.invalidateSize(), 50);
}

function colocarPinoNoMapa(latitude, longitude, aproximar) {
    rascunhoMapa = { latitude: arredondarCoordenada(latitude), longitude: arredondarCoordenada(longitude) };
    const posicao = [rascunhoMapa.latitude, rascunhoMapa.longitude];
    if (marcadorMapa) {
        marcadorMapa.setLatLng(posicao);
    } else {
        marcadorMapa = window.L.marker(posicao, { draggable: true, icon: iconeDoPino(), keyboard: false }).addTo(mapaLeaflet);
        marcadorMapa.on('dragend', () => {
            const { lat, lng } = marcadorMapa.getLatLng();
            rascunhoMapa = { latitude: arredondarCoordenada(lat), longitude: arredondarCoordenada(lng) };
            adiantarEnderecoDoPonto();
        });
    }
    if (aproximar) mapaLeaflet.setView(posicao, Math.max(mapaLeaflet.getZoom(), ZOOM_PONTO_MAPA));
    atualizarBotoesDoMapa();
    adiantarEnderecoDoPonto();
}

function tirarPinoDoMapa() {
    clearTimeout(esperaDoEndereco);
    rascunhoMapa = null;
    if (marcadorMapa) {
        marcadorMapa.remove();
        marcadorMapa = null;
    }
    atualizarBotoesDoMapa();
}

function criarMapa() {
    mapaLeaflet = window.L.map('mapa-leaflet', { center: CENTRO_PADRAO_MAPA, zoom: ZOOM_PADRAO_MAPA, worldCopyJump: true, attributionControl: false });
    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(mapaLeaflet);
    window.L.control.attribution({ prefix: false, position: 'bottomright' }).addTo(mapaLeaflet);
    mapaLeaflet.on('click', evento => colocarPinoNoMapa(evento.latlng.lat, evento.latlng.lng, false));
}

async function abrirMapaLocal() {
    document.getElementById('mapa-modal').classList.add('active');
    document.getElementById('mapa-resultados').innerHTML = '';
    document.getElementById('mapa-busca').value = document.getElementById('localEvento').value.trim();
    try {
        await carregarLeaflet();
    } catch (e) {
        fecharMapaLocal();
        showToast(e.message, 'error');
        return;
    }
    if (!mapaLeaflet) criarMapa();
    tirarPinoDoMapa();
    mapaLeaflet.invalidateSize();
    if (pontoLocal) {
        colocarPinoNoMapa(pontoLocal.latitude, pontoLocal.longitude, false);
        mapaLeaflet.setView([pontoLocal.latitude, pontoLocal.longitude], ZOOM_PONTO_MAPA);
    } else {
        mapaLeaflet.setView(CENTRO_PADRAO_MAPA, ZOOM_PADRAO_MAPA);
    }
}

function fecharMapaLocal() {
    document.getElementById('mapa-modal').classList.remove('active');
}

let enderecoAutomatico = null;

let resolverTrocaDeEndereco = null;

function perguntarTrocaDeEndereco(escrito, encontrado) {
    document.getElementById('mapa-endereco-escrito').textContent = escrito;
    document.getElementById('mapa-endereco-encontrado').textContent = encontrado;
    document.getElementById('mapa-endereco-modal').classList.add('active');
    return new Promise(resolve => { resolverTrocaDeEndereco = resolve; });
}

function responderTrocaDeEndereco(sim) {
    document.getElementById('mapa-endereco-modal').classList.remove('active');
    const resolver = resolverTrocaDeEndereco;
    resolverTrocaDeEndereco = null;
    if (resolver) resolver(sim);
}

// Escreve o endereço do ponto no campo do local. Se a pessoa já digitou outro texto, pergunta antes de trocar.
async function preencherEnderecoDoPonto(ponto) {
    const campo = document.getElementById('localEvento');
    try {
        const endereco = await buscarEnderecoDoPonto(ponto);
        const mesmoPonto = () => pontoLocal?.latitude === ponto.latitude && pontoLocal?.longitude === ponto.longitude;
        if (!endereco || !mesmoPonto()) return;
        const atual = campo.value.trim();
        if (atual && atual !== enderecoAutomatico) {
            if (atual.toLowerCase() === endereco.toLowerCase()) return;
            const trocar = await perguntarTrocaDeEndereco(atual, endereco);
            if (!trocar || !mesmoPonto()) return;
        }
        campo.value = endereco;
        enderecoAutomatico = endereco;
        showToast('Endereço preenchido pelo mapa.');
    } catch (e) { /* sem endereço: o ponto vale do mesmo jeito */ }
}

let enderecoRecusado = null;
let resolverLugarEncontrado = null;

function perguntarLugarEncontrado(nome) {
    document.getElementById('mapa-lugar-nome').textContent = nome;
    document.getElementById('mapa-lugar-modal').classList.add('active');
    return new Promise(resolve => { resolverLugarEncontrado = resolve; });
}

// resposta: 'sim', 'mapa' ou 'cancelar'
function responderLugarEncontrado(resposta) {
    document.getElementById('mapa-lugar-modal').classList.remove('active');
    const resolver = resolverLugarEncontrado;
    resolverLugarEncontrado = null;
    if (resolver) resolver(resposta);
}

function esquecerEnderecoRecusado() {
    enderecoRecusado = null;
}

const buscasDeEndereco = new Map();

function buscarLugaresDoEndereco(texto) {
    if (!buscasDeEndereco.has(texto)) {
        const busca = chamarApiGeocodificar(texto);
        buscasDeEndereco.set(texto, busca);
        busca.catch(() => buscasDeEndereco.delete(texto));
        if (buscasDeEndereco.size > 10) buscasDeEndereco.delete(buscasDeEndereco.keys().next().value);
    }
    return buscasDeEndereco.get(texto);
}

// Ao sair do campo do local, já procura o endereço digitado, para o "É esse o lugar?" aparecer na hora ao salvar.
document.getElementById('localEvento')?.addEventListener('blur', () => {
    const texto = document.getElementById('localEvento').value.trim();
    if (pontoLocal || texto.length < 8 || texto === enderecoRecusado) return;
    buscarLugaresDoEndereco(texto).catch(() => {});
});

// Sem ponto no mapa, tenta achar o lugar pelo endereço digitado e pergunta se é esse. Devolve false quando o salvamento não deve seguir
// (a pessoa cancelou ou foi marcar no mapa); nunca aceita o primeiro resultado sem confirmação.
async function procurarPontoDoEndereco() {
    if (pontoLocal) return true;
    const texto = document.getElementById('localEvento').value.trim();
    if (texto.length < 8 || texto === enderecoRecusado) return true;
    let lugares;
    try {
        lugares = await buscarLugaresDoEndereco(texto);
    } catch (e) {
        return true;
    }
    const lugar = lugares?.[0];
    if (!lugar) return true;
    const resposta = await perguntarLugarEncontrado(lugar.nome);
    if (resposta === 'cancelar') return false;
    if (resposta === 'sim') {
        definirPontoLocal({ latitude: arredondarCoordenada(lugar.latitude), longitude: arredondarCoordenada(lugar.longitude) });
        return true;
    }
    enderecoRecusado = texto;
    abrirMapaLocal();
    return false;
}

async function salvarPontoMapa() {
    const ponto = rascunhoMapa;
    definirPontoLocal(ponto);
    fecharMapaLocal();
    if (ponto) await preencherEnderecoDoPonto(ponto);
}

function removerPontoMapa() {
    definirPontoLocal(null);
    tirarPinoDoMapa();
    fecharMapaLocal();
    showToast('Ponto do mapa removido.');
}

function usarMinhaLocalizacao() {
    if (!navigator.geolocation) {
        showToast('Este aparelho não informa a localização. Toque no mapa para marcar.', 'error');
        return;
    }
    const botao = document.getElementById('btn-mapa-gps');
    const texto = document.getElementById('btn-mapa-gps-texto');
    botao.disabled = true;
    texto.textContent = 'Buscando...';
    const terminar = () => {
        botao.disabled = false;
        texto.textContent = 'Minha localização';
    };
    navigator.geolocation.getCurrentPosition(
        posicao => {
            terminar();
            colocarPinoNoMapa(posicao.coords.latitude, posicao.coords.longitude, true);
        },
        erro => {
            terminar();
            showToast(erro.code === 1
                ? 'Sem permissão de localização. Toque no mapa para marcar o local.'
                : 'Não consegui pegar a sua localização. Toque no mapa para marcar o local.', 'error');
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
}

let lugaresMapa = [];
let pedidoDeBusca = 0;
let esperaDaBusca = null;

// Busca sozinha enquanto a pessoa digita (espera ela parar um instante); Enter e a lupa buscam na hora.
function aoDigitarBuscaMapa() {
    clearTimeout(esperaDaBusca);
    const consulta = document.getElementById('mapa-busca').value.trim();
    if (consulta.length < 3) {
        pedidoDeBusca++;
        document.getElementById('mapa-resultados').innerHTML = '';
        reajustarMapa();
        return;
    }
    esperaDaBusca = setTimeout(() => buscarLugarNoMapa(), 450);
}

async function buscarLugarNoMapa(evento) {
    evento?.preventDefault();
    clearTimeout(esperaDaBusca);
    const campo = document.getElementById('mapa-busca');
    const consulta = campo.value.trim();
    const lista = document.getElementById('mapa-resultados');
    if (consulta.length < 3) {
        lista.innerHTML = '<p class="mapa-aviso">Digite pelo menos 3 letras.</p>';
        return;
    }
    const meuPedido = ++pedidoDeBusca;
    const avisoDeEspera = setTimeout(() => {
        if (meuPedido === pedidoDeBusca && !lista.children.length) lista.innerHTML = '<p class="mapa-aviso">Buscando...</p>';
    }, 500);
    try {
        const lugares = await chamarApiGeocodificar(consulta);
        if (meuPedido !== pedidoDeBusca) return;
        lugaresMapa = lugares.filter((l, i) => lugares.findIndex(o => o.nome === l.nome) === i);
        lista.innerHTML = lugaresMapa.length === 0
            ? '<p class="mapa-aviso">Nada encontrado. Tente outro nome ou toque no mapa.</p>'
            : lugaresMapa.map((l, i) => `<button type="button" class="mapa-resultado" onclick="escolherLugarDoMapa(${i})"><span class="material-symbols-outlined" aria-hidden="true">location_on</span><span>${escapeHtml(l.nome)}</span></button>`).join('');
    } catch (e) {
        if (meuPedido === pedidoDeBusca) lista.innerHTML = `<p class="mapa-aviso">${escapeHtml(e.message)}</p>`;
    } finally {
        clearTimeout(avisoDeEspera);
        if (meuPedido === pedidoDeBusca) reajustarMapa();
    }
}

async function chamarApiGeocodificar(consulta) {
    let res;
    try {
        res = await fetch(`${API_URL}/geocodificar?q=${encodeURIComponent(consulta)}`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
    } catch (e) {
        throw new Error('Sem conexão. Tente de novo.');
    }
    if (res.status === 401) {
        logout('Sua sessão expirou. Faça login novamente.');
        throw new Error('Sessão expirada.');
    }
    const corpo = await res.json().catch(() => null);
    if (!res.ok) throw new Error(corpo?.mensagem || 'Não consegui buscar agora. Toque no mapa para marcar.');
    return corpo;
}

function escolherLugarDoMapa(indice) {
    const lugar = lugaresMapa[indice];
    if (!lugar) return;
    clearTimeout(esperaDaBusca);
    pedidoDeBusca++;
    document.getElementById('mapa-resultados').innerHTML = '';
    reajustarMapa();
    colocarPinoNoMapa(lugar.latitude, lugar.longitude, true);
}
