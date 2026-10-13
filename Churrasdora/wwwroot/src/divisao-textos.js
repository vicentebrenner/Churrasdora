// Textos da aba Divisão que dependem só dos números: puros (sem DOM), testados em tests/divisao-textos.test.js. Carrega depois de divisao.js.

function fraseLevaDivisao(convidado, itensLista, reais) {
    const itemPorChave = new Map(itensLista.map(i => [chaveDoItemLista(i), i]));
    const detalhePorChave = new Map((convidado.levaDetalhes || []).map(d => [d.chave, d]));
    const partes = (convidado.leva || []).filter(chave => itemPorChave.has(chave)).map(chave => {
        const nome = itemPorChave.get(chave).nome;
        const detalhe = detalhePorChave.get(chave);
        if (!detalhe) return nome;
        if (detalhe.modo === MODO_LEVA.POR_CONTA_DELE) return `${nome} de presente (sai do total)`;
        if (detalhe.modo === MODO_LEVA.SEM_TROCO) return `${nome} (${reais(detalhe.custo)}), descontado da parte de ${convidado.nome}`;
        return `${nome} (${reais(detalhe.custo)}) e recebe de volta`;
    });
    const separador = partes.some(p => p.includes('(')) ? '; ' : ', ';
    return partes.length === 0 ? '' : `Levou ${partes.join(separador)}`;
}

function textoFaltamNomes(semNome, valorSemNome, reais) {
    if (semNome <= 0) return '';
    const quem = semNome === 1 ? 'Falta 1 nome na lista de convidados. Já entra' : `Faltam ${semNome} nomes na lista de convidados. Já entram`;
    return `${quem} no cálculo (${reais(valorSemNome)}).`;
}

// Quem paga mas ainda não tem nome na lista de convidados, e quanto isso representa.
function faltaGenteNaLista(d, convidados, churras) {
    const noCalculo = convidados.filter(g => valorDoConvidado(d, g, churras).valor !== null).length;
    const devidos = convidados.map(g => valorDoConvidado(d, g, churras).devido).filter(v => v > 0.004);
    return {
        semNome: Math.max(0, d.pagantes - noCalculo),
        valorSemNome: Math.max(0, d.valorACobrar - devidos.reduce((soma, v) => soma + v, 0))
    };
}

function linhasResumoDivisao(d, reais) {
    const quem = d.pagantes === 0 ? 'Ninguém está dividindo a conta' : `${d.pagantes} ${d.pagantes === 1 ? 'pessoa divide' : 'pessoas dividem'} a conta`;
    const linhas = [quem, `Total do churrasco ${reais(d.valorTotal + d.valorRemovido)}`];
    if (d.valorRemovido > 0.004) linhas.push(`Fora da conta, de presente: ${reais(d.valorRemovido)}`);
    return linhas;
}

// Como o valor de quem paga foi montado quando o que ele leva abateu parte da parte dele; vazio se a conta não fecha.
function textoOrigemDoValor(meu, dinheiro) {
    if (!(meu.valor > 0) || !(meu.credito > 0.004) || !(meu.devido > 0)) return '';
    const parte = emCentavos(meu.valor);
    const abatido = emCentavos(meu.credito);
    if (parte - abatido !== emCentavos(meu.devido)) return '';
    return `Sua parte é ${dinheiro(emReais(parte))}, menos ${dinheiro(emReais(abatido))} do que você leva.`;
}
