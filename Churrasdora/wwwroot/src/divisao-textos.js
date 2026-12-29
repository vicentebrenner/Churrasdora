// Textos e formatos da Divisão, da lista de compras e da página do convidado que dependem só dos números: puros (sem DOM), testados em tests/divisao-textos.test.js. Carrega depois de divisao.js.

function fraseLevaDivisao(convidado, itensLista, reais) {
    const itemPorChave = new Map(itensLista.map(i => [chaveDoItemLista(i), i]));
    const detalhePorChave = new Map((convidado.levaDetalhes || []).map(d => [d.chave, d]));
    const chaves = (convidado.leva || []).filter(chave => itemPorChave.has(chave));
    const partes = chaves.map(chave => {
        const nome = itemPorChave.get(chave).nome;
        const detalhe = detalhePorChave.get(chave);
        if (!detalhe) return nome;
        if (detalhe.modo === MODO_LEVA.POR_CONTA_DELE) return `${nome} de presente (sai do total)`;
        if (detalhe.modo === MODO_LEVA.SEM_TROCO) return `${nome} (${reais(detalhe.custo)}), descontado da parte de ${convidado.nome}`;
        return `${nome} (${reais(detalhe.custo)}) e recebe de volta`;
    });
    const separador = chaves.some(chave => detalhePorChave.has(chave)) ? '; ' : ', ';
    return partes.length === 0 ? '' : `Levou ${partes.join(separador)}`;
}

function textoFaltamNomes(semNome, valorSemNome, reais) {
    if (semNome <= 0) return '';
    const quem = semNome === 1 ? 'Falta 1 nome na lista de convidados. Já entra' : `Faltam ${semNome} nomes na lista de convidados. Já entram`;
    return `${quem} no cálculo (${reais(valorSemNome)}).`;
}

// Número de pagantes escolhido à mão: quantos ainda não foram marcados como "Vai pagar" na lista.
function textoFaltamPagantes(quantos, valor, reais) {
    return `Falta marcar "Vai pagar" em ${quantos === 1 ? '1 pessoa' : `${quantos} pessoas`} da lista abaixo (${reais(valor)}).`;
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
    const total = `Total do churrasco ${reais(d.valorTotal + d.valorRemovido)}`;
    if (d.pagantes === 0) return [total];
    return [`${d.pagantes} ${d.pagantes === 1 ? 'pessoa divide' : 'pessoas dividem'} a conta`, total];
}

// Como o valor de quem paga foi montado quando o que ele leva abateu parte da parte dele; vazio se a conta não fecha.
function textoOrigemDoValor(meu, dinheiro) {
    if (!(meu.valor > 0) || !(meu.credito > 0.004) || !(meu.devido > 0)) return '';
    const parte = emCentavos(meu.valor);
    const abatido = emCentavos(meu.credito);
    if (parte - abatido !== emCentavos(meu.devido)) return '';
    return `Sua parte é ${dinheiro(emReais(parte))}, menos ${dinheiro(emReais(abatido))} do que você leva.`;
}

// Valor por pessoa mostrado em Detalhes: um valor, ou a faixa quando há perfis (bebe / não come carne) com partes diferentes.
function textoPorPessoaDetalhes(churras, d, reais) {
    if (churras.dividirConta === false) return 'A conta é sua (sem divisão)';
    if (d.pagantes === 0) return 'Sem pagantes';
    if (pagantesManuais(churras)) return `${reais(d.valorPara({}))} (${d.pagantes} ${d.pagantes === 1 ? 'paga' : 'pagam'})`;
    const centavos = perfisDaDivisao(d).map(p => emCentavos(p.valor));
    const menor = Math.min(...centavos);
    const maior = Math.max(...centavos);
    return menor === maior ? reais(emReais(menor)) : `${reais(emReais(menor))} a ${reais(emReais(maior))}`;
}

// Único formato de peso do app: vírgula, 1 a 2 casas ("1,6", "2,97").
function formatarKg(kg) {
    const n = Number(kg);
    return (Number.isFinite(n) && n > 0 ? n : 0).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

function textoKg(kg) {
    return `${formatarKg(kg)} kg`;
}

// Petiscos vendidos por peso (linguiça etc.): ficam fora do total de carne.
function petiscosEmKg(listaDeCompras) {
    return listaDeCompras
        .filter(i => i.categoria === CATEGORIA_PETISCO && i.unidadeMedida === 'kg')
        .reduce((soma, i) => soma + i.quantidade, 0);
}

// Quantos do contador de restrição já têm nome na lista de convidados e quantos ainda não.
function textoRestricaoSub(marcados, valor) {
    if (valor <= 0 && marcados <= 0) return '';
    if (marcados >= valor) return `${marcados} com nome na lista`;
    if (marcados === 0) return `${valor} sem nome na lista`;
    return `${marcados} com nome na lista · ${valor - marcados} sem nome`;
}

// Aviso do pop-up de adicionar convidados em lote: o tipo pode vir entre parênteses em cada linha; o escolhido vale para as linhas sem parênteses.
function textoTipoDoLote(tipo) {
    if (tipo == null) return 'Escreva o tipo entre parênteses, ex.: Ana (mulher), ou escolha um tipo abaixo.';
    return `Dica: escreva o tipo entre parênteses, ex.: Ana (mulher). Nomes sem parênteses entram como ${['Homem', 'Mulher', 'Criança'][tipo]}.`;
}

function rotuloTipoDoNovo(lote) {
    return lote ? 'Tipo dos nomes sem parênteses' : 'Tipo';
}

function textoErroTipoDoNovo(lote) {
    return lote
        ? 'Escolha o tipo dos nomes sem parênteses (ou escreva (homem), (mulher) ou (criança) em cada linha).'
        : 'Escolha se é homem, mulher ou criança.';
}

// Confirmação de "Limpar lista" da aba Convidados: quantos saem e o que some junto.
function textoLimparConvidados(quantidade) {
    const aviso = ' Isso não altera as quantidades nem a lista de compras. Você terá alguns segundos para desfazer.';
    const resto = ' da lista deste churrasco, com o que cada um leva e quem já pagou?' + aviso;
    if (quantidade <= 0) return { destaque: 'todos os convidados', resto, botao: 'Apagar tudo' };
    if (quantidade === 1) return { destaque: 'o convidado', resto: ' da lista deste churrasco, com o que ele leva e se já pagou?' + aviso, botao: 'Apagar 1 convidado' };
    return { destaque: `os ${quantidade} convidados`, resto, botao: `Apagar ${quantidade} convidados` };
}

// Rótulos das restrições no pop-up de adicionar: no singular para um nome, no plural quando vários nomes entram de uma vez.
function rotulosRestricaoDoNovo(lote) {
    return lote
        ? { naoBebe: 'Não bebem álcool', naoCome: 'Não comem carne' }
        : { naoBebe: 'Não bebe álcool', naoCome: 'Não come carne' };
}
