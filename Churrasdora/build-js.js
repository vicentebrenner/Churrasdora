// Minifica o JS de wwwroot/src/ pros arquivos de verdade servidos em wwwroot/ (2026-09-22,
// achado num QA externo: o JS legível/comentado dava pra qualquer visitante entender a estrutura
// inteira do app só de abrir o DevTools -- não é uma falha de segurança de verdade, já que a
// proteção real é sempre no backend, mas ajuda a não expor de graça a lógica de negócio/histórico
// de bugs documentado nos comentários).
//
// mangle.toplevel fica em false de propósito (é o padrão do Terser, mas deixado explícito aqui) --
// funções/variáveis de nível superior (ex: abrirDetalhes, excluirChurrasco) são chamadas por nome
// direto em atributos onclick="..." no HTML, que o Terser não enxerga (ele só analisa o .js
// isolado). Mangling no nível superior quebraria TODO onclick do app. Só o que é local dentro de
// cada função (variáveis internas) é encurtado.
//
// Rodar com `npm run build:js` sempre que mudar algo em wwwroot/src/app.js ou
// wwwroot/src/c2lmbbva.js, ANTES de commitar -- os arquivos em wwwroot/ são o que realmente é
// servido (versionados no git, não gerados no deploy -- o Render só builda o projeto .NET, não
// roda Node nenhum).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('node:crypto');
const { minify } = require('terser');

const ARQUIVOS = ['colaboracao.js', 'offline.js', 'rascunho-visitante.js', 'como-foi.js', 'lembretes.js', 'acessibilidade.js', 'tema.js', 'dialogos.js', 'escapar.js', 'divisao.js', 'divisao-textos.js', 'pixbr.js', 'api.js', 'pix.js', 'local-mapa.js', 'mapa.js', 'clima.js', 'exportacao.js', 'convite-opcoes.js', 'convite.js', 'historico-filtro.js', 'convidados-lote.js', 'wizard.js', 'wizard-form.js', 'convidado.js', 'app.js', 'c2lmbbva.js'];

const opcoesTerser = {
    mangle: { toplevel: false },
    compress: true,
    format: { comments: false },
};

// .js e .css servidos de wwwroot/ ganham um ".br" (brotli no nível máximo): o servidor entrega esse arquivo pronto
// em vez de comprimir a cada pedido (o plano grátis tem só 0,15 de CPU). Roda sempre, então também depois de editar um .css.
function arquivosParaPreComprimir(pasta) {
    return fs.readdirSync(pasta, { withFileTypes: true }).flatMap(item => {
        const caminho = path.join(pasta, item.name);
        if (item.isDirectory()) return item.name === 'src' ? [] : arquivosParaPreComprimir(caminho);
        return /\.(js|css)$/i.test(item.name) ? [caminho] : [];
    });
}

function preComprimirEstaticos() {
    const raiz = path.join(__dirname, 'wwwroot');
    let antes = 0;
    let depois = 0;
    arquivosParaPreComprimir(raiz).forEach(arquivo => {
        const conteudo = fs.readFileSync(arquivo);
        const comprimido = zlib.brotliCompressSync(conteudo, {
            params: {
                [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
                [zlib.constants.BROTLI_PARAM_LGWIN]: 24,
                [zlib.constants.BROTLI_PARAM_SIZE_HINT]: conteudo.length
            }
        });
        fs.writeFileSync(arquivo + '.br', comprimido);
        antes += conteudo.length;
        depois += comprimido.length;
    });
    console.log(`brotli: ${antes} bytes -> ${depois} bytes (${arquivosParaPreComprimir(raiz).length} arquivos .js/.css)`);
}

function atualizarCascoOffline() {
    const raiz = path.join(__dirname, 'wwwroot');
    const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
    const arquivos = [...new Set([...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)]
        .map(m => m[1]).filter(url => /^[\w./-]+\.(?:js|css|woff2?|png|json)\?v=[\w.-]+$/.test(url)
            && !url.startsWith('/') && !url.startsWith('c2lmbbva.') && !url.includes('..') && fs.existsSync(path.join(raiz, url.split('?')[0]))))];
    const versaoApp = arquivos.find(url => url.startsWith('app.js?v=')).split('=')[1];
    const worker = path.join(raiz, 'sw.js');
    const fonte = fs.readFileSync(worker, 'utf8');
    const material = html + fonte.replace(/^const CASCO = .*;$/m, '');
    const versao = versaoApp + '-' + crypto.createHash('sha256').update(material.replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);
    fs.writeFileSync(worker, fonte.replace(/^const CASCO = .*;$/m, 'const CASCO = ' + JSON.stringify({ versao, arquivos }) + ';'));
}

async function main() {
    for (const nome of ARQUIVOS) {
        const destino = path.join(__dirname, 'wwwroot', nome);

        const fontes = nome === 'convidado.js' ? ['convite-token.js', nome] : [nome];
        const codigoOriginal = fontes.map(fonte => fs.readFileSync(path.join(__dirname, 'wwwroot', 'src', fonte), 'utf8')).join('\n');
        const resultado = await minify(codigoOriginal, opcoesTerser);

        if (resultado.error) {
            throw resultado.error;
        }

        fs.writeFileSync(destino, resultado.code, 'utf8');
        const tamanhoOriginal = Buffer.byteLength(codigoOriginal, 'utf8');
        const tamanhoMinificado = Buffer.byteLength(resultado.code, 'utf8');
        console.log(`${nome}: ${tamanhoOriginal} bytes -> ${tamanhoMinificado} bytes (${destino})`);
    }
    atualizarCascoOffline();
    preComprimirEstaticos();
}

main().catch((err) => {
    console.error('Erro ao minificar:', err);
    process.exit(1);
});
