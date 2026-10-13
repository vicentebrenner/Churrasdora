// Regras puras do mapa do passo Evento (sem DOM), testadas em tests/local-mapa.test.js. Carrega antes de mapa.js.

const LIMITE_SUGESTOES_MAPA = 5;
const MINIMO_BUSCA_MAPA = 3;
const MAXIMO_BUSCA_MAPA = 120;

function consultaDeLugar(texto) {
    return String(texto ?? '').replace(/\s+/g, ' ').trim();
}

function podeBuscarLugar(texto, ultimaConsulta = '') {
    const consulta = consultaDeLugar(texto);
    return consulta.length >= MINIMO_BUSCA_MAPA && consulta.length <= MAXIMO_BUSCA_MAPA && consulta !== consultaDeLugar(ultimaConsulta);
}

// O servidor aceita no máximo 120 caracteres na busca, e o nome de uma sugestão escolhida pode ser maior.
function consultaParaBuscar(texto) {
    return consultaDeLugar(texto).slice(0, MAXIMO_BUSCA_MAPA);
}

function lugaresParaSugerir(lugares, limite = LIMITE_SUGESTOES_MAPA) {
    const noMundo = l => l && typeof l.nome === 'string' && l.nome
        && Number.isFinite(l.latitude) && Math.abs(l.latitude) <= 90
        && Number.isFinite(l.longitude) && Math.abs(l.longitude) <= 180;
    const validos = (lugares || []).filter(noMundo);
    return validos.filter((l, i) => validos.findIndex(outro => outro.nome === l.nome) === i).slice(0, Math.max(0, limite));
}

// O endereço achado pelo mapa só entra no campo se ele está vazio ou ainda tem o endereço que o próprio mapa colocou.
function campoAceitaEndereco(textoDoCampo, enderecoAutomatico) {
    const atual = String(textoDoCampo ?? '').trim();
    return !atual || (enderecoAutomatico != null && atual === String(enderecoAutomatico).trim());
}

// O botão único abaixo do mapa: com pino (de qualquer origem) tira o pino; sem pino pede a localização do aparelho.
function acaoDoBotaoDoMapa(temPino) {
    return temPino
        ? { acao: 'tirar', icone: 'location_off', texto: 'Tirar pino' }
        : { acao: 'localizar', icone: 'my_location', texto: 'Usar minha localização' };
}
