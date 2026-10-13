// Escape de texto do usuário para HTML: puro (sem DOM), testado em tests/escapar.test.js. Carrega antes de app.js e do JS do painel admin.

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Para uso dentro de onclick="fn('...')": primeiro o literal JS (barra, aspa simples, quebras de linha), depois o atributo HTML (& antes de tudo, senão "&#39;" digitado vira aspa).
function escapeAttr(str) {
    return String(str ?? '')
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/\n/g, '\\n')
        .replace(/\r/g, '\\r')
        .split(String.fromCharCode(0x2028)).join('\\u2028')
        .split(String.fromCharCode(0x2029)).join('\\u2029')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}
