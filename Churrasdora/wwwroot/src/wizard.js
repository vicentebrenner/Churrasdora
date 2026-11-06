// Regras do wizard do Novo Churrasco: puras (sem DOM), testadas em tests/wizard.test.js. Carrega antes de app.js.

const PASSOS_DO_WIZARD = [
    { numero: 1, rotulo: 'Início', titulo: 'Como quer começar?', icone: 'menu_book' },
    { numero: 2, rotulo: 'Evento', titulo: 'Sobre o evento', icone: 'event' },
    { numero: 3, rotulo: 'Convidados', titulo: 'Quem vai?', icone: 'group' },
    { numero: 4, rotulo: 'Carnes', titulo: 'Carnes', icone: 'kebab_dining' },
    { numero: 5, rotulo: 'Extras', titulo: 'Acompanhamentos, bebidas e extras', icone: 'local_bar' },
    { numero: 6, rotulo: 'Resumo', titulo: 'Confira antes de calcular', icone: 'fact_check' }
];

const LIMITE_CONVIDADOS_WIZARD = 1000;

const ROTULOS_GRUPOS_WIZARD = {
    bovino: 'Bovinos', suino: 'Suínos', frango: 'Frango', cordeiro: 'Cordeiro',
    petisco: 'Petiscos', molho: 'Molhos', tempero: 'Temperos', bebida: 'Bebidas', outros: 'Extras', generico: 'Outros produtos'
};
const GRUPOS_DE_CARNE_WIZARD = ['bovino', 'suino', 'frango', 'cordeiro'];
const GRUPOS_EXTRAS_WIZARD = ['petisco', 'molho', 'tempero', 'bebida', 'outros', 'generico'];

function inteiroSeguroWizard(valor) {
    const n = Math.floor(Number(valor));
    return Number.isFinite(n) && n > 0 ? n : 0;
}

// primeiro: 1 no fluxo novo; 2 ao editar ou sem conta (o passo "Início" não existe e a contagem começa no Evento).
function textoDoPasso(numero, primeiro = 1, editando = false) {
    const passo = PASSOS_DO_WIZARD.find(p => p.numero === numero);
    const total = PASSOS_DO_WIZARD.length - primeiro + 1;
    return `${editando ? 'Editando · ' : ''}Passo ${numero - primeiro + 1} de ${total} · ${passo.rotulo}`;
}

function totaisDoWizard(dados) {
    return { homens: inteiroSeguroWizard(dados.homens), mulheres: inteiroSeguroWizard(dados.mulheres), criancas: inteiroSeguroWizard(dados.criancas) };
}

function marcadosNoGrupo(valor, tamanhoDoGrupo) {
    return Math.min(inteiroSeguroWizard(valor), tamanhoDoGrupo);
}

// Devolve os problemas do passo ({ chave, mensagem }); vazio quando pode avançar.
function validarPasso(numero, dados) {
    const erros = [];
    if (numero === 2 && !String(dados.nome || '').trim()) {
        erros.push({ chave: 'nome', mensagem: 'Faltou o nome do churrasco.' });
    }
    if (numero === 3) {
        const { homens, mulheres, criancas } = totaisDoWizard(dados);
        const total = homens + mulheres + criancas;
        if (total === 0) {
            erros.push({ chave: 'convidados', mensagem: 'Faltou informar os convidados. Coloque pelo menos 1 pessoa.' });
        } else if (total > LIMITE_CONVIDADOS_WIZARD) {
            erros.push({ chave: 'convidados', mensagem: 'O máximo é 1.000 convidados.' });
        } else {
            const bebe = dados.naoBebe || {};
            const carne = dados.semCarne || {};
            if (bebe.sim && homens + mulheres > 0 && marcadosNoGrupo(bebe.homens, homens) + marcadosNoGrupo(bebe.mulheres, mulheres) === 0) {
                erros.push({ chave: 'alcool', mensagem: 'Faltou dizer quantos não bebem. Mexa no controle ou escolha "Não".' });
            }
            if (carne.sim && marcadosNoGrupo(carne.homens, homens) + marcadosNoGrupo(carne.mulheres, mulheres) + marcadosNoGrupo(carne.criancas, criancas) === 0) {
                erros.push({ chave: 'carne', mensagem: 'Faltou dizer quantos não comem carne. Mexa no controle ou escolha "Não".' });
            }
        }
    }
    return erros;
}

