function lerTokenDoFragmento(fragmento) {
    try {
        return decodeURIComponent((fragmento || '').replace(/^#/, ''));
    } catch {
        return '';
    }
}
