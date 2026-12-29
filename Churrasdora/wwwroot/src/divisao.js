// Motor da divisão da conta: puro (sem DOM), usado pelo app do anfitrião e pela página do convidado, e testado em tests/divisao.test.js.

// Ordem de exibição; os números são o ordinal de CategoriaItem (C#): bovina, suína, frango, cordeiro.
const CATEGORIAS_CARNE = [0, 2, 1, 8];
const CATEGORIA_PETISCO = 3;
const CATEGORIA_BEBIDA = 5;

const fatorPorcao = g => g.porcao === 0 ? 0.75 : g.porcao === 2 ? 1.25 : 1;

// Bebidas alcoólicas hoje (Business/Enums/Bebida.cs) -- Cerveja Sem Álcool fica de fora de propósito.
const NOMES_BEBIDA_ALCOOLICA = ['Cerveja', 'Vinho', 'Ice', 'Chopp', 'Beats'];

// Os produtos genéricos alcoólicos chegam marcados pelo servidor (bebidaAlcoolica); os fixos são reconhecidos pelo nome.
function ehBebidaAlcoolica(item) {
    return item.bebidaAlcoolica === true || NOMES_BEBIDA_ALCOOLICA.includes(item.nome);
}

function chaveDoItemLista(item) {
    return `${item.categoria}|${item.nome}`;
}

const emCentavos = valor => Math.round(valor * 100);
const emReais = centavos => centavos / 100;

// Como o item que o convidado leva entra na conta (mesmos números de LevaDetalhe.Modo no C#).
const MODO_LEVA = { RACHAR: 0, POR_CONTA_DELE: 1, SEM_TROCO: 2 };

// O que um convidado leva e muda na conta: itens por conta dele saem do total; o custo dos outros dois vira crédito.
function levaDoConvidado(g, chavesDaLista) {
    const resultado = { porContaDele: [], rachar: 0, semTroco: 0 };
    (g.levaDetalhes || []).forEach(detalhe => {
        if (!chavesDaLista.has(detalhe.chave)) return;
        if (detalhe.modo === MODO_LEVA.POR_CONTA_DELE) {
            resultado.porContaDele.push(detalhe.chave);
            return;
        }
        const custo = Number(detalhe.custo);
        if (!Number.isFinite(custo) || custo <= 0) return;
        if (detalhe.modo === MODO_LEVA.SEM_TROCO) resultado.semTroco += custo;
        else resultado.rachar += custo;
    });
    return resultado;
}

const ehCriancaFora = (g, churras) => g.tipo === 2 && !churras.cobrarCriancas;

// O dono escolheu quantas pessoas pagam (ex.: um por família): partes iguais, e só paga quem ele marcou.
const pagantesManuais = churras => churras.pagantesManual > 0;
const foraDaDivisao = (g, churras) => !!g.naoPaga || (pagantesManuais(churras) ? !g.pagaManual : ehCriancaFora(g, churras));

