// Previsão do tempo do churrasco (card #88). Carregado ANTES de app.js; usa API_URL, currentToken, showToast, pontoDoChurrasco
// e churrascoExibindoModal do app só em tempo de execução. O servidor devolve a previsão do dia e do horário do churrasco.

const climasBuscados = new Map();
const VALIDADE_DO_CLIMA_MS = 30 * 60 * 1000;
const CHANCE_DE_CHUVA_ALTA = 40;

function consultaDeClima(churras) {
    const ponto = pontoDoChurrasco(churras);
    if (!ponto || !churras?.dataEvento) return null;
    const parametros = new URLSearchParams({ lat: ponto.latitude, lng: ponto.longitude, data: churras.dataEvento });
    if (churras.horarioEvento) parametros.set('hora', churras.horarioEvento);
    if (churras.duracaoHoras) parametros.set('duracao', churras.duracaoHoras);
    return parametros.toString();
}

// Devolve { temperatura, chuva } ou nulo (sem ponto, sem data, fora dos ~16 dias ou serviço fora do ar): nesses casos o app segue sem previsão.
function buscarClima(churras) {
    if (modoVisitante || !currentToken) return Promise.resolve(null);
    const consulta = consultaDeClima(churras);
    if (!consulta) return Promise.resolve(null);
    if (!climasBuscados.has(consulta)) {
        const busca = fetch(`${API_URL}/clima?${consulta}`, { headers: { 'Authorization': `Bearer ${currentToken}` } })
            .then(resposta => resposta.ok ? resposta.json() : null)
            .then(corpo => corpo?.disponivel ? { temperatura: Number(corpo.temperatura), minima: Number(corpo.minima), maxima: Number(corpo.maxima), chuva: Number(corpo.chuva) } : null)
            .catch(() => null);
        climasBuscados.set(consulta, busca);
        busca.then(clima => {
            if (!clima) climasBuscados.delete(consulta);
        });
        setTimeout(() => climasBuscados.delete(consulta), VALIDADE_DO_CLIMA_MS);
    }
    return climasBuscados.get(consulta);
}

// Faixa de temperatura durante o churrasco ("19–23°C"); uma só quando mínima e máxima são iguais.
function textoDaTemperatura(clima) {
    return clima.minima === clima.maxima ? `${clima.maxima}°C` : `${clima.minima}–${clima.maxima}°C`;
}

function linhaDeClima(icone, texto) {
    return `<div class="detalhes-info-linha"><span class="material-symbols-outlined">${icone}</span>${texto}</div>`;
}

function renderizarClimaNosDetalhes(churras, clima) {
    const caixa = document.getElementById('detalhes-clima');
    if (!caixa) return;
    const linhas = [];
    if (clima) {
        linhas.push(linhaDeClima(clima.chuva >= CHANCE_DE_CHUVA_ALTA ? 'rainy' : 'thermostat', `Previsão para o churrasco: ${textoDaTemperatura(clima)} · ${clima.chuva}% de chuva`));
    }
    const ajuste = Number(churras.ajusteCalorPercentual) || 0;
    if (ajuste > 0) {
        const temperatura = Number(churras.temperaturaNoCalculo);
        linhas.push(linhaDeClima('local_bar', `+${ajuste}% de bebidas por causa do calor${temperatura ? ` (média de ${temperatura}°C prevista no cálculo)` : ''}`));
    }
    caixa.innerHTML = linhas.length ? `<div class="material-card section-card detalhes-info-card">${linhas.join('')}</div>` : '';
}

async function carregarClimaNosDetalhes(churras, avisar) {
    renderizarClimaNosDetalhes(churras, null);
    const clima = await buscarClima(churras);
    if (!clima || churrascoExibindoModal?.id !== churras.id) return;
    renderizarClimaNosDetalhes(churras, clima);
    if (avisar) {
        showToast(`Para esse dia nesse endereço está marcando ${clima.chuva}% de chuva e ${textoDaTemperatura(clima)}.`, 'success', 7000, clima.chuva >= CHANCE_DE_CHUVA_ALTA ? 'rainy' : 'thermostat');
    }
}

async function linhaDeClimaParaTexto(churras) {
    const clima = await buscarClima(churras);
    return clima ? `🌡️ Previsão: ${textoDaTemperatura(clima)}, ${clima.chuva}% de chuva\n` : '';
}
