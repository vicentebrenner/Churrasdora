// Passos do uso enviados ao Google Analytics (consent.js). Vai só o nome do passo e o modo de uso:
// nunca nome, texto, link de convite nem dado do churrasco. Testes em tests/medicao.test.js.

let calculoIniciadoMedido = false;
let origemVisitante = null;

function medir(passo, detalhes = {}) {
    try {
        if (typeof window.gtag !== 'function' || localStorage.getItem('churrasdora_cookie_consent') === 'recusado') return;
        window.gtag('event', passo, detalhes);
    } catch (e) { return; }
}

function detalhesDoCalculo() {
    return { modo: modoVisitante ? 'sem_conta' : 'com_conta', ...(modoVisitante && origemVisitante ? { origem: origemVisitante } : {}) };
}

function medirInicioDoCalculo() {
    if (calculoIniciadoMedido || churrascoEditandoId) return;
    calculoIniciadoMedido = true;
    medir('calculo_iniciado', detalhesDoCalculo());
}

function medirFimDoCalculo() {
    medirInicioDoCalculo();
    calculoIniciadoMedido = false;
    medir('calculo_concluido', detalhesDoCalculo());
}

document.addEventListener('DOMContentLoaded', () => {
    const formulario = document.getElementById('churrasco-form');
    ['click', 'input'].forEach(evento => formulario.addEventListener(evento, medirInicioDoCalculo));
});
