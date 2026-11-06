function churrascoRealizado(dataEvento, horarioEvento, duracaoHoras, agora) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataEvento || '')) return false;
    const data = new Date(`${dataEvento}T00:00:00-03:00`);
    const instante = new Date(agora).getTime();
    if (!Number.isFinite(data.getTime()) || !Number.isFinite(instante)
        || new Date(data.getTime() - 3 * 3600000).toISOString().slice(0, 10) !== dataEvento) return false;
    const hoje = new Date(instante - 3 * 3600000).toISOString().slice(0, 10);
    if (dataEvento < hoje) return true;
    if (dataEvento !== hoje || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horarioEvento || '')) return false;
    const inicio = new Date(`${dataEvento}T${horarioEvento}:00-03:00`).getTime();
    const duracao = Number(duracaoHoras) > 0 ? Number(duracaoHoras) : 4;
    return instante >= inicio + duracao * 3600000;
}

function resumoComoFoi(listaDeCompras) {
    const itens = (listaDeCompras || []).filter(i => !i.avulso);
    function somar(lista) {
        const r = { planejado: 0, comprado: 0, sobrou: 0, faltou: 0, respondidos: 0, total: lista.length };
        for (const item of lista) {
            const quantidade = Number(item.quantidade) || 0;
            const valor = Number(item.valorAproximado) || 0;
            const comprada = item.comprado ? quantidade : (Number(item.quantidadeComprada) || 0);
            const respondeu = item.quantidadeSobra != null || item.faltou === true;
            r.planejado += valor;
            r.comprado += quantidade > 0 ? valor * comprada / quantidade : 0;
            r.sobrou += respondeu && quantidade > 0 ? valor * (item.quantidadeSobra || 0) / quantidade : 0;
            r.faltou += item.faltou ? 1 : 0;
            r.respondidos += respondeu ? 1 : 0;
        }
        return r;
    }
    function grupo(lista) {
        const r = somar(lista);
        const unidades = new Set(lista.map(i => i.unidadeMedida));
        if (unidades.size === 1) {
            r.unidade = lista[0].unidadeMedida;
            r.quantidades = {
                planejado: lista.reduce((s, i) => s + i.quantidade, 0),
                comprado: lista.reduce((s, i) => s + (i.comprado ? i.quantidade : i.quantidadeComprada || 0), 0),
                sobrou: lista.reduce((s, i) => s + (i.quantidadeSobra || 0), 0)
            };
        }
        return r;
    }
    return { ...somar(itens), carnes: grupo(itens.filter(i => [0, 1, 2, 8].includes(i.categoria))), bebidas: grupo(itens.filter(i => i.categoria === 5)) };
}

function textoAjusteHistorico(ajustes) {
    const grupos = ['carnes', 'bebidas', 'petiscos'].filter(g => Number.isInteger(ajustes?.[g]?.percentual)
        && ajustes[g].percentual !== 0 && ajustes[g].baseadoEm >= 2);
    if (!grupos.length) return '';
    const bases = new Set(grupos.map(g => ajustes[g].baseadoEm));
    const percentual = valor => `${valor < 0 ? '−' : '+'}${Math.abs(valor)}%`;
    const lista = grupos.map(g => `${g} ${percentual(ajustes[g].percentual)}${bases.size > 1 ? ` (com base em ${ajustes[g].baseadoEm} churrascos)` : ''}`);
    const texto = lista.length === 1 ? lista[0] : `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;
    return `${texto}${bases.size === 1 ? `, com base em ${ajustes[grupos[0]].baseadoEm} churrascos` : ''}.`;
}

// Frase curta para quem escolheu "Meu histórico": quanto comprar a menos/mais e por quê.
// Ex.: "Com base no seu histórico, recomendamos comprar 15% menos de carnes: sobrou nos seus últimos 4 churrascos."
function explicacaoAjusteHistorico(ajustes) {
    const grupos = ['carnes', 'bebidas', 'petiscos'].filter(g => Number.isInteger(ajustes?.[g]?.percentual)
        && ajustes[g].percentual !== 0 && ajustes[g].baseadoEm >= 2);
    if (!grupos.length) return '';
    const partes = grupos.map(g => `${Math.abs(ajustes[g].percentual)}% ${ajustes[g].percentual < 0 ? 'menos' : 'mais'} de ${g}`);
    const lista = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}`;
    const bases = new Set(grupos.map(g => ajustes[g].baseadoEm));
    const sinais = new Set(grupos.map(g => Math.sign(ajustes[g].percentual)));
    const churrascos = bases.size === 1 ? `seus últimos ${[...bases][0]} churrascos` : 'seus churrascos anteriores';
    const motivo = sinais.size > 1 ? `com base nos ${churrascos}` : `${sinais.has(-1) ? 'sobrou' : 'faltou'} nos ${churrascos}`;
    return `Com base no seu histórico, recomendamos comprar ${lista}${sinais.size > 1 ? ', ' : ': '}${motivo}.`;
}
