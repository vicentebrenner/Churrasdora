// Mapa do local do churrasco (cards #86 e #120): o mapa fica dentro do passo Evento, com sugestões enquanto a pessoa digita no campo Local,
// toque ou arraste do pino e "minha localização". O ponto vale direto, sem botão de salvar. Carregado ANTES de app.js; usa showToast, escapeHtml,
// API_URL, currentToken e logout do app só em tempo de execução. O Leaflet (lib/leaflet) só é baixado quando o passo Evento é aberto.

let pontoLocal = null;
let mapaLeaflet = null;
let marcadorMapa = null;
let carregandoLeaflet = null;
let mapaPosicionado = false;
let enderecoAutomatico = null;
let ultimaConsultaDoMapa = '';
let lugaresMapa = [];
let pedidoDeBusca = 0;
let geracaoDoMapa = 0;
let esperaDaBusca = null;

const CENTRO_PADRAO_MAPA = [-14.235, -51.925];
const ZOOM_PADRAO_MAPA = 4;
const ZOOM_PONTO_MAPA = 16;
const ESPERA_DA_BUSCA_MS = 450;

const arredondarCoordenada = valor => Math.round(valor * 1e6) / 1e6;

function urlDoMapa(ponto) {
    return `https://www.google.com/maps/search/?api=1&query=${ponto.latitude},${ponto.longitude}`;
}

function pontoDoChurrasco(churras) {
    return churras?.latitude != null && churras?.longitude != null ? { latitude: churras.latitude, longitude: churras.longitude } : null;
}

function definirPontoLocal(ponto) {
    pontoLocal = ponto;
    atualizarControlesDoMapa();
    if (mapaLeaflet) desenharPinoDoPonto();
}

