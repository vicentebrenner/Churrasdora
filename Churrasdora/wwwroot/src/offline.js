const OfflineChecklist = (() => {
    const CHAVE = 'churras_checklist_offline';
    const PREFIXO_CACHE = 'churrasdora-casco-';
    const VALIDADE = 30 * 24 * 60 * 60 * 1000;
    const LIMITE_MARCAS = 2000;
    const LIMITE_LISTAS = 10;
    const LIMITE_TEXTO = 1800000;

    function usuario(token) {
        try {
            const trecho = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
            const id = JSON.parse(atob(trecho)).sub;
            return typeof id === 'string' && id && id !== 'superadmin' ? id : null;
        } catch { return null; }
    }

    function novo(dono) {
        return { dono, historico: [], compartilhados: [], listas: [], fila: [], ordem: 0 };
    }

    function ler(dono, agora = Date.now()) {
        try {
            const salvo = JSON.parse(localStorage.getItem(CHAVE));
            if (!dono || salvo?.dono !== dono || !Array.isArray(salvo.fila)
                || !Array.isArray(salvo.listas) || !Array.isArray(salvo.historico)) return novo(dono);
            return { ...salvo, fila: salvo.fila.filter(m => agora - m.em < VALIDADE) };
        } catch { return novo(dono); }
    }

    function coalescer(dados, churrascoId, ids, comprado, em) {
        const alterados = new Set(ids);
        const fila = dados.fila.filter(m => m.churrascoId !== churrascoId || !alterados.has(m.id));
        let ordem = dados.ordem;
        for (const id of alterados) fila.push({ churrascoId, id, comprado, em, ordem: ++ordem });
        return fila.length <= LIMITE_MARCAS ? { ...dados, fila, ordem } : null;
    }

    function lote(fila) {
        if (!fila.length) return [];
        const [primeiro] = fila;
        const fim = fila.findIndex(m => m.churrascoId !== primeiro.churrascoId || m.comprado !== primeiro.comprado);
        return fila.slice(0, Math.min(500, fim < 0 ? fila.length : fim));
    }

    function aplicarMarcas(churrasco, marcas) {
        const estados = new Map(marcas.filter(m => m.churrascoId === churrasco.id).map(m => [m.id, m.comprado]));
        return { ...churrasco, listaDeCompras: churrasco.listaDeCompras.map(i => estados.has(i.id)
            ? { ...i, comprado: estados.get(i.id), quantidadeComprada: estados.get(i.id) ? i.quantidade : 0 } : i) };
    }

    function copiar(dados, id) {
        const lista = dados.listas.find(l => l.id === id);
        return lista ? aplicarMarcas(lista, dados.fila) : null;
    }

    function gravar(dados) {
        if (!dados) return false;
        try {
            let texto = JSON.stringify(dados);
            while (texto.length > LIMITE_TEXTO && dados.listas.length > 1) {
                dados.listas.pop();
                texto = JSON.stringify(dados);
            }
            if (texto.length > LIMITE_TEXTO) return false;
            localStorage.setItem(CHAVE, texto);
            return true;
        } catch { return false; }
    }

    const disponivel = () => !!navigator.locks;
    function alterar(dono, atualizar) {
        if (!dono || !disponivel()) return Promise.resolve(false);
        return navigator.locks.request('churras-checklist-dados', () => {
            if (usuario(localStorage.getItem('churras_token')) !== dono) return false;
            return gravar(atualizar(ler(dono)));
        }).catch(() => false);
    }

    function encerrar(dono, reservar) {
        const limpar = () => {
            try {
                const salvo = JSON.parse(localStorage.getItem(CHAVE));
                if (dono && salvo?.dono !== dono) return;
                const dados = ler(dono);
                if (reservar && dono && dados.fila.length) {
                    gravar({ ...novo(dono), fila: dados.fila, ordem: dados.ordem });
                    return;
                }
                localStorage.removeItem(CHAVE);
            } catch {}
        };
        if (disponivel()) return navigator.locks.request('churras-checklist-dados', limpar).catch(() => {});
        limpar();
    }

    function resumo(c) {
        const { id, nomeEvento, dataEvento, horarioEvento, duracaoHoras, valorTotal, totalCarneKg, convidados, localEvento, meuPapel, donoPrimeiroNome } = c;
        return { id, nomeEvento, dataEvento, horarioEvento, duracaoHoras, valorTotal, totalCarneKg, convidados, localEvento, meuPapel, donoPrimeiroNome };
    }

    function guardarLista(dono, churrasco) {
        if (!Array.isArray(churrasco?.listaDeCompras)) return Promise.resolve(false);
        const compartilhado = churrasco.meuPapel === 'ajudante' || churrasco.meuPapel === 'editor';
        const listaDeCompras = compartilhado ? churrasco.listaDeCompras.map(i => {
            const { id, nome, categoria, quantidade, unidadeMedida, valorAproximado, comprado, quantidadeComprada, avulso } = i;
            return { id, nome, categoria, quantidade, unidadeMedida, valorAproximado, comprado, quantidadeComprada, avulso };
        }) : churrasco.listaDeCompras;
        const lista = { ...resumo(churrasco), listaDeCompras };
        return alterar(dono, dados => ({
            ...dados, listas: [lista, ...dados.listas.filter(c => c.id !== lista.id)].slice(0, LIMITE_LISTAS)
        }));
    }

    function remover(dados, id) {
        return { ...dados, listas: dados.listas.filter(c => c.id !== id), historico: dados.historico.filter(c => c.id !== id),
            compartilhados: (dados.compartilhados || []).filter(c => c.id !== id), fila: dados.fila.filter(m => m.churrascoId !== id) };
    }

    function confirmar(dados, enviadas, desapareceu) {
        const ordens = new Set(enviadas.map(m => m.ordem));
        const churrascoId = enviadas[0].churrascoId;
        if (desapareceu) return remover(dados, churrascoId);
        return {
            ...dados,
            fila: dados.fila.filter(m => !ordens.has(m.ordem)),
            listas: dados.listas.map(c => c.id === churrascoId ? aplicarMarcas(c, enviadas) : c)
        };
    }

    async function configurarWorker() {
        if (!('serviceWorker' in navigator)) return;
        // "/" no subdomínio próprio, "/churrasdora/" nos outros endereços.
        const escopo = new URL('./', location.href);
        try {
            if (localStorage.getItem('churras_sw_desligado') === '1') {
                const registro = await navigator.serviceWorker.getRegistration(escopo.pathname);
                if (registro?.scope === escopo.href) {
                    registro.active?.postMessage('desligar');
                    await registro.unregister();
                }
                if ('caches' in window) {
                    const nomes = await caches.keys();
                    await Promise.all(nomes.filter(n => n.startsWith(PREFIXO_CACHE)).map(n => caches.delete(n)));
                }
                return;
            }
            await navigator.serviceWorker.register(escopo.pathname + 'sw.js', { scope: escopo.pathname });
        } catch {}
    }

    function enviar(trabalho, seLivre = false) {
        return disponivel() ? navigator.locks.request('churras-checklist-envio', { ifAvailable: seLivre },
            trava => trava ? trabalho() : false) : seLivre ? Promise.resolve(false) : trabalho();
    }

    return {
        CHAVE, usuario, novo, ler, coalescer, lote, copiar, aplicarMarcas, alterar, encerrar, resumo,
        guardarLista, confirmar, remover, configurarWorker, enviar, disponivel
    };
})();
