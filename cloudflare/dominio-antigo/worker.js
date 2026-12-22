// Atende vicentebrenner.com sem ocupar um domínio do plano do Render. Repete as regras do Program.cs:
// o app Android até a 1.0.17 só abre por aqui, então a WebView dele e a /api são repassadas ao site novo.
const NOVO = 'https://churrasdora.vicentebrenner.com';
const PAGINAS_ANTIGAS = new Set(['/privacidade.html', '/redefinir-senha.html', '/excluir-conta.html']);

const redirecionar = destino => new Response(null, { status: 302, headers: { Location: destino } });
const texto = (corpo, status) => new Response(corpo, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

export default {
    async fetch(request) {
        const url = new URL(request.url);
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
        const appAntigo = (request.headers.get('User-Agent') || '').includes('; wv)');
        if (leitura && !ehApi && !appAntigo) return redirecionar(destino);

        // Sem a barra final, os caminhos relativos do site sairiam da pasta /churrasdora/.
        if (!caminho) return redirecionar(`${url.origin}/churrasdora/${url.search}`);

        return fetch(new Request(destino, request), { redirect: 'manual' });
    }
};
