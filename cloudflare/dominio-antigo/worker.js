// Atende vicentebrenner.com sem ocupar um domínio do plano do Render. Repete as regras do Program.cs:
// a /api é repassada ao site novo e o app Android até a 1.0.17, que só abre por aqui, recebe o aviso para atualizar.
import paginaAtualizar from './atualizar.html';

const NOVO = 'https://churrasdora.vicentebrenner.com';
const PAGINAS_ANTIGAS = new Set(['/privacidade.html', '/redefinir-senha.html', '/excluir-conta.html']);

// O monitor do Sentry chama este endereço a cada 10 min (site e banco). No horário abaixo (Brasília) a checagem chega ao site e
// mantém o Render acordado; fora dele responde aqui mesmo, para o servidor dormir e poupar as 750 h grátis do mês.
const CHECAGEM = '/checagem/churrasdora';
const HORA_INICIO = 11;
const HORA_FIM = 21;
const horaDeBrasilia = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));

async function checar() {
    const hora = horaDeBrasilia();
    if (hora < HORA_INICIO || hora >= HORA_FIM) return texto('Fora do horário: servidor pode dormir.', 200);
    const resposta = await fetch(NOVO + '/api/saude', { redirect: 'manual' });
    return texto(`Churrasdora respondeu ${resposta.status}.`, resposta.status === 200 ? 200 : 503);
}

const redirecionar = destino => new Response(null, { status: 302, headers: { Location: destino } });
const avisoParaAtualizar = () => new Response(paginaAtualizar, {
    headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex'
    }
});
const texto = (corpo, status) => new Response(corpo, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export default {
    async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === CHECAGEM) return checar();

        const comPrefixo = /^\/churrasdora(?=\/|$)/i.test(url.pathname);
        const caminho = comPrefixo ? url.pathname.slice('/churrasdora'.length) : url.pathname;
        const destino = NOVO + (caminho || '/') + url.search;
        const ehApi = /^\/api(\/|$)/i.test(caminho);

        if (!comPrefixo && !ehApi) {
            if (caminho === '/') return texto('Em breve.', 200);
            if (PAGINAS_ANTIGAS.has(caminho.toLowerCase())) return redirecionar(destino);
            return texto('Página não encontrada.', 404);
        }

        const leitura = request.method === 'GET' || request.method === 'HEAD';
        if (leitura && !ehApi) {
            const webView = (request.headers.get('User-Agent') || '').includes('; wv)');
            const pagina = !caminho || caminho === '/' || /\.html$/i.test(caminho);
            return webView && pagina ? avisoParaAtualizar() : redirecionar(destino);
        }

        return fetch(new Request(destino, request), { redirect: 'manual' });
    }
};
