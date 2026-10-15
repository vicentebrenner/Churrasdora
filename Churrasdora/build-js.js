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
const { minify } = require('terser');

const ARQUIVOS = ['escapar.js', 'divisao.js', 'divisao-textos.js', 'pixbr.js', 'pix.js', 'local-mapa.js', 'mapa.js', 'clima.js', 'exportacao.js', 'convite-opcoes.js', 'convite.js', 'historico-filtro.js', 'convidados-lote.js', 'wizard.js', 'wizard-form.js', 'convidado.js', 'app.js', 'c2lmbbva.js'];

const opcoesTerser = {
    mangle: { toplevel: false },
    compress: true,
    format: { comments: false },
};

async function main() {
    for (const nome of ARQUIVOS) {
        const origem = path.join(__dirname, 'wwwroot', 'src', nome);
        const destino = path.join(__dirname, 'wwwroot', nome);

        const codigoOriginal = fs.readFileSync(origem, 'utf8');
        const resultado = await minify(codigoOriginal, opcoesTerser);

        if (resultado.error) {
            throw resultado.error;
        }

        fs.writeFileSync(destino, resultado.code, 'utf8');
        const tamanhoOriginal = Buffer.byteLength(codigoOriginal, 'utf8');
        const tamanhoMinificado = Buffer.byteLength(resultado.code, 'utf8');
        console.log(`${nome}: ${tamanhoOriginal} bytes -> ${tamanhoMinificado} bytes (${destino})`);
    }
}

main().catch((err) => {
    console.error('Erro ao minificar:', err);
    process.exit(1);
});
