const CHAVE_RASCUNHO_VISITANTE = 'churras_rascunho_visitante';
const VALIDADE_RASCUNHO_VISITANTE = 7 * 24 * 60 * 60 * 1000;

function corpoRascunhoVisitante(corpo) {
    if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)
        || typeof corpo.nomeEvento !== 'string' || corpo.nomeEvento.length > 100
        || !corpo.convidados || typeof corpo.convidados !== 'object' || Array.isArray(corpo.convidados)
        || !corpo.configuracao || typeof corpo.configuracao !== 'object' || Array.isArray(corpo.configuracao)) return null;
    const convidados = {};
    for (const campo of ['homens', 'mulheres', 'criancas', 'naoBebemHomens', 'naoBebemMulheres', 'naoComemCarneHomens', 'naoComemCarneMulheres', 'naoComemCarneCriancas', 'naoBebemAlcool', 'naoComemCarne']) {
        const valor = corpo.convidados[campo] ?? 0;
        if (!Number.isInteger(valor) || valor < 0 || valor > 5000) return null;
        convidados[campo] = valor;
    }
    const total = convidados.homens + convidados.mulheres + convidados.criancas;
    if (total < 1 || total > 5000) return null;
    const configuracao = {};
    for (const campo of ['cortesBovinos', 'cortesSuinos', 'cortesFrango', 'cortesCordeiro', 'petiscos', 'bebidas', 'itensExtras', 'molhos', 'temperos']) {
        const valores = corpo.configuracao[campo] ?? [];
        if (!Array.isArray(valores) || valores.length > 100 || valores.some(v => !Number.isInteger(v) || v < 0 || v > 100)) return null;
        configuracao[campo] = [...valores];
    }
    if (corpo.configuracao.produtosGenericos != null
        && (!Array.isArray(corpo.configuracao.produtosGenericos) || corpo.configuracao.produtosGenericos.length)) return null;
    configuracao.produtosGenericos = [];
    configuracao.calcularCarvao = corpo.configuracao.calcularCarvao !== false;
    configuracao.usarHistorico = false;
    configuracao.margemExtra = corpo.configuracao.margemExtra ?? 0;
    if (!Number.isFinite(configuracao.margemExtra) || configuracao.margemExtra < 0 || configuracao.margemExtra > 100) return null;
    const dataEvento = corpo.dataEvento || null;
    const horarioEvento = corpo.horarioEvento || null;
    const duracaoHoras = corpo.duracaoHoras ?? null;
    if (dataEvento != null && (typeof dataEvento !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dataEvento))) return null;
    if (horarioEvento != null && (typeof horarioEvento !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horarioEvento))) return null;
    if (duracaoHoras != null && (!Number.isInteger(duracaoHoras) || duracaoHoras < 1 || duracaoHoras > 72)) return null;
    return { nomeEvento: corpo.nomeEvento, dataEvento, horarioEvento, duracaoHoras, isNoite: corpo.isNoite === true,
        localEvento: null, latitude: null, longitude: null, convidados, configuracao };
}

function guardarRascunho(corpo, agora) {
    try {
        const valido = corpoRascunhoVisitante(corpo);
        const data = new Date(agora).getTime();
        if (!valido || !Number.isFinite(data)) return false;
        localStorage.setItem(CHAVE_RASCUNHO_VISITANTE, JSON.stringify({ corpo: valido, criadoEm: new Date(data).toISOString() }));
        return true;
    } catch (e) { return false; }
}

function lerRascunho(agora) {
    try {
        const salvo = JSON.parse(localStorage.getItem(CHAVE_RASCUNHO_VISITANTE));
        const data = typeof salvo?.criadoEm === 'string' ? new Date(salvo.criadoEm).getTime() : NaN;
        const idade = new Date(agora).getTime() - data;
        const corpo = corpoRascunhoVisitante(salvo?.corpo);
        if (!corpo || !Number.isFinite(idade) || idade < 0 || idade >= VALIDADE_RASCUNHO_VISITANTE) {
            limparRascunho();
            return null;
        }
        return corpo;
    } catch (e) { limparRascunho(); return null; }
}

// O que a pessoa marcou na mini calculadora da página inicial (inicio.html). Vale uma vez só.
function lerDadosDaPaginaInicial() {
    try {
        const corpo = corpoRascunhoVisitante(JSON.parse(sessionStorage.getItem('churras_inicio')));
        sessionStorage.removeItem('churras_inicio');
        return corpo;
    } catch (e) { return null; }
}

function limparRascunho() {
    try { localStorage.removeItem(CHAVE_RASCUNHO_VISITANTE); } catch (e) { return; }
}
