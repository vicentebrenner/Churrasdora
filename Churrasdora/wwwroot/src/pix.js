// Chave Pix, QR Code do Pix (cartão, cores, valores) e Pix copia e cola. Carregado ANTES de app.js (index.html);
// usa em tempo de execução funções e variáveis de app.js (showToast, reais, churrascoDivisaoAtual...), nunca no carregamento.

const ROTULO_TIPO_PIX = { cpf: 'CPF', cnpj: 'CNPJ', telefone: 'Telefone', email: 'E-mail', aleatoria: 'Chave aleatória' };
const MENSAGEM_PIX_INVALIDO = 'Chave Pix inválida. Use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';

function cpfValido(d) {
    if (/^(\d)\1+$/.test(d)) return false;
    for (let n = 9; n < 11; n++) {
        let soma = 0;
        for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
        const dv = (soma * 10 % 11) % 10;
        if (dv !== Number(d[n])) return false;
    }
    return true;
}

function cnpjValido(d) {
    if (/^(\d)\1+$/.test(d)) return false;
    const digito = pesos => {
        const soma = pesos.reduce((s, peso, i) => s + Number(d[i]) * peso, 0);
        const resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    };
    return digito([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && digito([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
}

function telefonePix(digitos) {
    if (digitos.length === 13 && digitos.startsWith('55')) digitos = digitos.slice(2);
    if (digitos.length !== 11 || digitos[0] === '0' || digitos[2] !== '9') return null;
    return `+55${digitos}`;
}

// Mesma regra do servidor (ChavePixValidacao): telefone sai como +55DDDNUMERO, CPF/CNPJ só com dígitos.
function normalizarChavePix(texto) {
    const bruto = (texto || '').trim();
    if (!bruto) return { vazio: true };
    const invalida = { erro: MENSAGEM_PIX_INVALIDO };
    if (bruto.length > 100) return invalida;

    const minusculo = bruto.toLowerCase();
    if (minusculo.includes('@')) {
        const email = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
        return minusculo.length <= 77 && email.test(minusculo) ? { chave: minusculo, tipo: 'email' } : invalida;
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(minusculo)) return { chave: minusculo, tipo: 'aleatoria' };
    if (!/^[\d\s().\-/+]+$/.test(bruto)) return invalida;

    const digitos = bruto.replace(/\D/g, '');
    if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(bruto)) return cpfValido(digitos) ? { chave: digitos, tipo: 'cpf' } : invalida;
    if (/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(bruto)) return cnpjValido(digitos) ? { chave: digitos, tipo: 'cnpj' } : invalida;
    const telefone = telefonePix(digitos);
    if ((bruto.startsWith('+') || bruto.includes('(')) && telefone) return { chave: telefone, tipo: 'telefone' };
    if (digitos.length === 11 && cpfValido(digitos)) return { chave: digitos, tipo: 'cpf' };
    if (digitos.length === 14 && cnpjValido(digitos)) return { chave: digitos, tipo: 'cnpj' };
    return telefone ? { chave: telefone, tipo: 'telefone' } : invalida;
}

function formatarChavePix(chave, tipo) {
    if (tipo === 'cpf') return chave.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    if (tipo === 'cnpj') return chave.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    if (tipo === 'telefone') return chave.replace(/^\+55(\d{2})(\d{5})(\d{4})$/, '+55 ($1) $2-$3');
    return chave;
}

function campoEmv(id, valor) {
    return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

function crc16Pix(texto) {
    let crc = 0xFFFF;
    for (let i = 0; i < texto.length; i++) {
        crc ^= texto.charCodeAt(i) << 8;
        for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Nome do recebedor no Pix: sem acento, maiúsculo, só letras/números/espaço, até 25 caracteres.
function nomeParaPix(nome) {
    const limpo = (nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, 25).trim();
    return limpo || 'CHURRASDORA';
}

// "Pix copia e cola" estático (BR Code); sem valor, quem paga digita o quanto.
function gerarPixCopiaECola({ chave, valor }) {
    const conta = campoEmv('00', 'br.gov.bcb.pix') + campoEmv('01', chave);
    let payload = campoEmv('00', '01') + campoEmv('01', '11') + campoEmv('26', conta) + campoEmv('52', '0000') + campoEmv('53', '986');
    if (valor > 0) payload += campoEmv('54', valor.toFixed(2));
    payload += campoEmv('58', 'BR') + campoEmv('59', nomeParaPix(localStorage.getItem('churras_name'))) + campoEmv('60', 'BRASIL') + campoEmv('62', campoEmv('05', '***'));
    payload += '6304';
    return payload + crc16Pix(payload);
}

let pixPadrao = null;

async function chamarApiConta(caminho, metodo = 'GET', corpo = null) {
    let res;
    try {
        res = await fetch(`${API_URL}/auth${caminho}`, {
            method: metodo,
            headers: { 'Authorization': `Bearer ${currentToken}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
            body: corpo ? JSON.stringify(corpo) : undefined
        });
    } catch (e) {
        throw new Error('Sem conexão. Tente de novo.');
    }
    if (res.status === 401) {
        logout('Sua sessão expirou. Faça login novamente.');
        return null;
    }
    const resposta = await res.json().catch(() => null);
    if (!res.ok) throw new Error(resposta?.mensagem || 'Não consegui concluir. Tente de novo.');
    return resposta;
}

async function carregarPixPadrao() {
    if (pixPadrao && !pixPadrao.falhou) return pixPadrao;
    pixPadrao = (await chamarApiConta('/chave-pix')) || { chave: null, tipo: null };
    return pixPadrao;
}

// A chave Pix de cada churrasco é escolhida na Divisão; a padrão da conta só entra se a pessoa responder "sim".
function chaveEfetivaDoChurrasco(churras) {
    const r = churras.chavePix ? normalizarChavePix(churras.chavePix) : null;
    return r?.chave ? { chave: r.chave, tipo: r.tipo } : null;
}

function copiarTexto(texto, mensagem) {
    const copiou = () => showToast(mensagem);
    const falhou = () => showToast('Não consegui copiar. Tente de novo.', 'error');
    const alternativa = () => {
        const area = document.createElement('textarea');
        area.value = texto;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        try { document.execCommand('copy') ? copiou() : falhou(); } catch (e) { falhou(); }
        area.remove();
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(texto).then(copiou).catch(alternativa);
    else alternativa();
}

function htmlPixDivisao(churras) {
    const efetiva = chaveEfetivaDoChurrasco(churras);
    if (efetiva) {
        return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Chave Pix</span>
            <div class="pix-card pix-card-definida">
                <span class="pix-tipo">${ROTULO_TIPO_PIX[efetiva.tipo] ?? 'Chave'}</span>
                <strong class="pix-valor">${escapeHtml(formatarChavePix(efetiva.chave, efetiva.tipo))}</strong>
                <div class="pix-card-acoes">
                    <button type="button" class="convidado-marca" onclick="copiarChavePix()">
                        <span class="material-symbols-outlined" aria-hidden="true">content_copy</span> Copiar chave
                    </button>
                    <button type="button" class="convidado-marca" onclick="abrirQrPix()">
                        <span class="material-symbols-outlined" aria-hidden="true">qr_code_2</span> QR Code
                    </button>
                </div>
                <div class="pix-card-icones">
                    <button type="button" class="icon-btn" onclick="abrirPixChurrasco()" title="Editar chave" aria-label="Editar chave Pix">
                        <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button type="button" class="icon-btn danger" onclick="abrirRemoverPix()" title="Remover chave" aria-label="Remover chave Pix">
                        <span class="material-symbols-outlined">delete</span>
                    </button>
                </div>
            </div>
        </div>
    `;
    }
    if (!pixPadrao) return '';
    if (pixPadrao.chave) {
        return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Chave Pix</span>
            <div class="pix-card pix-card-pergunta">
                <div class="pix-card-chave">
                    <span class="pix-pergunta-texto">Usar a sua chave padrão?</span>
                    <span class="pix-tipo">${ROTULO_TIPO_PIX[pixPadrao.tipo] ?? 'Chave'}</span>
                    <strong class="pix-valor">${escapeHtml(formatarChavePix(pixPadrao.chave, pixPadrao.tipo))}</strong>
                </div>
                <div class="pix-card-acoes">
                    <button type="button" class="btn primary-btn" onclick="usarChavePadraoNoChurrasco()">Sim, usar</button>
                    <button type="button" class="btn secondary-btn" onclick="abrirPixChurrasco()">Não, usar outra</button>
                </div>
            </div>
        </div>
    `;
    }
    return `
        <div class="divisao-bloco">
            <span class="convidado-bloco-titulo">Chave Pix</span>
            <button type="button" class="btn secondary-btn" onclick="abrirPixChurrasco()">
                <span class="material-symbols-outlined" style="font-size: 20px;">key</span> Adicionar chave Pix
            </button>
        </div>
    `;
}

function copiarChavePix() {
    const efetiva = chaveEfetivaDoChurrasco(churrascoDivisaoAtual);
    if (efetiva) copiarTexto(efetiva.chave, 'Chave Pix copiada.');
}

let carregandoBibliotecaQr = null;

// A biblioteca de QR Code (wwwroot/lib/qrcode.js) só é baixada quando alguém abre o QR Code.
function carregarBibliotecaQr() {
    if (window.qrcode) return Promise.resolve();
    if (!carregandoBibliotecaQr) {
        carregandoBibliotecaQr = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'lib/qrcode.js?v=2.0.4';
            script.onload = resolve;
            script.onerror = () => {
                carregandoBibliotecaQr = null;
                script.remove();
                reject(new Error('Não consegui carregar o QR Code. Tente de novo.'));
            };
            document.head.appendChild(script);
        });
    }
    return carregandoBibliotecaQr;
}

// Visual do cartão do QR Code: cor sólida, degradê ou arte desenhada por código. "texto" é a cor das letras; o QR fica sempre num quadrado branco.
const TEMAS_QR = [
    { id: 'branco', nome: 'Branco', css: '#ffffff', cores: ['#ffffff'], texto: '#111111' },
    { id: 'azul', nome: 'Azul', css: '#1d4ed8', cores: ['#1d4ed8'], texto: '#ffffff' },
    { id: 'amarelo', nome: 'Amarelo', css: '#facc15', cores: ['#facc15'], texto: '#111111' },
    { id: 'verde', nome: 'Verde', css: '#15803d', cores: ['#15803d'], texto: '#ffffff' },
    { id: 'roxo', nome: 'Roxo', css: '#6d28d9', cores: ['#6d28d9'], texto: '#ffffff' },
    { id: 'rosa', nome: 'Rosa', css: '#db2777', cores: ['#db2777'], texto: '#ffffff' },
    { id: 'vermelho', nome: 'Vermelho', css: '#b91c1c', cores: ['#b91c1c'], texto: '#ffffff' },
    { id: 'grafite', nome: 'Grafite', css: '#1f2937', cores: ['#1f2937'], texto: '#ffffff' },
    { id: 'churrasdora', nome: 'Churrasdora', css: 'linear-gradient(135deg, #FF4E00, #FFA000)', cores: ['#FF4E00', '#FFA000'], texto: '#1b0b00' },
    { id: 'brasa', nome: 'Fogo', css: 'linear-gradient(135deg, #7f1d1d, #ea580c)', cores: ['#7f1d1d', '#ea580c'], texto: '#ffffff' },
    { id: 'por-do-sol', nome: 'Pôr do sol', css: 'linear-gradient(135deg, #6d28d9, #db2777, #fb923c)', cores: ['#6d28d9', '#db2777', '#fb923c'], texto: '#ffffff' },
    { id: 'carvao', nome: 'Carvão', css: 'linear-gradient(135deg, #0a0808, #3b2418)', cores: ['#0a0808', '#3b2418'], texto: '#ffffff' },
    { id: 'arte-brasas', nome: 'Brasas', css: 'radial-gradient(circle at 30% 70%, #ff9a3c 0, transparent 22%), radial-gradient(circle at 70% 40%, #ff5a00 0, transparent 20%), linear-gradient(135deg, #1a0a05, #4a1c08)', cores: ['#1a0a05', '#4a1c08'], texto: '#ffffff', arte: 'brasas' },
    { id: 'arte-chamas', nome: 'Chamas', css: 'radial-gradient(ellipse at 30% 100%, #7f1d1d 0, transparent 45%), radial-gradient(ellipse at 75% 100%, #c2410c 0, transparent 45%), linear-gradient(180deg, #ffb300, #ff5a00)', cores: ['#ffb300', '#ff5a00'], texto: '#1b0b00', arte: 'chamas' }
];

const TEMA_QR_PADRAO = TEMAS_QR[0];

function temaQrPorId(id) {
    return TEMAS_QR.find(t => t.id === id) || TEMA_QR_PADRAO;
}

// Gerador de números repetível: a arte sai igual na prévia e na imagem baixada.
function sorteioRepetivel(semente) {
    let s = semente >>> 0;
    return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const ARTES_QR = {
    brasas(ctx, largura, altura) {
        const sorteio = sorteioRepetivel(7);
        const cores = ['255,122,0', '255,179,0', '255,61,0'];
        for (let i = 0; i < 46; i++) {
            const x = sorteio() * largura;
            const y = altura * (0.25 + 0.75 * Math.sqrt(sorteio()));
            const raio = 8 + sorteio() * 46;
            const cor = cores[Math.floor(sorteio() * cores.length)];
            const brilho = ctx.createRadialGradient(x, y, 0, x, y, raio);
            brilho.addColorStop(0, `rgba(${cor},${(0.28 + sorteio() * 0.3).toFixed(2)})`);
            brilho.addColorStop(1, `rgba(${cor},0)`);
            ctx.fillStyle = brilho;
            ctx.beginPath();
            ctx.arc(x, y, raio, 0, Math.PI * 2);
            ctx.fill();
        }
    },
    chamas(ctx, largura, altura) {
        const sorteio = sorteioRepetivel(11);
        const camadas = ['127,29,29', '194,65,12', '255,255,255'];
        camadas.forEach((cor, camada) => {
            for (let i = 0; i < 7; i++) {
                const base = (i / 7) * largura + (sorteio() - 0.5) * 80 - 40;
                const larg = 110 + sorteio() * 110;
                const alto = (110 + sorteio() * 190) * (1 - camada * 0.22);
                ctx.fillStyle = `rgba(${cor},${camada === 2 ? 0.14 : 0.24})`;
                ctx.beginPath();
                ctx.moveTo(base, altura);
                ctx.quadraticCurveTo(base + larg * 0.05, altura - alto * 0.55, base + larg / 2, altura - alto);
                ctx.quadraticCurveTo(base + larg * 0.95, altura - alto * 0.55, base + larg, altura);
                ctx.closePath();
                ctx.fill();
            }
        });
    }
};

function pintarFundoQr(ctx, largura, altura, tema) {
    if (tema.cores.length === 1) {
        ctx.fillStyle = tema.cores[0];
    } else {
        const degrade = ctx.createLinearGradient(0, 0, largura, altura);
        tema.cores.forEach((cor, i) => degrade.addColorStop(i / (tema.cores.length - 1), cor));
        ctx.fillStyle = degrade;
    }
    ctx.fillRect(0, 0, largura, altura);
    if (tema.arte) ARTES_QR[tema.arte](ctx, largura, altura);
}

function quadradoArredondado(ctx, x, y, lado, raio) {
    ctx.beginPath();
    ctx.moveTo(x + raio, y);
    ctx.arcTo(x + lado, y, x + lado, y + lado, raio);
    ctx.arcTo(x + lado, y + lado, x, y + lado, raio);
    ctx.arcTo(x, y + lado, x, y, raio);
    ctx.arcTo(x, y, x + lado, y, raio);
    ctx.closePath();
}

// Valor digitado no campo: vazio = sem valor; devolve { vazio } | { erro } | { valor } (de R$ 0,01 a R$ 999.999,99).
function lerValorQr(texto) {
    const t = (texto || '').trim().replace(/^R\$\s*/i, '');
    if (!t) return { vazio: true };
    let numero;
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) numero = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d+(,\d{1,2})?$/.test(t)) numero = t.replace(',', '.');
    else if (/^\d+\.\d{1,2}$/.test(t)) numero = t;
    else return { erro: true };
    const valor = Math.round(parseFloat(numero) * 100) / 100;
    return valor >= 0.01 && valor <= 999999.99 ? { valor } : { erro: true };
}

// Título, nome, cor e valores do cartão ficam guardados neste aparelho, por churrasco (não são dado sensível).
function personalizacaoQr(churras) {
    let salvo = null;
    try {
        salvo = churras && JSON.parse(localStorage.getItem('churras_qr_' + churras.id));
    } catch (e) { /* guardado ilegível: volta ao padrão */ }
    const texto = v => (typeof v === 'string' ? v : '');
    const valores = {};
    if (salvo?.valores && typeof salvo.valores === 'object') {
        Object.keys(salvo.valores).forEach(k => { if (typeof salvo.valores[k] === 'string') valores[k] = salvo.valores[k].slice(0, 11); });
    }
    return { titulo: texto(salvo?.titulo).slice(0, 40), nome: texto(salvo?.nome).slice(0, 30), tema: temaQrPorId(salvo?.tema).id, valores };
}

function limparPersonalizacoesQr(id) {
    try {
        if (id) {
            localStorage.removeItem('churras_qr_' + id);
            return;
        }
        Object.keys(localStorage).filter(k => k.startsWith('churras_qr_')).forEach(k => localStorage.removeItem(k));
    } catch (e) { /* sem armazenamento: nada para limpar */ }
}

function salvarPersonalizacaoQr(churras, dados) {
    try {
        localStorage.setItem('churras_qr_' + churras.id, JSON.stringify(dados));
    } catch (e) { /* sem armazenamento: vale só até fechar o pop-up */ }
}

// Qual QR está aberto: o geral da chave (sem valor) ou o de uma categoria de pessoas, já com o valor dela.
let contextoQr = { id: 'geral', subtitulo: '', valorPadrao: null, valorTravado: false };

function valorEfetivoDoQr(personalizado) {
    if (contextoQr.valorTravado) return contextoQr.valorPadrao;
    const digitado = personalizado.valores[contextoQr.id];
    if (digitado === undefined || digitado.trim() === '') return contextoQr.valorPadrao;
    const lido = lerValorQr(digitado);
    return lido.valor ?? contextoQr.valorPadrao;
}

// Cartão (título, categoria, QR, valor, nome e chave) desenhado direto no canvas: é o que aparece na tela e o que vira a imagem para baixar.
function desenharCartaoQrPix(canvas, { chave, tipo }) {
    const personalizado = rascunhoQr || personalizacaoQr(churrascoDivisaoAtual);
    const tema = temaQrPorId(personalizado.tema);
    const valor = valorEfetivoDoQr(personalizado);
    const qr = qrcode(0, 'M');
    qr.addData(gerarPixCopiaECola({ chave, valor: valor || 0 }));
    qr.make();

    const modulos = qr.getModuleCount();
    const largura = 720;
    const passo = Math.floor(560 / (modulos + 8));
    const lado = passo * (modulos + 8);
    const topo = contextoQr.subtitulo ? 168 : 120;
    const alturaValor = valor ? 68 : 0;
    canvas.width = largura;
    canvas.height = topo + lado + alturaValor + 130;

    const ctx = canvas.getContext('2d');
    pintarFundoQr(ctx, canvas.width, canvas.height, tema);
    ctx.fillStyle = tema.texto;
    ctx.textAlign = 'center';

    const escrever = (texto, y, peso, tamanhoMaximo, larguraMaxima) => {
        let tamanho = tamanhoMaximo;
        do {
            ctx.font = `${peso} ${tamanho}px sans-serif`;
            tamanho -= 2;
        } while (ctx.measureText(texto).width > larguraMaxima && tamanho > 14);
        ctx.fillText(texto, largura / 2, y);
    };

    escrever(personalizado.titulo || churrascoDivisaoAtual?.nomeEvento || 'Pague com Pix', 78, 700, 44, 640);
    if (contextoQr.subtitulo) escrever(contextoQr.subtitulo, 124, 600, 30, 640);

    const xCartao = (largura - lado) / 2;
    ctx.fillStyle = '#ffffff';
    quadradoArredondado(ctx, xCartao, topo, lado, 28);
    ctx.fill();

    ctx.fillStyle = '#111111';
    const x0 = xCartao + 4 * passo;
    const y0 = topo + 4 * passo;
    for (let linha = 0; linha < modulos; linha++) {
        for (let coluna = 0; coluna < modulos; coluna++) {
            if (qr.isDark(linha, coluna)) ctx.fillRect(x0 + coluna * passo, y0 + linha * passo, passo, passo);
        }
    }

    ctx.fillStyle = tema.texto;
    if (valor) escrever(reais(valor), topo + lado + 58, 800, 52, 640);
    escrever(personalizado.nome || nomeParaPix(localStorage.getItem('churras_name')), topo + lado + alturaValor + 46, 600, 28, 640);
    escrever(formatarChavePix(chave, tipo), topo + lado + alturaValor + 94, 700, 32, 640);
}

// No app Android (Capacitor) o WebView não tem a Web Share API; com os plugins Share e Filesystem o compartilhamento é nativo. O arquivo vai em cache/shared/ porque é a única pasta liberada no file_paths.xml do FileProvider.
function pluginsDeCompartilhar() {
    const plugins = window.Capacitor?.Plugins;
    return plugins?.Share && plugins?.Filesystem ? { Share: plugins.Share, Filesystem: plugins.Filesystem } : null;
}

function blobParaBase64(blob) {
    return new Promise((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve(String(leitor.result).split(',')[1]);
        leitor.onerror = () => reject(leitor.error);
        leitor.readAsDataURL(blob);
    });
}

function podeCompartilharImagem() {
    if (pluginsDeCompartilhar()) return true;
    try {
        return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File([''], 'pix.png', { type: 'image/png' })] }));
    } catch (e) {
        return false;
    }
}

// O que está sendo digitado no modo de edição: só vale (e fica guardado) quando a pessoa toca em Salvar.
let rascunhoQr = null;

function redesenharQrPix() {
    const efetiva = churrascoDivisaoAtual && chaveEfetivaDoChurrasco(churrascoDivisaoAtual);
    if (efetiva) desenharCartaoQrPix(document.getElementById('pix-qr-canvas'), efetiva);
    atualizarBotaoCopiarQr();
}

function definirModoEdicaoQr(editando) {
    document.getElementById('pix-qr-edicao').hidden = !editando;
    document.getElementById('pix-qr-corpo').classList.toggle('editando', editando);
    document.getElementById('pix-qr-modal').classList.toggle('editando', editando);
    document.getElementById('pix-qr-rodape-ver').hidden = editando;
    document.getElementById('pix-qr-rodape-editar').hidden = !editando;
}

async function abrirQrPix(contexto) {
    const efetiva = churrascoDivisaoAtual && chaveEfetivaDoChurrasco(churrascoDivisaoAtual);
    if (!efetiva) return;
    contextoQr = contexto || { id: 'geral', subtitulo: '', valorPadrao: null, valorTravado: false };
    rascunhoQr = null;
    try {
        await carregarBibliotecaQr();
        redesenharQrPix();
    } catch (e) {
        showToast(e.message || 'Não consegui gerar o QR Code.', 'error');
        return;
    }
    definirModoEdicaoQr(false);
    document.getElementById('btn-qr-compartilhar').hidden = !podeCompartilharImagem();
    document.getElementById('pix-qr-modal').classList.add('active');
    ajustarQrAoTeclado();
}

function rotuloDoPerfilQr(perfil, d) {
    const carne = d.carneSoParaQuemCome;
    const alcool = d.alcoolSoParaQuemBebe;
    if (carne && alcool) {
        if (perfil.come && perfil.bebe) return 'Come carne e bebe';
        return `${perfil.come ? 'Come carne' : 'Vegano / vegetariano'} · ${perfil.bebe ? 'bebe' : 'sem álcool'}`;
    }
    if (carne) return perfil.come ? 'Come carne' : 'Vegano / vegetariano';
    if (alcool) return perfil.bebe ? 'Bebe álcool' : 'Sem álcool';
    return '';
}

function abrirQrPerfil(chave) {
    const churras = churrascoDivisaoAtual;
    if (!churras) return;
    const d = calcularDivisao(churras, convidadosListaPronta ? convidadosLista : []);
    const perfil = perfisDaDivisao(d).find(p => `${p.bebe ? 1 : 0}${p.come ? 1 : 0}` === chave);
    if (!perfil) return;
    const centavos = emCentavos(perfil.valor);
    abrirQrPix({
        id: `perfil-${chave}`,
        subtitulo: rotuloDoPerfilQr(perfil, d),
        valorPadrao: centavos > 0 ? emReais(centavos) : null,
        valorTravado: true
    });
}

function textoDoValor(valor) {
    return valor.toFixed(2).replace('.', ',');
}

function iniciarEdicaoQr() {
    const salvo = personalizacaoQr(churrascoDivisaoAtual);
    const campoValor = document.getElementById('pix-qr-valor');
    document.getElementById('pix-qr-titulo').value = salvo.titulo;
    document.getElementById('pix-qr-nome').value = salvo.nome;
    campoValor.value = contextoQr.valorTravado ? '' : salvo.valores[contextoQr.id] || '';
    campoValor.classList.remove('input-erro');
    document.getElementById('pix-qr-valor-campo').hidden = contextoQr.valorTravado;
    document.getElementById('pix-qr-corpo').classList.toggle('com-valor', !contextoQr.valorTravado);
    document.getElementById('pix-qr-nome').placeholder = nomeParaPix(localStorage.getItem('churras_name'));
    document.getElementById('pix-qr-titulo').placeholder = churrascoDivisaoAtual?.nomeEvento || 'Pague com Pix';
    campoValor.placeholder = contextoQr.valorPadrao ? textoDoValor(contextoQr.valorPadrao) : 'Sem valor';
    rascunhoQr = { ...salvo, valores: { ...salvo.valores } };
    montarPainelCoresQr();
    atualizarCorSelecionadaQr();
    definirModoEdicaoQr(true);
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) document.getElementById('pix-qr-titulo').focus({ preventScroll: true });
}

// A prévia do cartão acompanha o que é digitado; só o valor muda o QR em si.
function aoEditarTextoQr() {
    const campoValor = document.getElementById('pix-qr-valor');
    const lido = lerValorQr(campoValor.value);
    campoValor.classList.toggle('input-erro', !!lido.erro);
    rascunhoQr = {
        titulo: document.getElementById('pix-qr-titulo').value.trim(),
        nome: document.getElementById('pix-qr-nome').value.trim(),
        tema: rascunhoQr.tema,
        valores: { ...rascunhoQr.valores, [contextoQr.id]: campoValor.value.trim() }
    };
    redesenharQrPix();
}

function montarPainelCoresQr() {
    document.getElementById('pix-qr-cores').innerHTML = TEMAS_QR.map(t => `
        <button type="button" class="pix-qr-cor" data-tema="${t.id}" style="background: ${t.css}" title="${t.nome}" aria-label="${t.nome}" aria-pressed="false" onclick="escolherCorQr('${t.id}')"></button>`).join('');
}

function atualizarCorSelecionadaQr() {
    const tema = temaQrPorId(rascunhoQr?.tema);
    document.getElementById('pix-qr-cor-nome').textContent = tema.nome;
    document.querySelectorAll('#pix-qr-cores .pix-qr-cor').forEach(botao => {
        const marcado = botao.dataset.tema === tema.id;
        botao.classList.toggle('selecionada', marcado);
        botao.setAttribute('aria-pressed', String(marcado));
    });
}

function escolherCorQr(id) {
    rascunhoQr = { ...rascunhoQr, tema: temaQrPorId(id).id };
    atualizarCorSelecionadaQr();
    redesenharQrPix();
}

function salvarEdicaoQr() {
    const campoValor = document.getElementById('pix-qr-valor');
    if (lerValorQr(campoValor.value).erro) {
        campoValor.classList.add('input-erro');
        campoValor.focus({ preventScroll: true });
        showToast('Valor inválido. Use algo como 100 ou 100,50.', 'error');
        return;
    }
    if (churrascoDivisaoAtual) {
        const valores = {};
        Object.keys(rascunhoQr.valores).forEach(k => { if (rascunhoQr.valores[k] !== '') valores[k] = rascunhoQr.valores[k]; });
        if (contextoQr.valorTravado) delete valores[contextoQr.id];
        salvarPersonalizacaoQr(churrascoDivisaoAtual, { titulo: rascunhoQr.titulo, nome: rascunhoQr.nome, tema: rascunhoQr.tema, valores });
    }
    rascunhoQr = null;
    definirModoEdicaoQr(false);
    redesenharQrPix();
    showToast('QR Code salvo.');
}

function cancelarEdicaoQr() {
    rascunhoQr = null;
    definirModoEdicaoQr(false);
    redesenharQrPix();
}

function fecharQrPix() {
    rascunhoQr = null;
    document.getElementById('pix-qr-modal').classList.remove('active');
    restaurarQrDoTeclado();
}

function nomeArquivoQrPix() {
    const slug = texto => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const evento = slug(churrascoDivisaoAtual?.nomeEvento || 'churrasco') || 'churrasco';
    const categoria = contextoQr.subtitulo ? slug(contextoQr.subtitulo) : '';
    return `pix-${evento}${categoria ? `-${categoria}` : ''}.png`;
}

function blobDoQrPix(tipo = 'image/png', qualidade) {
    return new Promise((resolve, reject) => {
        document.getElementById('pix-qr-canvas').toBlob(blob => (blob ? resolve(blob) : reject(new Error('Não consegui gerar a imagem.'))), tipo, qualidade);
    });
}

function pngDoQrPix() {
    return blobDoQrPix();
}

// O plugin Media do Android devolve uma imagem preta quando o data URL passa de ~512 KB (visto no aparelho com os fundos de arte): acima do limite a imagem vai em JPEG.
const LIMITE_IMAGEM_APP = 400 * 1024;

async function imagemQrParaApp() {
    let base64 = await blobParaBase64(await blobDoQrPix());
    if (base64.length <= LIMITE_IMAGEM_APP) return { nome: nomeArquivoQrPix(), mime: 'image/png', base64 };
    for (const qualidade of [0.95, 0.9, 0.8, 0.7]) {
        base64 = await blobParaBase64(await blobDoQrPix('image/jpeg', qualidade));
        if (base64.length <= LIMITE_IMAGEM_APP) break;
    }
    return { nome: nomeArquivoQrPix().replace(/\.png$/, '.jpg'), mime: 'image/jpeg', base64 };
}

async function baixarQrPix() {
    try {
        // <a download> não baixa nada na WebView do Android: no app, salva na galeria pelo plugin Media (capacitor-bridge.js).
        if (typeof salvarArquivoNativo === 'function') {
            const imagem = await imagemQrParaApp();
            await salvarArquivoNativo(imagem.nome, `data:${imagem.mime};base64,${imagem.base64}`);
            showToast('Imagem do QR Code salva na galeria.');
            return;
        }
        const blob = await pngDoQrPix();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = nomeArquivoQrPix();
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        showToast('Imagem do QR Code baixada.');
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function compartilharQrPix() {
    const texto = `Pague com Pix no churrasco "${churrascoDivisaoAtual?.nomeEvento || ''}"`;
    try {
        const nativo = pluginsDeCompartilhar();
        if (nativo) {
            const imagem = await imagemQrParaApp();
            const { uri } = await nativo.Filesystem.writeFile({ path: `shared/${imagem.nome}`, data: imagem.base64, directory: 'CACHE', recursive: true });
            await nativo.Share.share({ title: 'Pix do churrasco', text: texto, url: uri, dialogTitle: 'Compartilhar QR Code' });
        } else {
            await navigator.share({ files: [new File([await pngDoQrPix()], nomeArquivoQrPix(), { type: 'image/png' })], title: 'Pix do churrasco', text: texto });
        }
    } catch (e) {
        if (e.name !== 'AbortError' && !/cancel/i.test(e?.message || '')) showToast('Não consegui compartilhar. Use "Baixar imagem".', 'error');
    }
}

function atualizarBotaoCopiarQr() {
    const personalizado = rascunhoQr || personalizacaoQr(churrascoDivisaoAtual);
    document.getElementById('btn-qr-copiar').hidden = !!rascunhoQr || !valorEfetivoDoQr(personalizado);
}

function copiarPixDoQr() {
    const efetiva = churrascoDivisaoAtual && chaveEfetivaDoChurrasco(churrascoDivisaoAtual);
    const valor = valorEfetivoDoQr(personalizacaoQr(churrascoDivisaoAtual));
    if (!efetiva || !valor) return;
    copiarTexto(gerarPixCopiaECola({ chave: efetiva.chave, valor }), 'Pix copia e cola copiado.');
}

// Com o teclado do celular aberto, o pop-up passa a ocupar só a parte visível da tela.
function ajustarQrAoTeclado(vv = window.visualViewport) {
    const modal = document.getElementById('pix-qr-modal');
    if (!vv || !modal.classList.contains('active')) return;
    modal.style.top = `${vv.offsetTop}px`;
    modal.style.height = `${vv.height}px`;
    modal.style.setProperty('--qr-altura', `${vv.height}px`);
}

function restaurarQrDoTeclado() {
    const modal = document.getElementById('pix-qr-modal');
    modal.style.top = '';
    modal.style.height = '';
    modal.style.removeProperty('--qr-altura');
}

function aoFocarCampoQr(evento) {
    const campo = evento.target;
    if (campo.tagName === 'INPUT') setTimeout(() => campo.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
}

window.visualViewport?.addEventListener('resize', () => ajustarQrAoTeclado());
window.visualViewport?.addEventListener('scroll', () => ajustarQrAoTeclado());

function htmlBotaoCobrar(c) {
    return `<button type="button" class="convidado-marca" onclick="cobrarConvidado('${c.id}')" aria-label="Cobrar ${escapeHtml(c.nome)} no WhatsApp">
        <span class="material-symbols-outlined" aria-hidden="true">share</span> Cobrar
    </button>`;
}

// Abre o WhatsApp com a parte do convidado (ou o que falta dela), a chave e o Pix copia e cola já com o valor.
function cobrarConvidado(id) {
    const c = convidadosLista.find(x => x.id === id);
    const churras = churrascoDivisaoAtual;
    const efetiva = churras && chaveEfetivaDoChurrasco(churras);
    if (!c || !efetiva) return;

    const d = calcularDivisao(churras, convidadosLista);
    const { devido } = valorDoConvidado(d, c, churras);
    const restante = emReais(emCentavos(devido) - emCentavos(valorRecebidoDe(c, devido)));
    if (restante <= 0) return;

    const parte = c.jaPagou ? `Falta ${reais(restante)} da sua parte` : `Sua parte ficou em ${reais(restante)}`;
    const mensagem = [
        `Oi, ${c.nome}! ${parte} no churrasco "${churras.nomeEvento}".`,
        '',
        `Chave Pix (${ROTULO_TIPO_PIX[efetiva.tipo]}): ${formatarChavePix(efetiva.chave, efetiva.tipo)}`,
        '',
        'Pix copia e cola (cole no app do seu banco):',
        gerarPixCopiaECola({ chave: efetiva.chave, valor: restante })
    ].join('\n');
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(mensagem)}`, '_blank');
}

let pixContexto = 'churrasco';

function atualizarDicaPix() {
    const dica = document.getElementById('pix-dica');
    const r = normalizarChavePix(document.getElementById('pix-chave').value);
    if (r.vazio) {
        dica.textContent = 'CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';
    } else if (r.erro) {
        dica.textContent = 'Ainda não é uma chave válida: use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';
    } else {
        dica.textContent = `Reconhecida como ${ROTULO_TIPO_PIX[r.tipo]}: ${formatarChavePix(r.chave, r.tipo)}`;
    }
}

// textoRemover só existe na chave padrão da conta; a do churrasco é removida pela lixeira do cartão.
function prepararModalPix(titulo, atual, textoRemover) {
    limparErroConvidado();
    document.getElementById('pix-titulo').textContent = titulo;
    const campo = document.getElementById('pix-chave');
    const r = atual ? normalizarChavePix(atual) : null;
    campo.value = r?.chave ? formatarChavePix(r.chave, r.tipo) : '';
    const remover = document.getElementById('btn-pix-remover');
    remover.hidden = !(atual && textoRemover);
    remover.textContent = textoRemover || '';
    atualizarDicaPix();
    document.getElementById('pix-modal').classList.add('active');
    campo.focus({ preventScroll: true });
}

function abrirPixChurrasco() {
    const churras = churrascoDivisaoAtual;
    if (!churras) return;
    pixContexto = 'churrasco';
    prepararModalPix('Chave Pix deste churrasco', churras.chavePix, null);
}

async function abrirPixPerfil() {
    pixContexto = 'perfil';
    try { await carregarPixPadrao(); } catch (e) { showToast(e.message, 'error'); return; }
    prepararModalPix('Chave Pix padrão', pixPadrao?.chave, 'Remover chave');
}

function fecharPix() {
    limparErroConvidado();
    document.getElementById('pix-modal').classList.remove('active');
}

let salvandoPix = false;

async function salvarChavePix(chave) {
    if (salvandoPix) return;
    salvandoPix = true;
    const botoes = document.querySelectorAll('#pix-modal .modal-footer .btn');
    botoes.forEach(b => { b.disabled = true; });
    try {
        if (pixContexto === 'perfil') {
            const salvo = await chamarApiConta('/chave-pix', 'PUT', { chave });
            if (!salvo) return;
            pixPadrao = { chave: salvo.chave, tipo: salvo.tipo };
            fecharPix();
            showToast(salvo.chave ? 'Chave Pix padrão salva.' : 'Chave Pix padrão removida.');
            return;
        }

        const churras = churrascoDivisaoAtual;
        const salvo = await executarNaFila(() => chamarApiChurrasco(`/${churras.id}/chave-pix`, 'PUT', { chave }));
        if (!salvo) return;
        atualizarChurrascoNaMemoria({ id: churras.id, chavePix: salvo.chave });
        fecharPix();
        renderizarDivisao();
        showToast(salvo.chave ? 'Chave Pix do churrasco salva.' : 'Chave Pix removida deste churrasco.');
        if (salvo.chave && !pixPadrao?.chave) document.getElementById('pix-padrao-modal').classList.add('active');
    } catch (e) {
        showToast(e.message, 'error');
    } finally {
        salvandoPix = false;
        botoes.forEach(b => { b.disabled = false; });
    }
}

function confirmarPix(evento) {
    evento?.preventDefault();
    const campo = document.getElementById('pix-chave');
    const r = normalizarChavePix(campo.value);
    if (r.erro || (r.vazio && pixContexto === 'churrasco')) {
        marcarErroConvidado(campo, r.erro || 'Informe a chave Pix.');
        campo.focus();
        return;
    }
    salvarChavePix(r.vazio ? null : r.chave);
}

function removerPix() {
    salvarChavePix(null);
}

function usarChavePadraoNoChurrasco() {
    if (!pixPadrao?.chave) return;
    pixContexto = 'churrasco';
    salvarChavePix(pixPadrao.chave);
}

function abrirRemoverPix() {
    document.getElementById('pix-remover-modal').classList.add('active');
}

function responderRemoverPix(sim) {
    document.getElementById('pix-remover-modal').classList.remove('active');
    if (!sim) return;
    pixContexto = 'churrasco';
    salvarChavePix(null);
}

async function responderPixPadrao(sim) {
    document.getElementById('pix-padrao-modal').classList.remove('active');
    if (!sim) return;
    const chave = churrascoDivisaoAtual?.chavePix;
    if (!chave) return;
    try {
        const salvo = await chamarApiConta('/chave-pix', 'PUT', { chave });
        if (!salvo) return;
        pixPadrao = { chave: salvo.chave, tipo: salvo.tipo };
        showToast('Pronto: essa chave vale para os próximos churrascos.');
    } catch (e) {
        showToast(e.message, 'error');
    }
}

document.getElementById('pix-modal')?.addEventListener('input', () => {
    limparErroConvidado();
    atualizarDicaPix();
});

document.getElementById('pix-modal')?.addEventListener('keydown', evento => {
    if (evento.key === 'Enter' && evento.target.tagName === 'INPUT') confirmarPix(evento);
});
