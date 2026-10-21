function proximaEstrelaFeedback(atual, tecla) {
    if (tecla === 'Home') return 1;
    if (tecla === 'End') return 5;
    if (tecla === 'ArrowRight' || tecla === 'ArrowUp') return Math.min(5, atual + 1);
    if (tecla === 'ArrowLeft' || tecla === 'ArrowDown') return Math.max(1, atual - 1);
    return null;
}

function configurarAcordeoesAcessiveis() {
    document.querySelectorAll('.accordion-card').forEach(card => {
        const botao = card.querySelector('.accordion-header');
        const conteudo = card.querySelector('.accordion-body');
        if (!botao || !conteudo) return;
        if (!conteudo.id) conteudo.id = card.id + '-conteudo';
        botao.setAttribute('aria-controls', conteudo.id);
        botao.setAttribute('aria-expanded', String(card.classList.contains('open')));
    });
}
