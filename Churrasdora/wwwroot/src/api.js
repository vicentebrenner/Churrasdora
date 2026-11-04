// Chamada à API com o token do usuário: o mesmo tratamento de erro de rede, 401 e mensagem de erro em todo o app.
// Usa API_URL, currentToken e logout (de app.js) só na hora da chamada. Testes em tests/api.test.js.

async function chamarApi(prefixo, caminho, metodo = 'GET', corpo = null) {
    let res;
    try {
        res = await fetch(`${API_URL}${prefixo}${caminho}`, {
            method: metodo,
            headers: { 'Authorization': `Bearer ${currentToken}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
            body: corpo ? JSON.stringify(corpo) : undefined
        });
    } catch (e) {
        throw new Error('Sem conexão. Tente de novo.');
    }
    if (res.status === 401) {
        logout('Sua sessão expirou. Faça login novamente.', true);
        return null;
    }
    if (res.status === 403) throw new Error('Você não tem permissão para isso neste churrasco.');
    const resposta = await res.json().catch(() => null);
    if (!res.ok) throw new Error(resposta?.mensagem || 'Não consegui concluir. Tente de novo.');
    return resposta;
}

function chamarApiChurrasco(caminho, metodo = 'GET', corpo = null) {
    return chamarApi('/churrasco', caminho, metodo, corpo);
}

function chamarApiConta(caminho, metodo = 'GET', corpo = null) {
    return chamarApi('/auth', caminho, metodo, corpo);
}
