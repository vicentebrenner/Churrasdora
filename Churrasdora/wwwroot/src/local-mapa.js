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

function lugaresParaSugerir(lugares, limite = LIMITE_SUGESTOES_MAPA) {
    const validos = (lugares || []).filter(l => l && l.nome && Number.isFinite(l.latitude) && Number.isFinite(l.longitude));
    return validos.filter((l, i) => validos.findIndex(outro => outro.nome === l.nome) === i).slice(0, limite);
}

// O endereço achado pelo mapa só entra no campo se ele está vazio ou ainda tem o endereço que o próprio mapa colocou.
function campoAceitaEndereco(textoDoCampo, enderecoAutomatico) {
    const atual = String(textoDoCampo ?? '').trim();
    return !atual || (enderecoAutomatico != null && atual === String(enderecoAutomatico).trim());
}

// O botão único abaixo do mapa: "Tirar pino" só quando o pino é automático (localização do aparelho ou sugestão escolhida); senão pede a localização.
function acaoDoBotaoDoMapa(pinoAutomatico) {
    return pinoAutomatico
        ? { acao: 'tirar', icone: 'location_off', texto: 'Tirar pino' }
        : { acao: 'localizar', icone: 'my_location', texto: 'Usar minha localização' };
}
