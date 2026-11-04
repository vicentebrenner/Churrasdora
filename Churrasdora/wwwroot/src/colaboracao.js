const Colaboracao = (() => {
    const CHAVE = 'churras_convite_colaboracao';
    const PREFIXO = '#colaborar=';
    const PERMISSAO = 'Você não tem permissão para isso neste churrasco.';

    function ehFragmento(fragmento) { return typeof fragmento === 'string' && fragmento.startsWith(PREFIXO); }

    function tokenDoFragmento(fragmento) {
        const token = ehFragmento(fragmento) ? fragmento.slice(PREFIXO.length) : '';
        return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
    }

    function capturar(local, navegacao, armazenamento) {
        if (!ehFragmento(local.hash)) return false;
        const token = tokenDoFragmento(local.hash);
        navegacao.replaceState(null, '', local.pathname + local.search);
        try {
            if (token) armazenamento().setItem(CHAVE, token);
            else armazenamento().removeItem(CHAVE);
        } catch {}
        return true;
    }

    function papel(churrasco) {
        if (!churrasco) return null;
        const valor = churrasco.meuPapel ?? 'dono';
        return ['dono', 'editor', 'ajudante'].includes(valor) ? valor : null;
    }

    function rotulo(valor) {
        return valor === 'editor' ? 'Co-organizador' : valor === 'ajudante' ? 'Ajudante' : 'Dono';
    }

    function selo(churrasco) {
        const atual = papel(churrasco);
        return atual === 'editor' || atual === 'ajudante' ? 'Você é ' + rotulo(atual).toLowerCase() : '';
    }

    function validade(valor) {
        const data = new Date(valor);
        return valor && Number.isFinite(data.getTime()) ? data.toLocaleString('pt-BR', {
            dateStyle: 'short', timeStyle: 'short'
        }) : '';
    }

    const podeEditar = churrasco => ['dono', 'editor'].includes(papel(churrasco));
    const podeGerenciar = churrasco => papel(churrasco) === 'dono';
    const compartilhado = churrasco => ['editor', 'ajudante'].includes(papel(churrasco));
    return { CHAVE, PERMISSAO, ehFragmento, tokenDoFragmento, capturar, papel, rotulo, selo, validade, podeEditar, podeGerenciar, compartilhado };
})();