function atualizarControlesDoMapa() {
    const botao = document.getElementById('btn-mapa-local');
    if (botao) {
        botao.classList.toggle('marcado', !!pontoLocal);
        const texto = pontoLocal ? 'Local marcado no mapa. Tocar para buscar de novo' : 'Buscar o local no mapa';
        botao.title = texto;
        botao.setAttribute('aria-label', texto);
    }
    const botaoDoMapa = document.getElementById('btn-mapa-acao');
    if (botaoDoMapa && !botaoDoMapa.disabled) {
        const { icone, texto } = acaoDoBotaoDoMapa(!!pontoLocal);
        botaoDoMapa.firstElementChild.textContent = icone;
        document.getElementById('btn-mapa-acao-texto').textContent = texto;
    }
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

// Pino do Churrasdora (gota laranja com chama): desenho próprio em SVG, sem imagem para baixar. A ponta da gota fica em (22, 51) dos 44 x 53 px.
const SVG_DO_PINO = '<svg viewBox="0 0 48 58" width="44" height="53" aria-hidden="true">'
    + '<path fill="#FF4E00" d="M24 2C13.5 2 5 10.3 5 20.6c0 13.3 19 35.4 19 35.4s19-22.1 19-35.4C43 10.3 34.5 2 24 2z"/>'
    + '<path fill="#fff" d="M24 6C26 11 31 14 31 20.5C31 24.8 28 27.5 24 27.5C20 27.5 17 24.8 17 20.5C17 17.5 18.5 15.8 20 13.8C20.5 16.5 21.5 17.5 22.8 17.5C22 13.5 22.5 10 24 6z"/>'
    + '<path fill="#FFC24A" d="M24 16C25.2 18.8 27.2 19.8 27.2 22.8C27.2 24.8 25.8 25.8 24 25.8C22.2 25.8 20.8 24.8 20.8 22.8C20.8 20.8 22.6 19.6 24 16z"/>'
    + '</svg>';

function iconeDoPino() {
    return window.L.divIcon({
        className: 'mapa-pino',
        html: SVG_DO_PINO,
        iconSize: [44, 53],
        iconAnchor: [22, 51]
    });
}

const enderecosBuscados = new Map();

function buscarEnderecoDoPonto(ponto) {
    if (modoVisitante || !currentToken) return Promise.resolve(null);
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

// Põe o endereço do ponto no campo Local, só se ele está vazio ou ainda tem o endereço que o mapa colocou: o que a pessoa escreveu fica.
async function preencherEnderecoDoPonto(ponto) {
    const campo = document.getElementById('localEvento');
    if (!campoAceitaEndereco(campo.value, enderecoAutomatico)) return;
    const endereco = await buscarEnderecoDoPonto(ponto);
    const mesmoPonto = pontoLocal?.latitude === ponto.latitude && pontoLocal?.longitude === ponto.longitude;
    if (!endereco || !mesmoPonto || !campoAceitaEndereco(campo.value, enderecoAutomatico)) return;
    campo.value = textoDoLocal(endereco);
    enderecoAutomatico = campo.value;
}

function desenharPinoDoPonto() {
    if (!pontoLocal) {
        marcadorMapa?.remove();
        marcadorMapa = null;
        return;
    }
    const posicao = [pontoLocal.latitude, pontoLocal.longitude];
    if (marcadorMapa) {
        marcadorMapa.setLatLng(posicao);
        return;
    }
    marcadorMapa = window.L.marker(posicao, { draggable: true, icon: iconeDoPino(), keyboard: false }).addTo(mapaLeaflet);
    marcadorMapa.on('dragend', () => {
        const { lat, lng } = marcadorMapa.getLatLng();
        marcarPontoNoMapa(lat, lng, false, true);
    });
}

function marcarPontoNoMapa(latitude, longitude, aproximar, preencherEndereco) {
    const ponto = { latitude: arredondarCoordenada(latitude), longitude: arredondarCoordenada(longitude) };
    definirPontoLocal(ponto);
    if (aproximar && mapaLeaflet) mapaLeaflet.setView([ponto.latitude, ponto.longitude], Math.max(mapaLeaflet.getZoom(), ZOOM_PONTO_MAPA));
    if (preencherEndereco) preencherEnderecoDoPonto(ponto);
}

function criarMapa() {
    mapaLeaflet = window.L.map('mapa-leaflet', { center: CENTRO_PADRAO_MAPA, zoom: ZOOM_PADRAO_MAPA, worldCopyJump: true, attributionControl: false });
    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(mapaLeaflet);
    window.L.control.attribution({ prefix: false, position: 'bottomright' }).addTo(mapaLeaflet);
    mapaLeaflet.on('click', evento => marcarPontoNoMapa(evento.latlng.lat, evento.latlng.lng, false, true));
}

// Chamada quando o passo Evento aparece: só então baixa o Leaflet e monta o mapa (o contêiner precisa estar visível para ter tamanho).
async function iniciarMapaInline() {
    if (modoVisitante || !currentToken) return;
    if (!document.getElementById('mapa-leaflet')) return;
    try {
        await carregarLeaflet();
    } catch (e) {
        showToast(e.message, 'error');
        return;
    }
    if (!mapaLeaflet) criarMapa();
    mapaLeaflet.invalidateSize();
    desenharPinoDoPonto();
    if (pontoLocal) {
        mapaLeaflet.setView([pontoLocal.latitude, pontoLocal.longitude], ZOOM_PONTO_MAPA);
        mapaPosicionado = true;
    } else if (!mapaPosicionado) {
        mapaLeaflet.setView(CENTRO_PADRAO_MAPA, ZOOM_PADRAO_MAPA);
        mapaPosicionado = true;
    }
}

function limparSugestoesDoMapa() {
    clearTimeout(esperaDaBusca);
    pedidoDeBusca++;
    document.getElementById('mapa-resultados').innerHTML = '';
}

// Zera a busca e o endereço automático ao começar outro churrasco ou sair da conta.
function reiniciarBuscaDoLocal() {
    geracaoDoMapa++;
    enderecoAutomatico = null;
    ultimaConsultaDoMapa = '';
    mapaPosicionado = false;
    limparSugestoesDoMapa();
}

function removerPontoMapa() {
    definirPontoLocal(null);
    showToast('Pino do mapa removido.');
}

// Botão único abaixo do mapa: tira o pino quando existe; sem pino, usa a localização do aparelho.
function acaoDoMapa() {
    if (acaoDoBotaoDoMapa(!!pontoLocal).acao === 'tirar') removerPontoMapa();
    else usarMinhaLocalizacao();
}

function usarMinhaLocalizacao() {
    if (modoVisitante || !currentToken) return;
    if (!navigator.geolocation) {
        showToast('Este aparelho não informa a localização. Toque no mapa para marcar.', 'error');
        return;
    }
    const minhaGeracao = geracaoDoMapa;
    const botao = document.getElementById('btn-mapa-acao');
    const texto = document.getElementById('btn-mapa-acao-texto');
    botao.disabled = true;
    botao.setAttribute('aria-busy', 'true');
    texto.textContent = 'Buscando...';
    const terminar = () => {
        botao.disabled = false;
        botao.removeAttribute('aria-busy');
        atualizarControlesDoMapa();
    };
    navigator.geolocation.getCurrentPosition(
        posicao => {
            terminar();
            if (minhaGeracao !== geracaoDoMapa) return;
            marcarPontoNoMapa(posicao.coords.latitude, posicao.coords.longitude, true, true);
        },
        erro => {
            terminar();
            if (minhaGeracao !== geracaoDoMapa) return;
            showToast(erro.code === 1
                ? 'Sem permissão de localização. Toque no mapa para marcar o local.'
                : 'Não consegui pegar a sua localização. Toque no mapa para marcar o local.', 'error');
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
}

// Busca sozinha enquanto a pessoa digita no campo Local (espera ela parar um instante, e nunca repete a mesma busca).
function aoDigitarLocal() {
    clearTimeout(esperaDaBusca);
    const consulta = consultaDeLugar(document.getElementById('localEvento').value);
    if (consulta.length < 3) {
        ultimaConsultaDoMapa = '';
        limparSugestoesDoMapa();
        return;
    }
    if (!podeBuscarLugar(consulta, ultimaConsultaDoMapa)) return;
    esperaDaBusca = setTimeout(() => buscarLugarNoMapa(false), ESPERA_DA_BUSCA_MS);
}

// O ícone ao lado do campo busca na hora o que está escrito.
function buscarLocalNoMapa() {
    const campo = document.getElementById('localEvento');
    if (consultaDeLugar(campo.value).length < 3) {
        campo.focus();
        return;
    }
    buscarLugarNoMapa(true);
}

async function buscarLugarNoMapa(forcar) {
    clearTimeout(esperaDaBusca);
    const consulta = consultaParaBuscar(document.getElementById('localEvento').value);
    const lista = document.getElementById('mapa-resultados');
    if (!forcar && !podeBuscarLugar(consulta, ultimaConsultaDoMapa)) return;
    ultimaConsultaDoMapa = consulta;
    const meuPedido = ++pedidoDeBusca;
    const avisoDeEspera = setTimeout(() => {
        if (meuPedido === pedidoDeBusca && !lista.children.length) lista.innerHTML = '<p class="mapa-aviso">Buscando...</p>';
    }, 500);
    try {
        const lugares = await chamarApiGeocodificar(consulta);
        if (meuPedido !== pedidoDeBusca) return;
        lugaresMapa = lugaresParaSugerir(lugares);
        lista.innerHTML = lugaresMapa.length === 0
            ? '<p class="mapa-aviso">Nada encontrado. Pode seguir com o que escreveu ou tocar no mapa.</p>'
            : lugaresMapa.map((l, i) => `<button type="button" class="mapa-resultado" onclick="escolherLugarDoMapa(${i})"><span class="material-symbols-outlined" aria-hidden="true">location_on</span><span>${escapeHtml(l.nome)}</span></button>`).join('');
    } catch (e) {
        if (meuPedido === pedidoDeBusca) lista.innerHTML = `<p class="mapa-aviso">${escapeHtml(e.message)}</p>`;
    } finally {
        clearTimeout(avisoDeEspera);
    }
}

async function chamarApiGeocodificar(consulta) {
    if (modoVisitante || !currentToken) return [];
    let res;
    try {
        res = await fetch(`${API_URL}/geocodificar?q=${encodeURIComponent(consulta)}`, { headers: { 'Authorization': `Bearer ${currentToken}` } });
    } catch (e) {
        throw new Error('Sem conexão. Tente de novo.');
    }
    if (res.status === 401) {
        logout('Sua sessão expirou. Faça login novamente.', true);
        throw new Error('Sessão expirada.');
    }
    const corpo = await res.json().catch(() => null);
    if (!res.ok) throw new Error(corpo?.mensagem || 'Não consegui buscar agora. Toque no mapa para marcar.');
    return corpo;
}

function escolherLugarDoMapa(indice) {
    const lugar = lugaresMapa[indice];
    if (!lugar) return;
    const campo = document.getElementById('localEvento');
    campo.value = textoDoLocal(lugar.nome);
    enderecoAutomatico = campo.value;
    ultimaConsultaDoMapa = consultaDeLugar(campo.value);
    limparSugestoesDoMapa();
    marcarPontoNoMapa(lugar.latitude, lugar.longitude, true, false);
}

document.getElementById('localEvento')?.addEventListener('input', aoDigitarLocal);
