const PREFIXO_CACHE = 'churrasdora-casco-';
const CASCO = {"versao":"1.1.332-a070a8f325cb","arquivos":["colaboracao.js?v=1.0.0","consent.js?v=1.2","manifest.json?v=1.0","apple-touch-icon.png?v=1.1","styles.css?v=1.1.321","catalogo-itens.js?v=3","escapar.js?v=1.0.0","divisao.js?v=1.0.2","divisao-textos.js?v=1.0.13","pixbr.js?v=1.0.0","api.js?v=1.0.2","pix.js?v=1.0.11","mapa.js?v=1.0.23","clima.js?v=1.0.2","exportacao.js?v=1.0.5","convite-opcoes.js?v=1.0.5","convite.js?v=1.0.28","convidados-lote.js?v=1.0.0","wizard.js?v=1.0.10","wizard-form.js?v=1.0.16","local-mapa.js?v=1.0.6","historico-filtro.js?v=1.0.2","acessibilidade.js?v=1.0.0","dialogos.js?v=1.0.0","lembretes.js?v=1.0.0","como-foi.js?v=1.0.1","rascunho-visitante.js?v=1.0.0","offline.js?v=1.0.1","app.js?v=1.1.332","capacitor-bridge.js?v=12"]};
const cacheAtual = PREFIXO_CACHE + CASCO.versao;
const base = new URL(self.registration.scope);
const index = new URL('index.html', base);
const recursos = new Set(CASCO.arquivos.map(caminho => new URL(caminho, base).href));
let desligado = false;

function ehApp(url) {
    return url.origin === base.origin && (url.pathname === base.pathname || url.pathname === index.pathname);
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
