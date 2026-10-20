function temaClaroPreferido(escolha, sistemaClaro) {
    return escolha ? escolha === 'light' : !!sistemaClaro;
}

(function () {
    const consulta = window.matchMedia?.('(prefers-color-scheme: light)');
    function escolhaSalva() {
        try { return localStorage.getItem('churras_theme'); } catch { return null; }
    }
    function aplicar() {
        const claro = temaClaroPreferido(escolhaSalva(), consulta?.matches);
        document.documentElement.classList.toggle('light-theme', claro);
        document.documentElement.style.colorScheme = claro ? 'light' : 'dark';
        document.body?.classList.toggle('light-theme', claro);
    }
    aplicar();
    if (!document.body) {
        const observador = new MutationObserver(() => {
            if (!document.body) return;
            aplicar();
            observador.disconnect();
        });
        observador.observe(document.documentElement, { childList: true });
    }
    consulta?.addEventListener?.('change', aplicar);
    window.addEventListener('storage', evento => { if (evento.key === 'churras_theme' || evento.key === null) aplicar(); });
})();