// Quem paga cada parte: carne só quem paga e come carne; álcool só quem paga e bebe; o resto, todo mundo que paga.
function calcularDivisao(churras, nomeados = []) {
    const c = churras.convidados;
    const manual = pagantesManuais(churras);
    const pagam = nomeados.filter(g => !foraDaDivisao(g, churras));
    const naoPagam = { homens: 0, mulheres: 0, criancas: 0 };
    const foraDaConta = { naoBebem: 0, naoComem: 0 };
    nomeados.forEach(g => {
        const fora = g.naoPaga || ehCriancaFora(g, churras);
        if (g.naoPaga) naoPagam[g.tipo === 2 ? 'criancas' : g.tipo === 1 ? 'mulheres' : 'homens']++;
        if (!fora) return;
        if (g.tipo !== 2 && g.naoBebeAlcool) foraDaConta.naoBebem++;
        if (g.naoComeCarne) foraDaConta.naoComem++;
    });
    const paga = campo => Math.max(0, (c[campo] || 0) - naoPagam[campo]);

    const homens = paga('homens');
    const mulheres = paga('mulheres');
    const criancasPagantes = churras.cobrarCriancas ? paga('criancas') : 0;
    const pagantes = manual ? Math.max(churras.pagantesManual, pagam.length) : homens + mulheres + criancasPagantes;
    const adultosPagantes = homens + mulheres;
    const bebedores = manual ? pagantes : adultosPagantes - Math.min(adultosPagantes, Math.max(0, (c.naoBebemAlcool || 0) - foraDaConta.naoBebem));
    const vegetarianos = manual ? 0 : Math.min(pagantes, Math.max(0, (c.naoComemCarne || 0) - foraDaConta.naoComem));
    const comemCarne = pagantes - vegetarianos;

    const itensDaLista = churras.listaDeCompras || [];
    const chavesDaLista = new Set(itensDaLista.map(chaveDoItemLista));
    const porContaDele = new Set();
    nomeados.forEach(g => levaDoConvidado(g, chavesDaLista).porContaDele.forEach(chave => porContaDele.add(chave)));
    const itensRemovidos = itensDaLista.filter(i => porContaDele.has(chaveDoItemLista(i)));
    const itens = itensDaLista.filter(i => !porContaDele.has(chaveDoItemLista(i)));

    const somar = lista => lista.reduce((soma, item) => soma + item.valorAproximado, 0);
    const valorTotal = somar(itens);
    const somaCarne = somar(itens.filter(i => CATEGORIAS_CARNE.includes(i.categoria)));
    const somaAlcool = somar(itens.filter(ehBebidaAlcoolica));
    const ajudaTotal = nomeados.reduce((soma, g) => soma + (g.ajuda || 0), 0);

    const ponderar = !manual && pagam.some(g => fatorPorcao(g) !== 1);
    const peso = (quantidade, aceita) => pagam.reduce((soma, g) => soma + (aceita(g) ? fatorPorcao(g) - 1 : 0), quantidade);
    const somaConsumo = ponderar ? somar(itens.filter(i =>
        (i.categoria === CATEGORIA_PETISCO || i.categoria === CATEGORIA_BEBIDA) && !ehBebidaAlcoolica(i))) : 0;
    const pesos = {
        geral: peso(pagantes, () => true),
        carne: peso(comemCarne, g => !g.naoComeCarne),
        alcool: peso(bebedores, g => g.tipo !== 2 && !g.naoBebeAlcool)
    };

    const partesDaConta = fator => {
        const valorCarne = somaCarne * fator;
        const valorAlcool = somaAlcool * fator;
        const valorConsumo = somaConsumo * fator;
        const resto = valorTotal * fator - valorCarne - valorAlcool - valorConsumo;
        const carneSoParaQuemCome = valorCarne > 0 && comemCarne > 0 && vegetarianos > 0;
        const alcoolSoParaQuemBebe = valorAlcool > 0 && bebedores > 0 && bebedores < pagantes;
        const base = pagantes > 0 ? resto / pagantes : 0;
        const parteCarne = valorCarne / ((ponderar ? (carneSoParaQuemCome ? pesos.carne : pesos.geral) : (comemCarne || pagantes)) || 1);
        const parteAlcool = valorAlcool / ((ponderar ? (alcoolSoParaQuemBebe ? pesos.alcool : pesos.geral) : (bebedores || pagantes)) || 1);
        const parteConsumo = valorConsumo / (pesos.geral || 1);
        return {
            carneSoParaQuemCome,
            alcoolSoParaQuemBebe,
            valorPara: ({ bebe, come, porcao }) => {
                const carne = come || !carneSoParaQuemCome ? parteCarne : 0;
                const alcool = bebe || !alcoolSoParaQuemBebe ? parteAlcool : 0;
                return ponderar ? base + fatorPorcao({ porcao }) * (carne + alcool + parteConsumo) : base + carne + alcool;
            }
        };
    };

    const fatorSem = absorvida => valorTotal > 0 ? Math.max(0, valorTotal - ajudaTotal - absorvida) / valorTotal : 1;
    const valorDoGrupo = (partes, g) => foraDaDivisao(g, churras)
        ? null
        : partes.valorPara({ bebe: g.tipo !== 2 && !g.naoBebeAlcool, come: !g.naoComeCarne, porcao: g.porcao });

    // O que sobra do crédito "sem troco" além da parte da própria pessoa vira ajuda e abate a parte dos outros (que muda a parte dela: ponto fixo).
    const semTroco = nomeados
        .map(g => ({ g, ...levaDoConvidado(g, chavesDaLista) }))
        .filter(x => x.semTroco > 0);
    const absorvidaCom = partes => semTroco.reduce((soma, x) => {
        const bruto = (valorDoGrupo(partes, x.g) ?? 0) + (x.g.ajuda || 0);
        return soma + Math.max(0, x.semTroco - bruto);
    }, 0);

    let fator = fatorSem(0);
    if (semTroco.length > 0) {
        for (let i = 0; i < 200; i++) {
            const proximo = fatorSem(absorvidaCom(partesDaConta(fator)));
            const convergiu = Math.abs(proximo - fator) < 1e-12;
            fator = proximo;
            if (convergiu) break;
        }
    }
    const partes = partesDaConta(fator);
    const ajudaAbsorvida = absorvidaCom(partes);

    const d = {
        pagantes,
        porcoesAtivas: ponderar,
        bebedores,
        comemCarne,
        vegetarianos,
        valorTotal,
        itensRemovidos,
        valorRemovido: somar(itensRemovidos),
        chavesDaLista,
        fator,
        ajudaTotal,
        ajudaAbsorvida,
        valorMedio: pagantes > 0 ? Math.max(0, valorTotal - ajudaTotal - ajudaAbsorvida) / pagantes : 0,
        criancasFora: churras.cobrarCriancas || manual ? 0 : (c.criancas || 0),
        convidadosNaoPagam: nomeados.filter(g => g.naoPaga).length,
        carneSoParaQuemCome: partes.carneSoParaQuemCome,
        alcoolSoParaQuemBebe: partes.alcoolSoParaQuemBebe,
        valorPara: partes.valorPara
    };

    // Dinheiro que o anfitrião espera receber: o total menos o que os convidados já cobrem com o que levaram.
    const coberto = nomeados.reduce((soma, g) => {
        const { rachar, semTroco: sem } = levaDoConvidado(g, chavesDaLista);
        const bruto = (valorDoGrupo(partes, g) ?? 0) + (g.ajuda || 0);
        return soma + Math.min(rachar + sem, bruto);
    }, 0);
    d.valorACobrar = Math.max(0, valorTotal - ajudaAbsorvida - coberto);
    return d;
}