// O que vai para o servidor: "Não" zera, e nenhum número passa do tamanho do grupo.
function restricoesNormalizadas(dados) {
    const { homens, mulheres, criancas } = totaisDoWizard(dados);
    const bebe = dados.naoBebe || {};
    const carne = dados.semCarne || {};
    const se = (sim, valor, grupo) => sim ? marcadosNoGrupo(valor, grupo) : 0;
    return {
        naoBebemHomens: se(bebe.sim, bebe.homens, homens),
        naoBebemMulheres: se(bebe.sim, bebe.mulheres, mulheres),
        naoComemCarneHomens: se(carne.sim, carne.homens, homens),
        naoComemCarneMulheres: se(carne.sim, carne.mulheres, mulheres),
        naoComemCarneCriancas: se(carne.sim, carne.criancas, criancas)
    };
}

// Estado dos controles ao abrir um churrasco salvo para editar.
function restricoesIniciais(convidados) {
    const { homens, mulheres, criancas } = totaisDoWizard(convidados);
    const bebeHomens = marcadosNoGrupo(convidados.naoBebemHomens, homens);
    const bebeMulheres = marcadosNoGrupo(convidados.naoBebemMulheres, mulheres);
    const carneHomens = marcadosNoGrupo(convidados.naoComemCarneHomens, homens);
    const carneMulheres = marcadosNoGrupo(convidados.naoComemCarneMulheres, mulheres);
    const carneCriancas = marcadosNoGrupo(convidados.naoComemCarneCriancas, criancas);
    return {
        naoBebe: { sim: bebeHomens + bebeMulheres > 0, homens: bebeHomens, mulheres: bebeMulheres },
        semCarne: { sim: carneHomens + carneMulheres + carneCriancas > 0, homens: carneHomens, mulheres: carneMulheres, criancas: carneCriancas }
    };
}

// Texto no lugar dos controles quando a pessoa escolhe "Sim" e ainda não há de quem perguntar.
function dicaDaRestricao(prefixo, quantidades) {
    const { homens, mulheres, criancas } = totaisDoWizard(quantidades);
    if (prefixo === 'alcool') {
        if (homens + mulheres > 0) return '';
        return criancas > 0 ? 'Só tem crianças, e elas não bebem álcool.' : 'Informe os convidados acima para escolher quantos não bebem.';
    }
    return homens + mulheres + criancas > 0 ? '' : 'Informe os convidados acima para escolher quantos não comem carne.';
}

const CAMPOS_DE_CARNE_DO_COMBO = ['cortesBovinos', 'cortesSuinos', 'cortesFrango', 'cortesCordeiro'];
const CAMPOS_DE_EXTRA_DO_COMBO = ['petiscos', 'molhos', 'temperos', 'itensExtras', 'produtosGenericos'];

// Ícone do cartão do combo no passo 1: o do app pelo que tem dentro; o pessoal é estrela (favorito) ou marcador.
function iconeDoCombo(combo, pessoal) {
    if (pessoal) return combo.favorito ? 'star' : 'bookmark';
    const tem = campos => campos.some(campo => (combo[campo] || []).length > 0);
    const carnes = tem(CAMPOS_DE_CARNE_DO_COMBO);
    const extras = tem(CAMPOS_DE_EXTRA_DO_COMBO);
    const bebidas = tem(['bebidas']);
    if (!carnes) return bebidas ? 'local_bar' : 'restaurant';
    if (bebidas) return extras ? 'outdoor_grill' : 'sports_bar';
    return extras ? 'restaurant' : 'kebab_dining';
}

function textoValorRestricao(valor, total) {
    return `${valor} de ${total}`;
}

function valorDoControleRestrito(escolhido, total) {
    const limite = Math.max(0, Number(total) || 0);
    return Math.min(Math.max(0, Number(escolhido) || 0), limite);
}

function lerOrcamentoPorPessoa(texto) {
    const valor = String(texto ?? '').trim();
    if (!valor) return null;
    if (!/^\d+(?:[.,]\d{1,2})?$/.test(valor)) return NaN;
    const numero = Number(valor.replace(',', '.'));
    return Number.isFinite(numero) ? numero : NaN;
}

