// Página pública do convidado (convidado.html): confirma presença e acompanha a aprovação do anfitrião. Sem login:
// o token do link vem no fragmento (#token), que o navegador nunca manda para o servidor nem em Referer.
(function () {
    'use strict';

    const API = '/api/publico/churrasco/';
    const FORMATO_TOKEN = /^[A-Za-z0-9_-]{32}$/;
    const INTERVALO_MS = 15000;
    const LIMITE_CONSULTA_MS = 40 * 60 * 1000;

    const $ = id => document.getElementById(id);
    const token = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    const chaveSalva = `churras_convite_${token}`;

    let salvo = null;
    let temporizador = null;
    let consultandoDesde = 0;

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
        ['cv-carregando', 'cv-erro', 'cv-evento', 'cv-form', 'cv-status'].forEach(id => { $(id).hidden = !ids.includes(id); });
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

    function preencherEvento(evento) {
        $('cv-nome-evento').textContent = evento.nomeEvento;
        const campos = [['cv-data', dataLegivel(evento.dataEvento)], ['cv-hora', evento.horarioEvento ? `${evento.horarioEvento}h` : ''], ['cv-local', evento.localEvento || '']];
        campos.forEach(([id, texto]) => {
            $(id).hidden = !texto;
            $(id).querySelector('.cv-detalhe-texto').textContent = texto;
        });
        document.title = `${evento.nomeEvento} | Confirme sua presença`;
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
        pararConsulta();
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
            pendente: ['hourglass_top', 'cv-espera', 'Resposta enviada', 'Agora é só aguardar o anfitrião aprovar. Esta página atualiza sozinha.'],
            aprovado: ['check_circle', 'cv-ok', 'Presença confirmada!', `Te vemos no churrasco, ${nome}.`],
            recusado: ['error', 'cv-alerta', 'Não foi possível confirmar', 'Fale com o anfitrião para entender o motivo.']
        };
        const [icone, classe, titulo, texto] = textos[status] || textos.pendente;
        $('cv-status-icone').textContent = icone;
        $('cv-status-icone').className = `material-symbols-outlined cv-status-icone ${classe}`;
        $('cv-status-titulo').textContent = titulo;
        $('cv-status-texto').textContent = texto;
        $('cv-corrigir').hidden = status === 'aprovado';
        $('cv-corrigir').textContent = status === 'recusado' ? 'Enviar de novo' : 'Corrigir minha resposta';
        $('cv-atualizar').hidden = status !== 'pendente';
        mostrar('cv-evento', 'cv-status');
        if (status === 'pendente') iniciarConsulta();
        else pararConsulta();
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

    function iniciarConsulta() {
        if (temporizador) return;
        consultandoDesde = Date.now();
        temporizador = setInterval(() => {
            if (document.hidden) return;
            if (Date.now() - consultandoDesde > LIMITE_CONSULTA_MS) {
                pararConsulta();
                return;
            }
            consultarAndamento(true);
        }, INTERVALO_MS);
    }

    function pararConsulta() {
        if (temporizador) clearInterval(temporizador);
        temporizador = null;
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
            gravarSalvo({ id: resposta.id, nome, tipo, naoComeCarne: dados.naoComeCarne, naoBebeAlcool: dados.naoBebeAlcool });
            mostrarStatus(resposta.status, nome);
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
        $('cv-atualizar').addEventListener('click', () => consultarAndamento(false));
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && temporizador) consultarAndamento(true);
        });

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
