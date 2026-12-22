// Atende vicentebrenner.com sem ocupar um domínio do plano do Render. Repete as regras do Program.cs:
// o app Android até a 1.0.17 só abre por aqui, então a WebView dele e a /api são repassadas ao site novo.
const NOVO = 'https://churrasdora.vicentebrenner.com';
const PAGINAS_ANTIGAS = new Set(['/privacidade.html', '/redefinir-senha.html', '/excluir-conta.html']);

// O monitor do Sentry chama este endereço a cada 10 min. No horário abaixo (Brasília) a checagem chega ao site e
// mantém o Render acordado; fora dele responde aqui mesmo, para o servidor dormir e poupar as 750 h grátis do mês.
const CHECAGEM = '/checagem/churrasdora';
const HORA_INICIO = 11;
const HORA_FIM = 22;
const horaDeBrasilia = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));

async function checar() {
    const hora = horaDeBrasilia();
    if (hora < HORA_INICIO || hora >= HORA_FIM) return texto('Fora do horário: servidor pode dormir.', 200);
    const resposta = await fetch(NOVO + '/', { method: 'HEAD', redirect: 'manual' });
    return texto(`Churrasdora respondeu ${resposta.status}.`, resposta.status === 200 ? 200 : 503);
}

const redirecionar = destino => new Response(null, { status: 302, headers: { Location: destino } });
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
        const appAntigo = (request.headers.get('User-Agent') || '').includes('; wv)');
        if (leitura && !ehApi && !appAntigo) return redirecionar(destino);

        // Sem a barra final, os caminhos relativos do site sairiam da pasta /churrasdora/.
        if (!caminho) return redirecionar(`${url.origin}/churrasdora/${url.search}`);

        return fetch(new Request(destino, request), { redirect: 'manual' });
    }
};