function reaisDoCardapio(valor) {
    return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function apresentacaoDoCardapio(opcao, orcamento) {
    const disponivel = opcao.total != null && opcao.porPessoa != null && !(opcao.semPreco || []).length;
    return {
        total: disponivel ? reaisDoCardapio(opcao.total) : 'Preço indisponível',
        porPessoa: disponivel ? `${reaisDoCardapio(opcao.porPessoa)} por pessoa` : '',
        selo: !disponivel || opcao.cabeNoOrcamento == null ? '' : opcao.cabeNoOrcamento
            ? 'Cabe no orçamento' : `Passa de ${reaisDoCardapio(orcamento)} por pessoa`,
        aviso: (opcao.semPreco || []).length ? `Sem preço de referência para: ${opcao.semPreco.join(', ')}.` : ''
    };
}

// Orçamento por pessoa: a bolinha parte de "sem valor" (0), vai a R$ 10, de 5 em 5 até 50, de 10 em 10 até 200 e fecha em 250.
function passosDoOrcamento() {
    const passos = [0];
    for (let valor = 10; valor <= 50; valor += 5) passos.push(valor);
    for (let valor = 60; valor <= 200; valor += 10) passos.push(valor);
    passos.push(250);
    return passos;
}

// Cardápios devolvidos pelo servidor, só os com preço, do mais barato ao mais caro e sem repetir preço.
function escadaDoOrcamento(opcoes) {
    const validas = (opcoes || []).filter(o => o && o.total != null && o.porPessoa != null && !(o.semPreco || []).length)
        .sort((a, b) => a.porPessoa - b.porPessoa);
    return validas.filter((o, i) => i === 0 || o.porPessoa - validas[i - 1].porPessoa > 0.005);
}

const ORCAMENTO_SEM_ECONOMICO = 120;

// Escolhe, na escada, os cardápios que fazem sentido para o orçamento: Econômico (perto ou abaixo), Tradicional (uns 40% acima)
// e Caprichado (perto do dobro; a proporção cai nos orçamentos altos). Orçamento alto não mostra Econômico; orçamento
// acima do cardápio mais completo mostra só ele; opções absurdas para o valor (mais de 2,3 ou 2,6 vezes) somem.
function opcoesDoOrcamento(escada, orcamento) {
    if (!(orcamento > 0) || !escada || !escada.length) return [];
    const maisPerto = (lista, alvo) => lista.reduce((melhor, c) =>
        melhor === null || Math.abs(c.porPessoa - alvo) < Math.abs(melhor.porPessoa - alvo) - 1e-9 ? c : melhor, null);
    const ultimo = escada[escada.length - 1];
    let base = escada[0];
    for (const cardapio of escada) if (cardapio.porPessoa <= orcamento * 1.05) base = cardapio;
    const opcoes = [];
    if (orcamento < ORCAMENTO_SEM_ECONOMICO) {
        opcoes.push({ papel: 'Econômico', cardapio: base });
        const medios = escada.filter(c => c.porPessoa > base.porPessoa && c.porPessoa <= orcamento * 2.3);
        const tradicional = medios.length ? maisPerto(medios, orcamento * 1.4) : null;
        if (tradicional) {
            opcoes.push({ papel: 'Tradicional', cardapio: tradicional });
            const fator = Math.max(1.5, 1.95 - orcamento / 300);
            const altos = escada.filter(c => c.porPessoa > tradicional.porPessoa && c.porPessoa <= orcamento * 2.6);
            const caprichado = altos.length ? maisPerto(altos, orcamento * fator) : null;
            if (caprichado) opcoes.push({ papel: 'Caprichado', cardapio: caprichado });
        }
    } else if (base === ultimo) {
        opcoes.push({ papel: 'Caprichado', cardapio: base });
    } else {
        opcoes.push({ papel: 'Tradicional', cardapio: base });
        opcoes.push({ papel: 'Caprichado', cardapio: maisPerto(escada.filter(c => c.porPessoa > base.porPessoa), orcamento * 1.5) });
    }
    const recomendada = maisPerto(opcoes.map(o => ({ porPessoa: o.cardapio.porPessoa, o })), orcamento).o;
    return opcoes.map(o => ({ ...o, diferenca: Math.round((o.cardapio.porPessoa - orcamento) * 100) / 100, recomendada: o === recomendada }));
}

function textoRecomendacaoOrcamento(escada, orcamento, opcao) {
    const diferenca = opcao.diferenca;
    const quanto = Math.abs(diferenca) < 0.005 ? 'no valor que você quer gastar'
        : `${reaisDoCardapio(Math.abs(diferenca))} ${diferenca > 0 ? 'mais caro' : 'mais barato'} do que você quer gastar`;
    let extra = '';
    if (opcao.cardapio === escada[escada.length - 1] && diferenca < 0 && orcamento > opcao.cardapio.porPessoa * 1.3) extra = ' Esse é o nosso cardápio mais completo.';
    else if (opcao.cardapio === escada[0] && diferenca > 0 && orcamento < opcao.cardapio.porPessoa * 0.8) extra = ' É o mais barato que temos.';
    return `Nossa recomendação para R$ ${orcamento}: ${opcao.papel}, ${quanto}.${extra}`;
}

function listaEmTexto(itens) {
    if (itens.length <= 1) return itens.join('');
    return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`;
}

function dataDoWizardEmTexto(dataIso) {
    const partes = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataIso || '');
    if (!partes) return null;
    const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
    const data = new Date(Date.UTC(ano, mes - 1, dia));
    const existe = data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
    return existe ? `${partes[3]}/${partes[2]}/${partes[1]}` : null;
}

// Qual passo mostrar ao voltar a uma entrada do histórico do navegador: só vale o passo guardado se o formulário não foi reiniciado depois.
function passoParaEntrada(estado, geracaoAtual, primeiro) {
    if (!estado || typeof estado.passo !== 'number') return null;
    if (estado.geracao !== geracaoAtual) return primeiro;
    return Math.min(PASSOS_DO_WIZARD.length, Math.max(primeiro, estado.passo));
}

function pessoasEmTexto(quantidades) {
    const [homens, mulheres, criancas] = quantidades;
    return listaEmTexto([
        homens > 0 && `${homens} ${homens === 1 ? 'homem' : 'homens'}`,
        mulheres > 0 && `${mulheres} ${mulheres === 1 ? 'mulher' : 'mulheres'}`,
        criancas > 0 && `${criancas} ${criancas === 1 ? 'criança' : 'crianças'}`
    ].filter(Boolean));
}

function linhasDosGrupos(grupos, chaves) {
    return chaves.filter(chave => (grupos[chave] || []).length > 0).map(chave => ({ rotulo: ROTULOS_GRUPOS_WIZARD[chave], valor: listaEmTexto(grupos[chave]) }));
}

function restricaoEmTexto(quantidades) {
    const total = quantidades.reduce((soma, n) => soma + n, 0);
    return total > 0 ? `${total} (${pessoasEmTexto(quantidades)})` : 'Ninguém';
}

// Texto do passo 6, no estilo de uma nota: blocos de linhas rótulo e valor; "passo" é onde cada bloco se edita.
function resumoDoWizard(dados) {
    const { homens, mulheres, criancas } = totaisDoWizard(dados);
    const total = homens + mulheres + criancas;
    const r = dados.restricoes;
    const grupos = dados.grupos;

    const dia = dataDoWizardEmTexto(dados.data) || 'Data a definir';
    const evento = [
        { rotulo: 'Nome', valor: String(dados.nome || '').trim() },
        { rotulo: 'Quando', valor: dados.horario ? `${dia} às ${dados.horario}` : dia },
        { rotulo: 'Duração', valor: dados.duracao },
        { rotulo: 'Local', valor: String(dados.local || '').trim() || 'não informado' },
        { rotulo: 'Mapa', valor: dados.temPonto ? 'Ponto marcado' : 'Sem ponto' }
    ];
    if (dados.comboNome) evento.push({ rotulo: 'Cardápio base', valor: dados.comboNome });

    const convidados = [
        { rotulo: 'Pessoas', valor: total > 0 ? `${total} (${pessoasEmTexto([homens, mulheres, criancas])})` : 'Nenhuma' },
        { rotulo: 'Não bebem álcool', valor: restricaoEmTexto([r.naoBebemHomens, r.naoBebemMulheres, 0]) },
        { rotulo: 'Não comem carne', valor: restricaoEmTexto([r.naoComemCarneHomens, r.naoComemCarneMulheres, r.naoComemCarneCriancas]) }
    ];

    const carnes = linhasDosGrupos(grupos, GRUPOS_DE_CARNE_WIZARD);
    const itensExtras = linhasDosGrupos(grupos, GRUPOS_EXTRAS_WIZARD);
    const margem = Number(dados.margem) > 0 ? `${Number(dados.margem)}%` : 'Nenhuma';
    const extras = [
        ...(itensExtras.length ? itensExtras : [{ rotulo: 'Itens', valor: 'Nenhum escolhido' }]),
        { rotulo: 'Carvão', valor: dados.carvao ? 'Sim' : 'Não' },
        { rotulo: 'Margem de sobra', valor: margem }
    ];

    return {
        semItens: carnes.length === 0 && itensExtras.length === 0,
        blocos: [
            { passo: 2, titulo: 'Evento', linhas: evento },
            { passo: 3, titulo: 'Convidados', linhas: convidados },
            { passo: 4, titulo: 'Carnes', linhas: carnes.length ? carnes : [{ rotulo: 'Carnes', valor: 'Nenhuma escolhida' }] },
            { passo: 5, titulo: 'Extras', linhas: extras }
        ]
    };
}
