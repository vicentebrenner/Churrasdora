const PREFIXO_CACHE = 'churrasdora-casco-';
const CASCO = {"versao":"1.1.342-71efab972e60","arquivos":["colaboracao.js?v=1.0.0","consent.js?v=1.3","manifest.json?v=2.0","apple-touch-icon.png?v=2.0","styles.css?v=1.1.339","catalogo-itens.js?v=3","escapar.js?v=1.0.0","divisao.js?v=1.0.3","divisao-textos.js?v=1.0.14","pixbr.js?v=1.0.0","api.js?v=1.0.2","pix.js?v=1.0.11","mapa.js?v=1.0.23","clima.js?v=1.0.2","exportacao.js?v=1.0.6","medicao.js?v=1.0.0","convite-opcoes.js?v=1.0.5","convite.js?v=1.0.30","convidados-lote.js?v=1.0.0","wizard.js?v=1.0.11","wizard-form.js?v=1.0.16","local-mapa.js?v=1.0.6","historico-filtro.js?v=1.0.2","acessibilidade.js?v=1.0.0","dialogos.js?v=1.0.0","lembretes.js?v=1.0.0","como-foi.js?v=1.0.2","rascunho-visitante.js?v=1.0.1","offline.js?v=1.0.2","historico.js?v=1.0.0","repetir.js?v=1.0.0","notificacoes.js?v=1.0.0","avisos-celular.js?v=1.0.0","visitante.js?v=1.0.0","app.js?v=1.1.342","capacitor-bridge.js?v=15"]};
const cacheAtual = PREFIXO_CACHE + CASCO.versao;
const base = new URL(self.registration.scope);
const index = new URL('index.html', base);
const enderecosDoApp = new Set([base.pathname, base.pathname + 'app', index.pathname]);
const recursos = new Set(CASCO.arquivos.map(caminho => new URL(caminho, base).href));
let desligado = false;

function ehApp(url) {
    return url.origin === base.origin && enderecosDoApp.has(url.pathname);
}

async function limparCaches(exceto) {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter(nome => nome.startsWith(PREFIXO_CACHE) && nome !== exceto).map(nome => caches.delete(nome)));
}

self.addEventListener('install', evento => evento.waitUntil((async () => {
    const cache = await caches.open(cacheAtual);
    try {
        const arquivos = [index.href, ...recursos].map(url => new Request(url, { cache: 'reload', redirect: 'error' }));
        await cache.addAll(arquivos);
    } catch (erro) {
        await caches.delete(cacheAtual);
        throw erro;
    }
    await self.skipWaiting();
})()));

self.addEventListener('activate', evento => evento.waitUntil((async () => {
    await limparCaches(cacheAtual);
    await self.clients.claim();
})()));

self.addEventListener('message', evento => {
    if (evento.data !== 'desligar' || !evento.source?.url || !ehApp(new URL(evento.source.url))) return;
    desligado = true;
    evento.waitUntil(limparCaches());
});

self.addEventListener('fetch', evento => {
    const req = evento.request;
    if (desligado || req.method !== 'GET') return;
    if (req.mode === 'navigate') {
        if (ehApp(new URL(req.url))) evento.respondWith(fetch(req).catch(async () =>
            (await caches.match(index.href, { cacheName: cacheAtual })) || Response.error()));
        return;
    }
    if (!recursos.has(req.url)) return;
    evento.respondWith((async () => {
        const cliente = evento.clientId && await self.clients.get(evento.clientId);
        if (!cliente || !ehApp(new URL(cliente.url))) return fetch(req);
        return (await caches.match(req, { cacheName: cacheAtual })) || fetch(req);
    })());
});
