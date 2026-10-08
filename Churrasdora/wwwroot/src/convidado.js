// Página pública do convidado (convidado.html): confirma presença e acompanha a aprovação do anfitrião. Sem login:
// o token do link vem no fragmento (#token), que o navegador nunca manda para o servidor nem em Referer.
(function () {
    'use strict';

    const API = '/api/publico/churrasco/';
    const FORMATO_TOKEN = /^[A-Za-z0-9_-]{32}$/;
    const CATEGORIAS = ['Carnes Bovinas', 'Carnes de Frango', 'Carnes Suínas', 'Petiscos', 'Outros', 'Bebidas', 'Molhos', 'Temperos', 'Cordeiro'];

    const $ = id => document.getElementById(id);
    const token = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    const chaveSalva = `churras_convite_${token}`;

    let salvo = null;

    function lerSalvo() {
        try {
            const dado = JSON.parse(localStorage.getItem(chaveSalva));
            return dado && typeof dado.id === 'string' ? dado : null;
        } catch (e) {
            return null;
        }
    }

    function gravarSalvo(dado) {
        salvo = dado;
        try {
            localStorage.setItem(chaveSalva, JSON.stringify(dado));
        } catch (e) { /* sem armazenamento: só não lembra a resposta ao reabrir */ }
    }

    function esquecerSalvo() {
        salvo = null;
        try {
            localStorage.removeItem(chaveSalva);
        } catch (e) { /* ignora */ }
    }

    function mostrar(...ids) {
        ['cv-carregando', 'cv-erro', 'cv-evento', 'cv-form', 'cv-leva', 'cv-status'].forEach(id => { $(id).hidden = !ids.includes(id); });
    }

    function mostrarErro(texto) {
        $('cv-erro-texto').textContent = texto;
        mostrar('cv-erro');
    }

    async function chamar(caminho, metodo = 'GET', corpo = null) {
        let resposta;
        try {
            resposta = await fetch(`${API}${token}${caminho}`, {
                method: metodo,
                headers: corpo ? { 'Content-Type': 'application/json' } : {},
                body: corpo ? JSON.stringify(corpo) : undefined
            });
        } catch (e) {
            const erro = new Error('Sem conexão. Verifique a internet e tente de novo.');
            erro.status = 0;
            throw erro;
        }
        const json = await resposta.json().catch(() => null);
        if (!resposta.ok) {
            const erro = new Error(json?.mensagem || 'Não foi possível concluir. Tente de novo.');
            erro.status = resposta.status;
            throw erro;
        }
        return json;
    }

    function preencherEvento(dados) {
        evento = dados;
        $('cv-nome-evento').textContent = dados.nomeEvento;
        const campos = [['cv-data', dataLegivel(dados.dataEvento)], ['cv-hora', dados.horarioEvento ? `${dados.horarioEvento}h` : ''], ['cv-local', dados.localEvento || '']];
        campos.forEach(([id, texto]) => {
            $(id).hidden = !texto;
            $(id).querySelector('.cv-detalhe-texto').textContent = texto;
        });
        document.title = `${dados.nomeEvento} | Confirme sua presença`;
    }

    function dataLegivel(data) {
        if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return '';
        const d = new Date(`${data}T12:00:00`);
        return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    }

    function tipoSelecionado() {
        const marcado = document.querySelector('input[name="cv-tipo"]:checked');
        return marcado ? Number(marcado.value) : null;
    }

    function ajustarAlcool() {
        const crianca = tipoSelecionado() === 2;
        $('cv-opcao-alcool').hidden = crianca;
        if (crianca) $('cv-nao-alcool').checked = false;
    }

    function abrirFormulario() {
        $('cv-nome').value = salvo?.nome || '';
        const tipo = document.querySelector(`input[name="cv-tipo"][value="${salvo?.tipo ?? ''}"]`);
        document.querySelectorAll('input[name="cv-tipo"]').forEach(r => { r.checked = false; });
        if (tipo) tipo.checked = true;
        $('cv-nao-carne').checked = !!salvo?.naoComeCarne;
        $('cv-nao-alcool').checked = !!salvo?.naoBebeAlcool;
        ajustarAlcool();
        $('cv-form-erro').hidden = true;
        mostrar('cv-evento', 'cv-form');
    }

    function mostrarStatus(status, nome) {
        const textos = {
            pendente: ['check_circle', 'cv-ok', 'Resposta enviada!', 'Pronto, a sua parte está feita. O anfitrião confirma no app dele. Pode fechar esta página.'],
            aprovado: ['check_circle', 'cv-ok', 'Presença confirmada!', `Te vemos no churrasco, ${nome}.`],
            recusado: ['info', 'cv-neutro', 'Sua presença não foi confirmada', 'O anfitrião não aceitou esta resposta. Se foi engano, é só falar com ele.']
        };
        const [icone, classe, titulo, texto] = textos[status] || textos.pendente;
        $('cv-status-icone').textContent = icone;
        $('cv-status-icone').className = `material-symbols-outlined cv-status-icone ${classe}`;
        $('cv-status-titulo').textContent = titulo;
        $('cv-status-texto').textContent = texto;
        $('cv-corrigir').hidden = status === 'aprovado';
        $('cv-corrigir').textContent = status === 'recusado' ? 'Responder de novo' : 'Corrigir minha resposta';
        $('cv-agenda').hidden = status === 'recusado' || !dadosDaAgenda();
        const levando = (salvo?.leva || []);
        $('cv-status-leva').hidden = status === 'recusado' || levando.length === 0;
        $('cv-status-leva').textContent = levando.length ? `Você vai levar: ${levando.join(', ')}` : '';
        $('cv-editar-leva').hidden = status === 'recusado';
        $('cv-editar-leva').textContent = levando.length ? 'Mudar o que vou levar' : 'Escolher o que vou levar';
        mostrar('cv-evento', 'cv-status');
    }

    let evento = null;
    let itensDaLeva = [];

    // Agenda: horário "flutuante" (sem fuso), igual ao app do anfitrião; sem horário vira evento de dia inteiro.
    function dadosDaAgenda() {
        const data = /^(\d{4})-(\d{2})-(\d{2})/.exec(evento?.dataEvento || '');
        if (!data) return null;
        const hora = /^(\d{1,2}):(\d{2})/.exec(evento.horarioEvento || '');
        const inicio = Date.UTC(+data[1], +data[2] - 1, +data[3], hora ? +hora[1] : 0, hora ? +hora[2] : 0);
        const horas = Number(evento.duracaoHoras) > 0 ? Number(evento.duracaoHoras) : 4;
        const fim = hora ? inicio + horas * 3600000 : inicio + 86400000;
        const formatar = ms => {
            const d = new Date(ms);
            const p = n => String(n).padStart(2, '0');
            const dia = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}`;
            return hora ? `${dia}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}00` : dia;
        };
        const linhas = ['Presença confirmada pelo Churrasdora.'];
        if (salvo?.leva?.length) linhas.push('', `🍖 Eu vou levar: ${salvo.leva.join(', ')}`);
        return { diaInteiro: !hora, inicio: formatar(inicio), fim: formatar(fim), titulo: evento.nomeEvento || 'Churrasco', local: evento.localEvento || '', descricao: linhas.join('\n') };
    }

    function escaparIcs(texto) {
        return String(texto).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
    }

    // Linhas do .ics têm no máximo 75 bytes; as seguintes começam com um espaço.
    function dobrarIcs(linha) {
        const codificador = new TextEncoder();
        let saida = '';
        let atual = '';
        let bytes = 0;
        for (const caractere of linha) {
            const tamanho = codificador.encode(caractere).length;
            if (bytes + tamanho > 75) {
                saida += atual + '\r\n ';
                atual = '';
                bytes = 1;
            }
            atual += caractere;
            bytes += tamanho;
        }
        return saida + atual;
    }

    function gerarIcs(d) {
        const agora = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
        const quando = (nome, valor) => d.diaInteiro ? `${nome};VALUE=DATE:${valor}` : `${nome}:${valor}`;
        const linhas = [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Churrasdora//PT-BR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
            `UID:${(salvo?.id || Date.now())}@churrasdora-convidado`, `DTSTAMP:${agora}`,
            quando('DTSTART', d.inicio), quando('DTEND', d.fim),
            `SUMMARY:${escaparIcs(d.titulo)}`,
            ...(d.local ? [`LOCATION:${escaparIcs(d.local)}`] : []),
            `DESCRIPTION:${escaparIcs(d.descricao)}`,
            'END:VEVENT', 'END:VCALENDAR'
        ];
        return linhas.map(dobrarIcs).join('\r\n') + '\r\n';
    }

    function abrirGoogleAgenda(d) {
        const params = new URLSearchParams({ action: 'TEMPLATE', text: d.titulo, dates: `${d.inicio}/${d.fim}`, details: d.descricao });
        if (d.local) params.set('location', d.local);
        window.open(`https://calendar.google.com/calendar/render?${params}`, '_blank', 'noopener');
    }

    function baixarIcs(d) {
        const url = URL.createObjectURL(new Blob([gerarIcs(d)], { type: 'text/calendar;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'churrasco.ics';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    // iPhone e Mac abrem o .ics direto na Agenda; nos demais o caminho mais curto é o Google Agenda.
    const prefereIcs = /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent);

    function adicionarNaAgenda(forcarIcs) {
        const d = dadosDaAgenda();
        if (!d) return;
        if (forcarIcs || prefereIcs) baixarIcs(d);
        else abrirGoogleAgenda(d);
    }

    function nomeDaChave(chave) {
        return chave.slice(chave.indexOf('|') + 1);
    }

    const ROTULOS_MODO = ['Dividir com todos', 'Por minha conta', 'Dividir, sem troco'];
    const DICAS_MODO = [
        'O valor entra na conta de todos e o que passar da sua parte volta para você.',
        'Você não cobra nada: o item sai da conta e a parte de todos diminui.',
        'O valor abate a sua parte. Se passar dela, a sobra ajuda a pagar a dos outros.'
    ];

    // Como cada item marcado entra na conta; a escolha de um item desmarcado fica guardada, mas não é enviada.
    let detalhesLeva = new Map();
    let chavesDosDetalhes = [];

    function lerValor(texto) {
        const limpo = String(texto).replace(/[^\d.,]/g, '');
        if (!limpo) return NaN;
        if (limpo.includes(',')) return Number(limpo.replace(/\./g, '').replace(',', '.'));
        return Number(/^\d{1,3}(\.\d{3})+$/.test(limpo) ? limpo.replace(/\./g, '') : limpo);
    }

    function desenharDetalhesLeva() {
        const alvo = $('cv-leva-detalhes');
        alvo.textContent = '';
        chavesDosDetalhes = [...document.querySelectorAll('#cv-leva-lista input:checked')].map(c => c.value);
        if (chavesDosDetalhes.length > 0) {
            const titulo = document.createElement('h3');
            titulo.className = 'cv-leva-grupo';
            titulo.textContent = 'Como entra na conta';
            alvo.appendChild(titulo);
        }
        chavesDosDetalhes.forEach((chave, indice) => {
            const estado = detalhesLeva.get(chave) || { modo: null, custo: '' };
            const bloco = document.createElement('div');
            bloco.className = 'cv-leva-detalhe';

            const nome = document.createElement('strong');
            nome.className = 'cv-leva-detalhe-nome';
            nome.textContent = nomeDaChave(chave);

            const modos = document.createElement('div');
            modos.className = 'cv-segmentado cv-modos';
            modos.setAttribute('role', 'radiogroup');
            modos.setAttribute('aria-label', `Como ${nomeDaChave(chave)} entra na conta`);
            ROTULOS_MODO.forEach((rotulo, modo) => {
                const label = document.createElement('label');
                const radio = document.createElement('input');
                radio.type = 'radio';
                radio.name = `cv-modo-${indice}`;
                radio.checked = estado.modo === modo;
                radio.addEventListener('change', () => {
                    detalhesLeva.set(chave, { custo: '', ...detalhesLeva.get(chave), modo });
                    desenharDetalhesLeva();
                    const campo = $(`cv-custo-${indice}`);
                    if (campo) campo.focus({ preventScroll: true });
                });
                const texto = document.createElement('span');
                texto.textContent = rotulo;
                label.append(radio, texto);
                modos.appendChild(label);
            });
            bloco.append(nome, modos);

            if (estado.modo !== null) {
                const dica = document.createElement('p');
                dica.className = 'cv-nota';
                dica.textContent = DICAS_MODO[estado.modo];
                bloco.appendChild(dica);
            }
            if (estado.modo === 0 || estado.modo === 2) {
                const campo = document.createElement('div');
                campo.className = 'cv-custo';
                const rotulo = document.createElement('label');
                rotulo.className = 'cv-campo';
                rotulo.htmlFor = `cv-custo-${indice}`;
                rotulo.textContent = 'Quanto você gastou (R$)';
                const entrada = document.createElement('input');
                entrada.type = 'text';
                entrada.id = `cv-custo-${indice}`;
                entrada.inputMode = 'decimal';
                entrada.autocomplete = 'off';
                entrada.maxLength = 12;
                entrada.value = estado.custo;
                entrada.addEventListener('input', () => {
                    detalhesLeva.set(chave, { modo: null, ...detalhesLeva.get(chave), custo: entrada.value });
                    entrada.removeAttribute('aria-invalid');
                });
                campo.append(rotulo, entrada);
                bloco.appendChild(campo);
            }
            alvo.appendChild(bloco);
        });
    }

    // Detalhes dos itens marcados que tiveram um jeito escolhido; nulo (e aviso na tela) se faltar o quanto gastou.
    function lerDetalhesLeva() {
        const resultado = [];
        for (let indice = 0; indice < chavesDosDetalhes.length; indice++) {
            const chave = chavesDosDetalhes[indice];
            const estado = detalhesLeva.get(chave);
            if (!estado || estado.modo === null) continue;
            if (estado.modo === 1) {
                resultado.push({ chave, modo: 1, custo: null });
                continue;
            }
            const custo = lerValor(estado.custo);
            if (!(custo >= 0.01 && custo <= 100000)) {
                const campo = $(`cv-custo-${indice}`);
                campo.setAttribute('aria-invalid', 'true');
                campo.focus();
                $('cv-leva-erro').textContent = `Informe quanto você gastou em ${nomeDaChave(chave)}, entre R$ 0,01 e R$ 100.000,00.`;
                $('cv-leva-erro').hidden = false;
                return null;
            }
            resultado.push({ chave, modo: estado.modo, custo: Math.round(custo * 100) / 100 });
        }
        return resultado;
    }

    function montarLeva(itens, levo, detalhes) {
        const marcados = new Set(levo);
        detalhesLeva = new Map((detalhes || []).map(d => [d.chave, { modo: d.modo, custo: d.custo != null ? d.custo.toFixed(2).replace('.', ',') : '' }]));
        const lista = $('cv-leva-lista');
        lista.textContent = '';
        CATEGORIAS.forEach((rotulo, indice) => {
            const doGrupo = itens.filter(i => i.categoria === indice).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
            if (doGrupo.length === 0) return;
            const grupo = document.createElement('div');
            const titulo = document.createElement('h3');
            titulo.className = 'cv-leva-grupo';
            titulo.textContent = rotulo;
            const pilulas = document.createElement('div');
            pilulas.className = 'cv-pilulas';
            doGrupo.forEach(item => {
                const rotuloItem = document.createElement('label');
                rotuloItem.className = 'cv-pilula';
                const caixa = document.createElement('input');
                caixa.type = 'checkbox';
                caixa.value = item.chave;
                caixa.checked = marcados.has(item.chave);
                const texto = document.createElement('span');
                texto.textContent = item.nome;
                if (item.outroLeva) {
                    const aviso = document.createElement('small');
                    aviso.textContent = 'alguém já leva';
                    texto.appendChild(aviso);
                }
                rotuloItem.append(caixa, texto);
                pilulas.appendChild(rotuloItem);
            });
            grupo.append(titulo, pilulas);
            lista.appendChild(grupo);
        });
        desenharDetalhesLeva();
    }

    // Tela 2: o que a pessoa vai levar. Sem itens na lista de compras, vai direto para o status.
    async function abrirLeva() {
        if (!salvo) return;
        try {
            const resposta = await chamar(`/itens?convidado=${encodeURIComponent(salvo.id)}`);
            itensDaLeva = resposta.itens || [];
            if (itensDaLeva.length === 0) {
                await consultarAndamento(false);
                return;
            }
            montarLeva(itensDaLeva, resposta.levo || [], resposta.detalhes || []);
            $('cv-leva-erro').hidden = true;
            mostrar('cv-evento', 'cv-leva');
        } catch (e) {
            if (e.status === 404) {
                esquecerSalvo();
                abrirFormulario();
                return;
            }
            await consultarAndamento(false);
        }
    }

    async function salvarLeva(chaves, levaDetalhes) {
        const botoes = [$('cv-leva-salvar'), $('cv-leva-pular')];
        botoes.forEach(b => { b.disabled = true; });
        $('cv-leva-erro').hidden = true;
        try {
            const resposta = await chamar(`/convidados/${encodeURIComponent(salvo.id)}/leva`, 'PUT', { leva: chaves, levaDetalhes });
            const nomes = (resposta.levo || []).map(nomeDaChave);
            gravarSalvo({ ...salvo, leva: nomes });
            await consultarAndamento(false);
        } catch (e) {
            $('cv-leva-erro').textContent = e.message;
            $('cv-leva-erro').hidden = false;
        } finally {
            botoes.forEach(b => { b.disabled = false; });
        }
    }

    async function consultarAndamento(silencioso) {
        if (!salvo) return;
        try {
            const andamento = await chamar(`/convidados/${encodeURIComponent(salvo.id)}`);
            mostrarStatus(andamento.status, andamento.nome);
        } catch (e) {
            if (e.status === 404 && !silencioso) {
                esquecerSalvo();
                abrirFormulario();
            } else if (!silencioso) {
                mostrarStatus('pendente', salvo.nome);
            }
        }
    }

    async function enviar(evento) {
        evento.preventDefault();
        const erro = $('cv-form-erro');
        const nome = $('cv-nome').value.trim().replace(/\s+/g, ' ');
        const tipo = tipoSelecionado();
        if (!nome) return falhar('Digite seu nome.');
        if (tipo === null) return falhar('Escolha se você é homem, mulher ou criança.');

        const dados = {
            id: salvo?.id,
            nome,
            tipo,
            naoComeCarne: $('cv-nao-carne').checked,
            naoBebeAlcool: tipo !== 2 && $('cv-nao-alcool').checked
        };
        const botao = $('cv-enviar');
        botao.disabled = true;
        erro.hidden = true;
        try {
            const resposta = await chamar('/convidados', 'POST', dados);
            gravarSalvo({ id: resposta.id, nome, tipo, naoComeCarne: dados.naoComeCarne, naoBebeAlcool: dados.naoBebeAlcool, leva: salvo?.id === resposta.id ? salvo.leva : [] });
            await abrirLeva();
        } catch (e) {
            falhar(e.message);
        } finally {
            botao.disabled = false;
        }
    }

    function falhar(texto) {
        const erro = $('cv-form-erro');
        erro.textContent = texto;
        erro.hidden = false;
    }

    async function iniciar() {
        setTimeout(() => { if (!$('cv-carregando').hidden) $('cv-demora').hidden = false; }, 4000);

        if (!FORMATO_TOKEN.test(token)) {
            mostrarErro('Este link parece incompleto. Peça ao anfitrião para enviar de novo.');
            return;
        }

        $('cv-form').addEventListener('submit', enviar);
        document.querySelectorAll('input[name="cv-tipo"]').forEach(r => r.addEventListener('change', ajustarAlcool));
        $('cv-corrigir').addEventListener('click', abrirFormulario);
        $('cv-editar-leva').addEventListener('click', abrirLeva);
        $('cv-agenda-botao').addEventListener('click', () => adicionarNaAgenda(false));
        $('cv-agenda-outra').addEventListener('click', () => adicionarNaAgenda(true));
        $('cv-leva-lista').addEventListener('change', desenharDetalhesLeva);
        $('cv-leva-salvar').addEventListener('click', () => {
            $('cv-leva-erro').hidden = true;
            const detalhes = lerDetalhesLeva();
            if (detalhes) salvarLeva([...document.querySelectorAll('#cv-leva-lista input:checked')].map(c => c.value), detalhes);
        });
        $('cv-leva-pular').addEventListener('click', () => salvarLeva([], []));

        try {
            const evento = await chamar('');
            preencherEvento(evento);
            salvo = lerSalvo();
            if (salvo) await consultarAndamento(false);
            if (!salvo) abrirFormulario();
        } catch (e) {
            mostrarErro(e.status === 404 ? 'Este link não está mais ativo. Peça um novo ao anfitrião.' : e.message);
        }
    }

    iniciar();
}());
