function indiceFocoDialogo(atual, total, anterior) {
    if (!total) return -1;
    if (atual < 0) return anterior ? total - 1 : 0;
    return (atual + (anterior ? -1 : 1) + total) % total;
}

const Dialogos = (() => {
    let pilha = [];
    let anterior = null;
    let ultimoFoco = null;
    let sincronizando = false;
    let fecharPorId;
    let camadaBase = 0;
    const inertes = new Map();
    const seletor = 'a[href],button,input,select,textarea,[tabindex],[contenteditable="true"]';

    function controles(modal) {
        return Array.from(modal.querySelectorAll(seletor)).filter(el =>
            el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]')
            && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
    }

    function focar(modal) {
        const campos = controles(modal);
        const util = campos.find(el => el.matches('[autofocus],input,select,textarea'))
            || campos.find(el => !el.closest('.modal-header')) || campos[0] || modal;
        util.focus({ preventScroll: true });
    }

    function restaurarPagina() {
        inertes.forEach((valor, el) => { el.inert = valor; });
        inertes.clear();
    }

    function isolar(modal) {
        for (let ramo = modal; ramo && ramo !== document.body; ramo = ramo.parentElement) {
            for (const irmao of ramo.parentElement.children) {
                if (irmao === ramo) continue;
                inertes.set(irmao, irmao.inert);
                irmao.inert = true;
            }
        }
    }

    function sincronizar() {
        if (sincronizando) return;
        sincronizando = true;
        try {
            const topoAnterior = pilha.at(-1);
            const ativos = Array.from(document.querySelectorAll('.modal.active'));
            const fechados = pilha.filter(entrada => !ativos.includes(entrada.modal));
            pilha = pilha.filter(entrada => ativos.includes(entrada.modal));
            fechados.forEach(entrada => {
                entrada.modal.style.zIndex = entrada.zIndex;
                entrada.modal.removeAttribute('aria-modal');
            });
            for (const modal of ativos) {
                if (pilha.some(entrada => entrada.modal === modal)) continue;
                const titulo = modal.querySelector('h1,h2,h3,h4,h5,h6');
                modal.setAttribute('role', 'dialog');
                modal.tabIndex = -1;
                if (titulo) {
                    if (!titulo.id) titulo.id = modal.id + '-titulo-dialogo';
                    modal.setAttribute('aria-labelledby', titulo.id);
                } else if (!modal.hasAttribute('aria-label')) modal.setAttribute('aria-label', 'Diálogo');
                const origem = modal.contains(document.activeElement) ? anterior : document.activeElement;
                pilha.push({ modal, origem, zIndex: modal.style.zIndex });
            }
            restaurarPagina();
            const topo = pilha.at(-1);
            pilha.forEach((entrada, indice) => {
                entrada.modal.style.zIndex = String(camadaBase + indice);
                entrada.modal.setAttribute('aria-modal', String(entrada === topo));
            });
            if (topo) isolar(topo.modal);
            if (topo !== topoAnterior) {
                const origem = topoAnterior && fechados.includes(topoAnterior) ? topoAnterior.origem : null;
                if (origem?.isConnected && !origem.closest('[inert]') && origem.getClientRects().length
                    && (!topo || topo.modal.contains(origem))) origem.focus({ preventScroll: true });
                else if (topo) focar(topo.modal);
            }
        } finally {
            sincronizando = false;
        }
    }

    function iniciar(fechar) {
        if (fecharPorId) return;
        fecharPorId = fechar;
        camadaBase = Math.max(0, ...Array.from(document.querySelectorAll('.modal')).map(el => Number(getComputedStyle(el).zIndex) || 0));
        ultimoFoco = document.activeElement;
        document.addEventListener('focusin', evento => {
            anterior = ultimoFoco;
            ultimoFoco = evento.target;
            sincronizar();
            const modal = pilha.at(-1)?.modal;
            if (modal && !modal.contains(evento.target)) focar(modal);
        });
        document.addEventListener('keydown', evento => {
            const modal = pilha.at(-1)?.modal;
            if (!modal) return;
            if (evento.key === 'Escape') {
                evento.preventDefault();
                evento.stopImmediatePropagation();
                fecharPorId(modal.id);
            } else if (evento.key === 'Tab') {
                const campos = controles(modal);
                const indice = indiceFocoDialogo(campos.indexOf(document.activeElement), campos.length, evento.shiftKey);
                evento.preventDefault();
                (campos[indice] || modal).focus();
            }
        }, true);
        new MutationObserver(registros => {
            if (registros.some(r => r.type === 'attributes' ? r.target.matches('.modal')
                : [...r.addedNodes, ...r.removedNodes].some(n => n.matches?.('.modal') || n.querySelector?.('.modal')))) sincronizar();
        }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
        sincronizar();
    }

    return { iniciar, atual: () => pilha.at(-1)?.modal || null };
})();
