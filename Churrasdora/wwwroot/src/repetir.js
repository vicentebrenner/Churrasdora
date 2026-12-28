// "Repetir churrasco": cria outro com as mesmas pessoas e os mesmos itens, só com data nova. Testes em tests/repetir.test.js.

let churrascoRepetindo = null;
let repetindoChurrasco = false;

function corpoParaRepetir(churras, dataEvento) {
    const { id: _convidadosId, dataCriacao: _convidadosData, ...convidados } = churras.convidados;
    const { id: _configuracaoId, dataCriacao: _configuracaoData, ...configuracao } = churras.configuracao;
    return {
        nomeEvento: churras.nomeEvento,
        dataEvento: dataEvento || null,
        localEvento: churras.localEvento || null,
        latitude: churras.latitude ?? null,
        longitude: churras.longitude ?? null,
        horarioEvento: churras.horarioEvento || null,
        duracaoHoras: churras.duracaoHoras ?? null,
        convidados,
        configuracao
    };
}

function abrirRepetirChurrasco(churras) {
    churrascoRepetindo = churras;
    document.getElementById('repetir-nome').textContent = churras.nomeEvento;
    const data = document.getElementById('repetir-data');
    data.value = '';
    data.min = hojeEmIso();
    document.getElementById('repetir-convidados').checked = true;
    mostrarErroRepetir('');
    document.getElementById('repetir-modal').classList.add('active');
}

function fecharRepetirChurrasco() {
    if (repetindoChurrasco) return;
    document.getElementById('repetir-modal').classList.remove('active');
    churrascoRepetindo = null;
}

function mostrarErroRepetir(texto) {
    const erro = document.getElementById('repetir-erro');
    erro.textContent = texto;
    erro.hidden = !texto;
    document.getElementById('repetir-data').setAttribute('aria-invalid', String(!!texto));
}

async function confirmarRepetirChurrasco(evento) {
    evento?.preventDefault();
    const original = churrascoRepetindo;
    if (!original || repetindoChurrasco) return;
    const campo = document.getElementById('repetir-data');
    if (campo.validity.badInput || (campo.value && campo.value < hojeEmIso())) {
        mostrarErroRepetir('Escolha uma data de hoje em diante.');
        campo.focus();
        return;
    }
    const comConvidados = document.getElementById('repetir-convidados').checked;
    const botao = document.getElementById('repetir-confirmar');
    repetindoChurrasco = true;
    botao.disabled = true;
    mostrarErroRepetir('');
    try {
        const novo = await chamarApiChurrasco('', 'POST', corpoParaRepetir(original, campo.value));
        if (!novo) return;
        let aviso = ['Churrasco repetido. Confira a lista.', 'success'];
        if (comConvidados) {
            try {
                await chamarApiChurrasco(`/${novo.id}/convidados/copiar`, 'POST', { de: original.id });
            } catch (e) {
                aviso = ['O churrasco foi criado, mas não consegui copiar os convidados.', 'error'];
            }
        }
        medir('churrasco_repetido');
        repetindoChurrasco = false;
        fecharRepetirChurrasco();
        reiniciarFiltroHistorico();
        carregarHistorico();
        abrirDetalhes(novo, true);
        showToast(...aviso);
    } catch (e) {
        mostrarErroRepetir(e.message);
    } finally {
        repetindoChurrasco = false;
        botao.disabled = false;
        if (!currentToken) fecharRepetirChurrasco();
    }
}
