// O Render grátis dorme sem acesso e leva cerca de 1 min para acordar. Se o site não responder em poucos segundos,
// mostra a tela de espera, que abre o site sozinha quando ele acordar.
import paginaEspera from './acordando.html';

const LIMITE_MS = 4000;
// Só o Program.cs manda este CSP: distingue o site de uma página de erro ou de espera do próprio Render.
const veioDoSite = resposta => (resposta.headers.get('Content-Security-Policy') || '').includes('csp-report');

const telaDeEspera = () => new Response(paginaEspera, {
    status: 503,
    headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': '60',
        'X-Robots-Tag': 'noindex',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; frame-ancestors 'none'"
    }
});

export default {
    async fetch(request, env, ctx) {
        ctx.passThroughOnException();
        const abrindoPagina = request.method === 'GET' && (request.headers.get('Accept') || '').includes('text/html');
        if (!abrindoPagina) return fetch(request);

        const doSite = fetch(request, { redirect: 'manual' }).catch(() => null);
        // Mantém o pedido vivo depois da tela de espera: é ele que acorda o servidor.
        ctx.waitUntil(doSite);
        const resposta = await Promise.race([doSite, new Promise(pronto => setTimeout(pronto, LIMITE_MS, null))]);
        return resposta && veioDoSite(resposta) ? resposta : telaDeEspera();
    }
};