function perfisDaDivisao(d) {
    const perfis = [];
    (d.alcoolSoParaQuemBebe ? [true, false] : [true]).forEach(bebe => {
        (d.carneSoParaQuemCome ? [true, false] : [true]).forEach(come => {
            const partes = [];
            if (d.alcoolSoParaQuemBebe) partes.push(bebe ? 'bebe' : 'não bebe');
            if (d.carneSoParaQuemCome) partes.push(come ? 'come carne' : 'não come carne');
            const rotulo = partes.length > 0 ? partes.join(' e ') : 'Cada pessoa';
            perfis.push({ bebe, come, rotulo: rotulo.charAt(0).toUpperCase() + rotulo.slice(1), valor: d.valorPara({ bebe, come }) });
        });
    });
    return perfis;
}

// Quanto cada convidado nomeado paga (valor nulo = não entra na conta), conforme as marcas dele.
// "devido" é o que ele ainda entrega em dinheiro: a parte + a ajuda que quis dar - o que levou. Se o que levou passa disso,
// "aReceber" é o troco dos itens rachados e "ajudaDoCredito" o que sobrou dos itens sem troco.
function valorDoConvidado(d, g, churras) {
    const ajuda = g.ajuda || 0;
    const { rachar, semTroco } = levaDoConvidado(g, d.chavesDaLista);
    const credito = rachar + semTroco;

    let valor = null;
    let motivo = '';
    if (g.naoPaga) motivo = g.motivoNaoPaga ? `não paga · ${g.motivoNaoPaga}` : 'não paga';
    else if (pagantesManuais(churras) && !g.pagaManual) motivo = 'não paga';
    else if (ehCriancaFora(g, churras) && !pagantesManuais(churras)) motivo = 'criança · não paga, fora da conta';
    else valor = d.valorPara({ bebe: g.tipo !== 2 && !g.naoBebeAlcool, come: !g.naoComeCarne, porcao: g.porcao });

    const excesso = credito - ((valor ?? 0) + ajuda);
    return {
        valor,
        motivo,
        credito,
        devido: excesso < 0 ? -excesso : 0,
        aReceber: excesso > 0 ? Math.min(rachar, excesso) : 0,
        ajudaDoCredito: excesso > 0 ? excesso - Math.min(rachar, excesso) : 0
    };
}

// O que o convidado já entregou: o valor guardado, ou (marcado antes do valor existir) o que ele devia.
function valorRecebidoDe(g, devido) {
    return g.jaPagou ? (g.valorPago ?? devido) : 0;
}
