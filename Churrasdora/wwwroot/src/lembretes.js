function idsDosLembretes(churrascoId) {
    let hash = 2166136261;
    for (const caractere of String(churrascoId)) hash = Math.imul(hash ^ caractere.charCodeAt(0), 16777619) >>> 0;
    const base = (hash % 1073741823 + 1) * 2;
    return [base, base + 1];
}

function ajustarHorarioLembrete(quando, inicio, agora) {
    const data = new Date(quando);
    if (data.getHours() >= 22 || data.getHours() < 8) data.setHours(8, 0, 0, 0);
    return data > agora && data < inicio ? data : null;
}

function lembretesDoChurrasco(churrasco, agora = new Date()) {
    const partes = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(churrasco?.dataEvento || '');
    if (!partes || Number(partes[1]) < 1 || !churrasco.id) return [];
    const dia = new Date(0);
    dia.setFullYear(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]));
    dia.setHours(12, 0, 0, 0);
    if (dia.getFullYear() !== Number(partes[1]) || dia.getMonth() !== Number(partes[2]) - 1 || dia.getDate() !== Number(partes[3])) return [];
    const hora = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(churrasco.horarioEvento || '');
    if (churrasco.horarioEvento && !hora) return [];
    const inicio = new Date(dia);
    if (hora) inicio.setHours(Number(hora[1]), Number(hora[2]), 0, 0);
    else inicio.setHours(23, 59, 59, 999);
    const vespera = new Date(dia);
    vespera.setDate(vespera.getDate() - 1);
    vespera.setHours(18, 0, 0, 0);
    const manha = new Date(dia);
    if (hora && Number(hora[1]) < 10) {
        manha.setHours(Number(hora[1]) - 2, Number(hora[2]), 0, 0);
        if (manha.getDate() !== dia.getDate() || manha.getHours() < 8) manha.setTime(new Date(dia).setHours(8, 0, 0, 0));
    } else manha.setHours(9, 0, 0, 0);
    const ids = idsDosLembretes(churrasco.id);
    const nome = String(churrasco.nomeEvento || 'com os amigos');
    return [
        { id: ids[0], quando: vespera, titulo: 'Churrasco amanhã', texto: 'Amanhã é o churrasco ' + nome + '. Já conferiu a lista de compras?' },
        { id: ids[1], quando: manha, titulo: 'Churrasco hoje', texto: 'Hoje tem churrasco: ' + nome + '. Bom churrasco!' }
    ].flatMap(lembrete => {
        const quando = ajustarHorarioLembrete(lembrete.quando, inicio, agora);
        return quando ? [{ ...lembrete, quando }] : [];
    });
}
