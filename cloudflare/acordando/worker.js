// O Render grátis dorme sem acesso e leva cerca de 1 min para acordar. Se o site não responder em poucos segundos,
// mostra a tela de espera, que abre o site sozinha quando ele acordar.
import paginaEspera from './acordando.html';
// Página inicial e páginas fixas que os robôs visitam de madrugada: saem daqui, sem acordar o Render. A cópia é feita na publicação:
// mudou algum destes arquivos, publique este Worker de novo.
import inicio from '../../Churrasdora/wwwroot/inicio.html';
import privacidade from '../../Churrasdora/wwwroot/privacidade.html';
import excluirConta from '../../Churrasdora/wwwroot/excluir-conta.html';
import verificacaoGoogle from '../../Churrasdora/wwwroot/googlea7c1c786e1ed424f.html';
import robots from '../../Churrasdora/wwwroot/robots.txt';
import sitemap from '../../Churrasdora/wwwroot/sitemap.xml';

const HTML = 'text/html; charset=utf-8';
const PAGINAS_FIXAS = {
    '/': [inicio, HTML],
    '/privacidade.html': [privacidade, HTML],
    '/excluir-conta.html': [excluirConta, HTML],
    '/googlea7c1c786e1ed424f.html': [verificacaoGoogle, HTML],
    '/robots.txt': [robots, 'text/plain; charset=utf-8'],
    '/sitemap.xml': [sitemap, 'text/xml; charset=utf-8']
};

const LIMITE_MS = 4000;
// Só o Program.cs manda este CSP: distingue o site de uma página de erro ou de espera do próprio Render.
const veioDoSite = resposta => (resposta.headers.get('Content-Security-Policy') || '').includes('csp-report');

// Impressão digital do conteúdo: quem já tem a página recebe só um 304, sem baixar de novo.
const etags = new Map();
async function etagDe(corpo) {
    if (!etags.has(corpo)) {
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(corpo)));
        etags.set(corpo, '"' + [...hash.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('') + '"');
    }
    return etags.get(corpo);
}

async function paginaFixa(request, [corpo, tipo]) {
    const etag = await etagDe(corpo);
    // O Cloudflare troca o ETag por W/"..." ao comprimir.
    const jaTem = (request.headers.get('If-None-Match') || '').includes(etag);
    return new Response(jaTem ? null : corpo, { status: jaTem ? 304 : 200, headers: { ...cabecalhosDaPagina(tipo), ETag: etag } });
}

// Mesmos cabeçalhos de segurança que o Program.cs manda nas páginas.
const cabecalhosDaPagina = tipo => ({
    'Content-Type': tipo,
    'Cache-Control': 'no-cache',
    'Content-Security-Policy': "default-src 'self'; worker-src 'self'; script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client https://challenges.cloudflare.com https://*.googletagmanager.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; frame-src https://accounts.google.com/gsi/ https://challenges.cloudflare.com; connect-src 'self' https://accounts.google.com/gsi/ https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=(), usb=(), serial=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=(), interest-cohort=()',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY'
});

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
        const fixa = PAGINAS_FIXAS[new URL(request.url).pathname];
        if (fixa && (request.method === 'GET' || request.method === 'HEAD')) return paginaFixa(request, fixa);

        const abrindoPagina = request.method === 'GET' && (request.headers.get('Accept') || '').includes('text/html');
        if (!abrindoPagina) return fetch(request);

        const doSite = fetch(request, { redirect: 'manual' }).catch(() => null);
        // Mantém o pedido vivo depois da tela de espera: é ele que acorda o servidor.
        ctx.waitUntil(doSite);
        const resposta = await Promise.race([doSite, new Promise(pronto => setTimeout(pronto, LIMITE_MS, null))]);
        return resposta && veioDoSite(resposta) ? resposta : telaDeEspera();
    }
};
