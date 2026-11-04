// Página pública do convidado (convidado.html): confirma presença e acompanha a aprovação do anfitrião. Sem login:
// o token do link vem no fragmento (#token), que o navegador nunca manda para o servidor nem em Referer.
(function () {
    'use strict';

    const API = '/api/publico/churrasco/';
    const FORMATO_TOKEN = /^[A-Za-z0-9_-]{32}$/;
    const CATEGORIAS = ['Carnes Bovinas', 'Carnes de Frango', 'Carnes Suínas', 'Petiscos', 'Outros', 'Bebidas', 'Molhos', 'Temperos', 'Cordeiro'];

    const $ = id => document.getElementById(id);
    const token = lerTokenDoFragmento(location.hash);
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

    const TELAS = { 'cv-form': 'form', 'cv-leva': 'leva', 'cv-pagamento': 'pagamento', 'cv-status': 'status' };
    let telaAtual = null;
    let restaurando = false;

    // Cada tela vira uma entrada do histórico: o Voltar do navegador volta uma tela em vez de sair da página.
    function registrarTela(tela) {
        if (!restaurando) {
            if (telaAtual && telaAtual !== tela) history.pushState({ tela }, '');
            else history.replaceState({ tela }, '');
        }
        telaAtual = tela;
    }

    function mostrar(...ids) {
        ['cv-carregando', 'cv-erro', 'cv-evento', 'cv-form', 'cv-leva', 'cv-pagamento', 'cv-status'].forEach(id => { $(id).hidden = !ids.includes(id); });
        const tela = ids.map(id => TELAS[id]).find(Boolean);
        if (tela) registrarTela(tela);
    }

    window.addEventListener('popstate', async evento => {
        const tela = evento.state?.tela;
        if (!tela) return;
        restaurando = true;
        try {
            if (tela === 'form' || !salvo) abrirFormulario();
            else if (tela === 'leva') await abrirLeva();
            else if (tela === 'pagamento') await abrirPagamento();
            else await consultarAndamento(false);
        } finally {
            restaurando = false;
        }
    });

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
        if (dados.encerrado) avisarEncerramento();
        $('cv-nome-evento').textContent = dados.nomeEvento;
        const campos = [['cv-data', dataLegivel(dados.dataEvento)], ['cv-hora', dados.horarioEvento ? `${dados.horarioEvento}h` : ''], ['cv-local', dados.localEvento || '']];
        campos.forEach(([id, texto]) => {
            $(id).hidden = !texto;
            $(id).querySelector('.cv-detalhe-texto').textContent = texto;
        });
        const temPonto = Number.isFinite(dados.latitude) && Number.isFinite(dados.longitude);
        $('cv-mapa').hidden = !temPonto;
        if (temPonto) $('cv-mapa-link').href = `https://www.google.com/maps/search/?api=1&query=${dados.latitude},${dados.longitude}`;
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

    // O dono liga e desliga cada parte da página (Personalizar no app); sem a informação do servidor vale o padrão: presença, as duas preferências e a agenda.
    function opcoes() {
        return evento?.opcoes || { perguntaCarne: true, perguntaAlcool: true, leva: false, pagamento: false, agenda: true };
    }

    function ajustarAlcool() {
        const crianca = tipoSelecionado() === 2;
        $('cv-opcao-alcool').hidden = crianca || !opcoes().perguntaAlcool;
        if (crianca) $('cv-nao-alcool').checked = false;
        $('cv-opcao-carne').hidden = !opcoes().perguntaCarne;
        $('cv-preferencias').hidden = $('cv-opcao-carne').hidden && $('cv-opcao-alcool').hidden;
    }

    const MENSAGEM_ENCERRADO = 'As respostas deste convite foram encerradas pelo anfitrião.';

    function avisarEncerramento(texto = MENSAGEM_ENCERRADO) {
        evento.encerrado = true;
        $('cv-encerrado').hidden = false;
        $('cv-encerrado-texto').textContent = texto;
        $('cv-form').hidden = true;
        $('cv-corrigir').hidden = true;
    }

    function abrirFormulario() {
        if (evento?.encerrado) {
            avisarEncerramento();
            if (salvo) consultarAndamento(false);
            else mostrar('cv-evento');
            return;
        }
        $('cv-nome').value = salvo?.nome || '';
        const tipo = document.querySelector(`input[name="cv-tipo"][value="${salvo?.tipo ?? ''}"]`);
        document.querySelectorAll('input[name="cv-tipo"]').forEach(r => { r.checked = false; });
        if (tipo) tipo.checked = true;
        $('cv-nao-carne').checked = !!salvo?.naoComeCarne;
        $('cv-nao-alcool').checked = !!salvo?.naoBebeAlcool;
        ajustarAlcool();
        $('cv-form-erro').hidden = true;
        limparErroDoCampo('cv-nome', 'cv-nome-erro');
        limparErroDoCampo(null, 'cv-tipo-erro');
        mostrar('cv-evento', 'cv-form');
    }

    function mostrarStatus(status, nome, andamento) {
        const textos = {
            pendente: ['check_circle', 'cv-ok', 'Resposta enviada!', 'Falta só o anfitrião confirmar a sua presença, no app dele. Pode fechar esta página e voltar a este link depois para ver.'],
            aprovado: ['check_circle', 'cv-ok', 'Presença confirmada!', `Te vemos no churrasco, ${nome}.`],
            recusado: ['info', 'cv-neutro', 'Sua presença não foi confirmada', 'O anfitrião não aceitou esta resposta. Se foi engano, é só falar com ele.']
        };
        const [icone, classe, titulo, texto] = textos[status] || textos.pendente;
        $('cv-status-icone').textContent = icone;
        $('cv-status-icone').className = `material-symbols-outlined cv-status-icone ${classe}`;
        $('cv-status-titulo').textContent = titulo;
        $('cv-status-texto').textContent = texto;
        $('cv-corrigir').hidden = status === 'aprovado' || evento?.encerrado;
        $('cv-corrigir').textContent = status === 'recusado' ? 'Responder de novo' : 'Corrigir meu nome ou tipo';
        $('cv-agenda').hidden = status === 'recusado' || !opcoes().agenda || !dadosDaAgenda();
        const levando = opcoes().leva ? (salvo?.leva || []) : [];
        $('cv-status-leva').hidden = status === 'recusado' || levando.length === 0;
        $('cv-status-leva').textContent = levando.length ? `Você vai levar: ${levando.join(', ')}` : '';
        $('cv-editar-leva').hidden = status === 'recusado' || !opcoes().leva;
        $('cv-editar-leva').textContent = levando.length ? 'Mudar o que vou levar' : 'Escolher o que vou levar';
        const textoPagamento = {
            informado: 'Você avisou que pagou. O anfitrião vai conferir.',
            confirmado: 'Pagamento confirmado pelo anfitrião. Obrigado!',
            negado: 'O anfitrião não encontrou o pagamento. Confira o valor e tente de novo.'
        }[andamento?.pagamento];
        $('cv-status-pagamento').hidden = !textoPagamento || status === 'recusado';
        $('cv-status-pagamento').textContent = textoPagamento || '';
        $('cv-ver-pagamento').hidden = true;
        mostrar('cv-evento', 'cv-status');
    }

    let evento = null;
    let itensDaLeva = [];
    let itensNoServidor = 0;
    let desarmarPular = null;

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

    const OPCOES_MODO = [
        { titulo: 'Comprei e quero receber de volta', dica: 'Você pagou este item e o gasto entra na conta de todos. O que passar da sua parte, o anfitrião devolve para você.' },
        { titulo: 'É presente meu, ninguém paga', dica: 'Você não cobra nada por este item. Ele sai da conta e todo mundo paga um pouco menos.' },
        { titulo: 'Descontar só da minha parte', dica: 'O gasto só desconta da sua parte. Se passar dela, você não recebe a diferença: ela baixa a parte dos outros.' }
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
            titulo.textContent = 'Como acertar o gasto?';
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
            modos.setAttribute('aria-label', `Como acertar o gasto com ${nomeDaChave(chave)}`);
            OPCOES_MODO.forEach(({ titulo, dica }, modo) => {
                const label = document.createElement('label');
                const radio = document.createElement('input');
                radio.type = 'radio';
                radio.name = `cv-modo-${indice}`;
                radio.checked = estado.modo === modo;
                radio.addEventListener('change', () => {
                    $('cv-leva-erro').hidden = true;
                    detalhesLeva.set(chave, { custo: '', ...detalhesLeva.get(chave), modo });
                    desenharDetalhesLeva();
                    (document.getElementById(`cv-custo-${indice}`) || document.querySelector(`input[name="cv-modo-${indice}"]:checked`))?.focus({ preventScroll: true });
                });
                const texto = document.createElement('span');
                const forte = document.createElement('strong');
                forte.textContent = titulo;
                const pequeno = document.createElement('small');
                pequeno.id = `cv-modo-dica-${indice}-${modo}`;
                pequeno.textContent = dica;
                radio.setAttribute('aria-label', titulo);
                radio.setAttribute('aria-describedby', pequeno.id);
                texto.append(forte, pequeno);
                label.append(radio, texto);
                modos.appendChild(label);
            });
            bloco.append(nome, modos);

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
            if (!estado || estado.modo === null) {
                const grupo = document.querySelectorAll('#cv-leva-detalhes .cv-modos')[indice];
                grupo.classList.add('cv-invalido');
                grupo.setAttribute('aria-invalid', 'true');
                $('cv-leva-erro').textContent = `Escolha como acertar o gasto com ${nomeDaChave(chave)}.`;
                $('cv-leva-erro').hidden = false;
                grupo.scrollIntoView({ block: 'center', behavior: 'smooth' });
                grupo.querySelector('input')?.focus({ preventScroll: true });
                return null;
            }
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
    // Depois da presença: levar item e pagamento só entram se o dono ligou; senão vai direto para a tela de status.
    async function seguirParaPagamento() {
        if (opcoes().pagamento) await abrirPagamento();
        else await consultarAndamento(false);
    }

    async function seguirDepoisDaPresenca() {
        if (opcoes().leva) await abrirLeva();
        else await seguirParaPagamento();
    }

    async function abrirLeva() {
        if (!salvo) return;
        try {
            const resposta = await chamar(`/itens?convidado=${encodeURIComponent(salvo.id)}`);
            itensDaLeva = resposta.itens || [];
            itensNoServidor = (resposta.levo || []).length;
            if (itensDaLeva.length === 0) {
                await seguirParaPagamento();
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

    // Tela 3: valor estimado (o mesmo motor do app, rodando "como se já estivesse na lista"), QR Code do Pix se o dono liberou e "Já paguei".
    let pagamento = null;
    let carregandoQr = null;

    const emCentavosPag = valor => Math.round(valor * 100);
    const dinheiro = valor => `R$ ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    function carregarQr() {
        if (window.qrcode) return Promise.resolve();
        if (!carregandoQr) {
            carregandoQr = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'lib/qrcode.js?v=2.0.4';
                script.onload = resolve;
                script.onerror = () => {
                    carregandoQr = null;
                    script.remove();
                    reject(new Error('Não consegui carregar o QR Code.'));
                };
                document.head.appendChild(script);
            });
        }
        return carregandoQr;
    }

    function desenharQr(canvas, texto) {
        const qr = window.qrcode(0, 'M');
        qr.addData(texto);
        qr.make();
        const modulos = qr.getModuleCount();
        const passo = Math.max(4, Math.floor(560 / (modulos + 8)));
        const lado = passo * (modulos + 8);
        canvas.width = lado;
        canvas.height = lado;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, lado, lado);
        ctx.fillStyle = '#111111';
        for (let linha = 0; linha < modulos; linha++) {
            for (let coluna = 0; coluna < modulos; coluna++) {
                if (qr.isDark(linha, coluna)) ctx.fillRect((coluna + 4) * passo, (linha + 4) * passo, passo, passo);
            }
        }
    }

    function calcularMeuValor(dados) {
        if (dados.meuValor) return dados.meuValor;
        const c = dados.conta;
        const churras = { convidados: c.convidados, cobrarCriancas: c.cobrarCriancas, listaDeCompras: c.itens };
        const divisao = calcularDivisao(churras, [...c.nomeados, c.eu]);
        return valorDoConvidado(divisao, c.eu, churras);
    }

    // O botão "Ver pagamento" só aparece se há algo a pagar ou a receber (criança fora da conta, por exemplo, não tem).
    async function mostrarBotaoPagamento() {
        try {
            const dados = await chamar(`/convidados/${encodeURIComponent(salvo.id)}/pagamento`);
            const meu = dados.dividir ? calcularMeuValor(dados) : null;
            $('cv-ver-pagamento').hidden = !(meu && (emCentavosPag(meu.devido) > 0 || emCentavosPag(meu.aReceber) > 0));
        } catch (e) { /* sem o botão */ }
    }

    async function abrirPagamento() {
        if (!salvo) return;
        if (!opcoes().pagamento) {
            await consultarAndamento(false);
            return;
        }
        try {
            const pedidoAndamento = chamar(`/convidados/${encodeURIComponent(salvo.id)}`).catch(() => null);
            const dados = await chamar(`/convidados/${encodeURIComponent(salvo.id)}/pagamento`);
            const meu = dados.dividir ? calcularMeuValor(dados) : null;
            const aPagar = meu && emCentavosPag(meu.devido) > 0;
            const aReceber = meu && emCentavosPag(meu.aReceber) > 0;
            if (!aPagar && !aReceber) {
                await consultarAndamento(false, await pedidoAndamento);
                return;
            }
            const andamento = await pedidoAndamento;
            pagamento = {
                ...dados,
                valor: aPagar ? emCentavosPag(meu.devido) / 100 : 0,
                aReceber: aReceber ? emCentavosPag(meu.aReceber) / 100 : 0,
                origem: textoOrigemDoValor(meu, dinheiro),
                pendente: andamento?.status === 'pendente'
            };
            await desenharPagamento();
            mostrar('cv-evento', 'cv-pagamento');
        } catch (e) {
            if (e.status === 404) {
                esquecerSalvo();
                abrirFormulario();
                return;
            }
            await consultarAndamento(false);
        }
    }

    async function desenharPagamento() {
        const p = pagamento;
        const aPagar = p.valor > 0;
        $('cv-pag-erro').hidden = true;
        $('cv-pag-titulo').textContent = aPagar ? 'Seu pagamento' : 'Você tem troco';
        $('cv-pag-valor').textContent = dinheiro(aPagar ? p.valor : p.aReceber);
        $('cv-pag-estimado').textContent = aPagar ? 'Valor estimado. Pode mudar se entrar mais gente.' : 'A receber do anfitrião pelo que você leva. Valor estimado.';
        $('cv-pag-origem').hidden = !p.origem;
        $('cv-pag-origem').textContent = p.origem;
        $('cv-pag-previa').hidden = !p.pendente;

        const aviso = { informado: 'Você avisou que pagou. O anfitrião vai conferir.', confirmado: 'Pagamento confirmado pelo anfitrião. Obrigado!', negado: 'O anfitrião não encontrou o pagamento. Confira o valor e tente de novo.' }[p.status];
        $('cv-pag-aviso').hidden = !aviso || !aPagar;
        $('cv-pag-aviso').textContent = aviso || '';

        const mostrarPix = aPagar && p.pix && p.status !== 'confirmado';
        $('cv-pag-pix').hidden = !mostrarPix;
        $('cv-pag-combine').hidden = !aPagar || mostrarPix || p.status === 'confirmado';
        if (mostrarPix) {
            try {
                await carregarQr();
                desenharQr($('cv-pag-qr'), gerarPixCopiaECola({ chave: p.chave, valor: p.valor, nome: p.recebedor }));
                const tipo = normalizarChavePix(p.chave);
                $('cv-pag-chave').textContent = `${p.recebedor ? `Pix para ${p.recebedor} · ` : ''}${tipo.chave ? formatarChavePix(tipo.chave, tipo.tipo) : p.chave}`;
            } catch (e) {
                $('cv-pag-pix').hidden = true;
                $('cv-pag-combine').hidden = false;
            }
        }

        const jaAvisou = p.status === 'informado' || p.status === 'confirmado';
        $('cv-pag-paguei').hidden = !aPagar || jaAvisou;
        $('cv-pag-depois').textContent = aPagar && !jaAvisou ? 'Pagar depois' : 'Continuar';
    }

    async function copiarPix() {
        const texto = gerarPixCopiaECola({ chave: pagamento.chave, valor: pagamento.valor, nome: pagamento.recebedor });
        const botao = $('cv-pag-copiar');
        try {
            await navigator.clipboard.writeText(texto);
        } catch (e) {
            const area = document.createElement('textarea');
            area.value = texto;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            area.remove();
        }
        const rotulo = botao.lastChild;
        const original = rotulo.textContent;
        rotulo.textContent = 'Copiado!';
        setTimeout(() => { rotulo.textContent = original; }, 2000);
    }

    async function jaPaguei() {
        const botoes = [$('cv-pag-paguei'), $('cv-pag-depois')];
        botoes.forEach(b => { b.disabled = true; });
        $('cv-pag-erro').hidden = true;
        try {
            await chamar(`/convidados/${encodeURIComponent(salvo.id)}/pagou`, 'POST', { valor: pagamento.valor });
            await consultarAndamento(false);
        } catch (e) {
            $('cv-pag-erro').textContent = e.message;
            $('cv-pag-erro').hidden = false;
        } finally {
            botoes.forEach(b => { b.disabled = false; });
        }
    }

    async function salvarLeva(chaves, levaDetalhes) {
        const botoes = [$('cv-leva-salvar'), $('cv-leva-pular')];
        botoes.forEach(b => { b.disabled = true; });
        $('cv-leva-erro').hidden = true;
        try {
            const resposta = await chamar(`/convidados/${encodeURIComponent(salvo.id)}/leva`, 'PUT', { leva: chaves, levaDetalhes });
            const nomes = (resposta.levo || []).map(nomeDaChave);
            itensNoServidor = nomes.length;
            gravarSalvo({ ...salvo, leva: nomes });
            await abrirPagamento();
        } catch (e) {
            $('cv-leva-erro').textContent = e.message;
            $('cv-leva-erro').hidden = false;
        } finally {
            botoes.forEach(b => { b.disabled = false; });
        }
    }

    async function consultarAndamento(silencioso, andamentoPronto = null) {
        if (!salvo) return;
        try {
            const andamento = andamentoPronto || await chamar(`/convidados/${encodeURIComponent(salvo.id)}`);
            mostrarStatus(andamento.status, andamento.nome, andamento);
            if (andamento.dividir && andamento.status !== 'recusado' && andamento.pagamento !== 'informado' && andamento.pagamento !== 'confirmado') mostrarBotaoPagamento();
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
        if (!nome) return erroNoCampo('cv-nome', 'cv-nome-erro', 'Digite seu nome.');
        if (tipo === null) return erroNoCampo(null, 'cv-tipo-erro', 'Escolha se você é homem, mulher ou criança.');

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
            await seguirDepoisDaPresenca();
        } catch (e) {
            if (e.message === MENSAGEM_ENCERRADO) {
                avisarEncerramento(e.message);
                if (salvo) await consultarAndamento(false);
                else mostrar('cv-evento');
            } else falhar(e.message);
        } finally {
            botao.disabled = false;
        }
    }

    function erroNoCampo(campoId, erroId, texto) {
        const erro = $(erroId);
        $('cv-form-erro').hidden = true;
        erro.textContent = '';
        erro.hidden = false;
        requestAnimationFrame(() => { erro.textContent = texto; });
        if (campoId) {
            $(campoId).setAttribute('aria-invalid', 'true');
            $(campoId).focus();
        } else {
            erro.closest('.cv-grupo')?.querySelector('.cv-segmentado')?.classList.add('cv-invalido');
        }
    }

    function limparErroDoCampo(campoId, erroId) {
        $(erroId).hidden = true;
        if (campoId) $(campoId).removeAttribute('aria-invalid');
        else $(erroId).closest('.cv-grupo')?.querySelector('.cv-segmentado')?.classList.remove('cv-invalido');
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
        $('cv-nome').addEventListener('input', () => {
            limparErroDoCampo('cv-nome', 'cv-nome-erro');
            $('cv-form-erro').hidden = true;
        });
        document.querySelectorAll('input[name="cv-tipo"]').forEach(r => r.addEventListener('change', () => {
            limparErroDoCampo(null, 'cv-tipo-erro');
            $('cv-form-erro').hidden = true;
        }));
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
        $('cv-leva-pular').addEventListener('click', () => {
            const botao = $('cv-leva-pular');
            clearTimeout(desarmarPular);
            if (Math.max(itensNoServidor, salvo?.leva?.length || 0) > 0 && !botao.dataset.confirmar) {
                botao.dataset.confirmar = '1';
                botao.textContent = 'Toque de novo para tirar tudo';
                desarmarPular = setTimeout(() => {
                    delete botao.dataset.confirmar;
                    botao.textContent = 'Não vou levar nada';
                }, 4000);
                return;
            }
            delete botao.dataset.confirmar;
            botao.textContent = 'Não vou levar nada';
            salvarLeva([], []);
        });
        $('cv-ver-pagamento').addEventListener('click', abrirPagamento);
        $('cv-pag-paguei').addEventListener('click', jaPaguei);
        $('cv-pag-copiar').addEventListener('click', copiarPix);
        $('cv-pag-depois').addEventListener('click', () => consultarAndamento(false));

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
