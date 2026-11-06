// Testes das regras puras do wizard do Novo Churrasco (wwwroot/src/wizard.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'wizard.js'), 'utf8'), contexto);
const { PASSOS_DO_WIZARD, textoDoPasso, validarPasso, restricoesNormalizadas, restricoesIniciais, textoValorRestricao, valorDoControleRestrito, listaEmTexto, resumoDoWizard, dicaDaRestricao, iconeDoCombo, passoParaEntrada } =
    vm.runInContext('({ PASSOS_DO_WIZARD, textoDoPasso, validarPasso, restricoesNormalizadas, restricoesIniciais, textoValorRestricao, valorDoControleRestrito, listaEmTexto, resumoDoWizard, dicaDaRestricao, iconeDoCombo, passoParaEntrada })', contexto);

const puro = x => JSON.parse(JSON.stringify(x));
const NINGUEM = { sim: false, homens: 0, mulheres: 0 };
const NINGUEM_CARNE = { sim: false, homens: 0, mulheres: 0, criancas: 0 };
const dados = extra => ({
    nome: 'Churrasco do Zé', homens: 4, mulheres: 4, criancas: 2,
    naoBebe: NINGUEM, semCarne: NINGUEM_CARNE, ...extra
});
const chaves = (n, d) => puro(validarPasso(n, d)).map(e => e.chave);

test('são 6 passos, na ordem combinada', () => {
    assert.deepEqual(puro(PASSOS_DO_WIZARD).map(p => p.numero), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(puro(PASSOS_DO_WIZARD).map(p => p.rotulo), ['Início', 'Evento', 'Convidados', 'Carnes', 'Extras', 'Resumo']);
});

test('cada passo tem o ícone da faixa de etapas', () => {
    assert.deepEqual(puro(PASSOS_DO_WIZARD).map(p => p.icone), ['menu_book', 'event', 'group', 'kebab_dining', 'local_bar', 'fact_check']);
});

test('texto do passo: posição, total e nome', () => {
    assert.equal(textoDoPasso(1), 'Passo 1 de 6 · Início');
    assert.equal(textoDoPasso(3), 'Passo 3 de 6 · Convidados');
    assert.equal(textoDoPasso(6), 'Passo 6 de 6 · Resumo');
});

test('texto do passo ao editar: o passo 1 não existe, então a contagem começa no 2', () => {
    assert.equal(textoDoPasso(2, 2), 'Passo 1 de 5 · Evento');
    assert.equal(textoDoPasso(6, 2), 'Passo 5 de 5 · Resumo');
});

test('texto do passo ao editar: começa com "Editando"', () => {
    assert.equal(textoDoPasso(2, 2, true), 'Editando · Passo 1 de 5 · Evento');
    assert.equal(textoDoPasso(6, 2, true), 'Editando · Passo 5 de 5 · Resumo');
});

test('passo 2: sem nome dá o erro "Faltou o nome", só espaços também', () => {
    const erros = puro(validarPasso(2, dados({ nome: '' })));
    assert.deepEqual(erros, [{ chave: 'nome', mensagem: 'Faltou o nome do churrasco.' }]);
    assert.deepEqual(chaves(2, dados({ nome: '   ' })), ['nome']);
    assert.deepEqual(chaves(2, dados({ nome: undefined })), ['nome']);
});

test('passo 2: com nome não tem erro', () => {
    assert.deepEqual(chaves(2, dados()), []);
});

test('passo 3: zero convidados dá erro; nenhum campo vira zero', () => {
    const erros = puro(validarPasso(3, dados({ homens: 0, mulheres: 0, criancas: 0 })));
    assert.deepEqual(erros, [{ chave: 'convidados', mensagem: 'Faltou informar os convidados. Coloque pelo menos 1 pessoa.' }]);
    assert.deepEqual(chaves(3, dados({ homens: NaN, mulheres: undefined, criancas: '' })), ['convidados']);
});

test('passo 3: mais de 1.000 convidados dá erro', () => {
    const erros = puro(validarPasso(3, dados({ homens: 600, mulheres: 400, criancas: 1 })));
    assert.deepEqual(erros, [{ chave: 'convidados', mensagem: 'O máximo é 1.000 convidados.' }]);
    assert.deepEqual(chaves(3, dados({ homens: 600, mulheres: 400, criancas: 0 })), []);
});

test('passo 3: só crianças é válido (a pergunta do álcool não se aplica)', () => {
    assert.deepEqual(chaves(3, dados({ homens: 0, mulheres: 0, criancas: 3, naoBebe: { sim: true, homens: 0, mulheres: 0 } })), []);
});

test('passo 3: "Sim" para álcool sem dizer quantos dá erro', () => {
    const erros = puro(validarPasso(3, dados({ naoBebe: { sim: true, homens: 0, mulheres: 0 } })));
    assert.deepEqual(erros, [{ chave: 'alcool', mensagem: 'Faltou dizer quantos não bebem. Mexa no controle ou escolha "Não".' }]);
});

test('passo 3: "Sim" para álcool com pelo menos um adulto marcado não dá erro', () => {
    assert.deepEqual(chaves(3, dados({ naoBebe: { sim: true, homens: 0, mulheres: 1 } })), []);
});

test('passo 3: marca de álcool num grupo que depois foi zerado não conta', () => {
    assert.deepEqual(chaves(3, dados({ homens: 0, mulheres: 2, naoBebe: { sim: true, homens: 3, mulheres: 0 } })), ['alcool']);
});

test('passo 3: "Sim" para carne sem dizer quantos dá erro', () => {
    const erros = puro(validarPasso(3, dados({ semCarne: { sim: true, homens: 0, mulheres: 0, criancas: 0 } })));
    assert.deepEqual(erros, [{ chave: 'carne', mensagem: 'Faltou dizer quantos não comem carne. Mexa no controle ou escolha "Não".' }]);
});

test('passo 3: "Sim" para carne contando só crianças vale', () => {
    assert.deepEqual(chaves(3, dados({ semCarne: { sim: true, homens: 0, mulheres: 0, criancas: 1 } })), []);
});

test('passo 3: os dois erros de restrição aparecem juntos, na ordem álcool e carne', () => {
    assert.deepEqual(chaves(3, dados({ naoBebe: { sim: true, homens: 0, mulheres: 0 }, semCarne: { sim: true, homens: 0, mulheres: 0, criancas: 0 } })), ['alcool', 'carne']);
});

test('passos de itens (1, 4, 5, 6) não têm campo obrigatório', () => {
    [1, 4, 5].forEach(n => assert.deepEqual(chaves(n, dados({ nome: '', homens: 0, mulheres: 0, criancas: 0 })), []));
});

test('restrições normalizadas: "Não" zera tudo mesmo com números sobrando nos controles', () => {
    const r = puro(restricoesNormalizadas(dados({ naoBebe: { sim: false, homens: 2, mulheres: 1 }, semCarne: { sim: false, homens: 1, mulheres: 1, criancas: 1 } })));
    assert.deepEqual(r, { naoBebemHomens: 0, naoBebemMulheres: 0, naoComemCarneHomens: 0, naoComemCarneMulheres: 0, naoComemCarneCriancas: 0 });
});

test('restrições normalizadas: "Sim" mantém os números e limita ao tamanho do grupo', () => {
    const r = puro(restricoesNormalizadas(dados({ homens: 3, mulheres: 2, criancas: 1, naoBebe: { sim: true, homens: 2, mulheres: 5 }, semCarne: { sim: true, homens: 9, mulheres: 1, criancas: 1 } })));
    assert.deepEqual(r, { naoBebemHomens: 2, naoBebemMulheres: 2, naoComemCarneHomens: 3, naoComemCarneMulheres: 1, naoComemCarneCriancas: 1 });
});

test('restrições normalizadas: valores negativos, quebrados ou inválidos viram inteiros seguros', () => {
    const r = puro(restricoesNormalizadas(dados({ naoBebe: { sim: true, homens: -3, mulheres: 1.9 }, semCarne: { sim: true, homens: 'x', mulheres: undefined, criancas: 1.2 } })));
    assert.deepEqual(r, { naoBebemHomens: 0, naoBebemMulheres: 1, naoComemCarneHomens: 0, naoComemCarneMulheres: 0, naoComemCarneCriancas: 1 });
});

test('restrições iniciais ao editar: "Sim" só quando existe alguém, e nunca acima do grupo', () => {
    const r = puro(restricoesIniciais({ homens: 4, mulheres: 4, criancas: 2, naoBebemHomens: 1, naoBebemMulheres: 0, naoComemCarneHomens: 0, naoComemCarneMulheres: 0, naoComemCarneCriancas: 0 }));
    assert.deepEqual(r, { naoBebe: { sim: true, homens: 1, mulheres: 0 }, semCarne: { sim: false, homens: 0, mulheres: 0, criancas: 0 } });
    const limitado = puro(restricoesIniciais({ homens: 1, mulheres: 0, criancas: 0, naoBebemHomens: 5, naoComemCarneHomens: 7 }));
    assert.deepEqual(limitado.naoBebe, { sim: true, homens: 1, mulheres: 0 });
    assert.deepEqual(limitado.semCarne, { sim: true, homens: 1, mulheres: 0, criancas: 0 });
});

test('restrições iniciais: churrasco sem esses campos começa em "Não"', () => {
    const r = puro(restricoesIniciais({ homens: 2, mulheres: 2, criancas: 0 }));
    assert.deepEqual(r, { naoBebe: NINGUEM, semCarne: NINGUEM_CARNE });
});

test('valor do controle: "2 de 4"', () => {
    assert.equal(textoValorRestricao(2, 4), '2 de 4');
    assert.equal(textoValorRestricao(0, 1), '0 de 1');
});

test('lista em texto: uma, duas e várias', () => {
    assert.equal(listaEmTexto(['Picanha']), 'Picanha');
    assert.equal(listaEmTexto(['Picanha', 'Costela']), 'Picanha e Costela');
    assert.equal(listaEmTexto(['Picanha', 'Costela', 'Maminha']), 'Picanha, Costela e Maminha');
    assert.equal(listaEmTexto([]), '');
});

const grupos = extra => ({ bovino: [], suino: [], frango: [], cordeiro: [], petisco: [], molho: [], tempero: [], bebida: [], outros: [], generico: [], ...extra });
const resumo = extra => puro(resumoDoWizard({
    comboNome: null, nome: 'Churrasco do Zé', data: '2026-12-25', horario: '14:00', duracao: '4 horas', local: 'Casa da Ana',
    homens: 4, mulheres: 4, criancas: 2,
    restricoes: { naoBebemHomens: 0, naoBebemMulheres: 0, naoComemCarneHomens: 0, naoComemCarneMulheres: 0, naoComemCarneCriancas: 0 },
    carvao: true, margem: 0, temPonto: false, grupos: grupos(), ...extra
}));
const bloco = (r, passo) => r.blocos.find(b => b.passo === passo);

test('resumo: 4 blocos, cada um ligado ao passo onde se edita', () => {
    assert.deepEqual(resumo().blocos.map(b => b.passo), [2, 3, 4, 5]);
});

const pares = b => b.linhas.map(l => [l.rotulo, l.valor]);

test('resumo do evento: nome, quando, duração e local', () => {
    assert.deepEqual(pares(bloco(resumo(), 2)), [['Nome', 'Churrasco do Zé'], ['Quando', '25/12/2026 às 14:00'], ['Duração', '4 horas'], ['Local', 'Casa da Ana'], ['Mapa', 'Sem ponto']]);
    assert.equal(bloco(resumo(), 2).titulo, 'Evento');
});

test('resumo do evento: sem data, sem hora e sem local', () => {
    assert.deepEqual(pares(bloco(resumo({ data: '', horario: '', local: '' }), 2)), [['Nome', 'Churrasco do Zé'], ['Quando', 'Data a definir'], ['Duração', '4 horas'], ['Local', 'não informado'], ['Mapa', 'Sem ponto']]);
});

test('resumo do evento: data sem hora', () => {
    assert.equal(pares(bloco(resumo({ horario: '' }), 2))[1][1], '25/12/2026');
});

test('resumo do evento: data impossível (mês 13, dia 45, 30 de fevereiro) vira "Data a definir"', () => {
    ['2026-13-45', '2026-00-10', '2026-02-30', '2026-04-31'].forEach(data => {
        assert.equal(pares(bloco(resumo({ data, horario: '' }), 2))[1][1], 'Data a definir', data);
    });
    assert.equal(pares(bloco(resumo({ data: '2028-02-29', horario: '' }), 2))[1][1], '29/02/2028');
});

test('resumo do evento: data fora do formato vira "Data a definir"', () => {
    assert.equal(pares(bloco(resumo({ data: 'amanhã', horario: '' }), 2))[1][1], 'Data a definir');
});

test('resumo do evento: com ponto marcado no mapa a linha Mapa avisa', () => {
    assert.deepEqual(pares(bloco(resumo({ temPonto: true }), 2))[4], ['Mapa', 'Ponto marcado']);
});

test('resumo do evento: o nome do cardápio base aparece no fim quando existe', () => {
    const linhas = pares(bloco(resumo({ comboNome: 'Churrasco clássico' }), 2));
    assert.deepEqual(linhas[linhas.length - 1], ['Cardápio base', 'Churrasco clássico']);
});

test('resumo dos convidados: total e grupos, sem restrições', () => {
    assert.deepEqual(pares(bloco(resumo(), 3)), [['Pessoas', '10 (4 homens, 4 mulheres e 2 crianças)'], ['Não bebem álcool', 'Ninguém'], ['Não comem carne', 'Ninguém']]);
});

test('resumo dos convidados: singular e grupos vazios são omitidos', () => {
    assert.deepEqual(pares(bloco(resumo({ homens: 1, mulheres: 0, criancas: 0 }), 3))[0], ['Pessoas', '1 (1 homem)']);
    assert.deepEqual(pares(bloco(resumo({ homens: 0, mulheres: 1, criancas: 1 }), 3))[0], ['Pessoas', '2 (1 mulher e 1 criança)']);
});

test('resumo dos convidados: quem não bebe e quem não come carne, com o total e por grupo', () => {
    const b = bloco(resumo({ restricoes: { naoBebemHomens: 1, naoBebemMulheres: 2, naoComemCarneHomens: 0, naoComemCarneMulheres: 1, naoComemCarneCriancas: 2 } }), 3);
    assert.deepEqual(pares(b).slice(1), [['Não bebem álcool', '3 (1 homem e 2 mulheres)'], ['Não comem carne', '3 (1 mulher e 2 crianças)']]);
});

test('resumo das carnes: uma linha por grupo com itens', () => {
    const b = bloco(resumo({ grupos: grupos({ bovino: ['Picanha', 'Costela'], frango: ['Coxa'] }) }), 4);
    assert.deepEqual(pares(b), [['Bovinos', 'Picanha e Costela'], ['Frango', 'Coxa']]);
    assert.equal(b.titulo, 'Carnes');
});

test('resumo das carnes: sem carne escolhida', () => {
    assert.deepEqual(pares(bloco(resumo({ carvao: false }), 4)), [['Carnes', 'Nenhuma escolhida']]);
});

test('resumo dos extras: grupos com itens, carvão e margem de sobra', () => {
    const b = bloco(resumo({ margem: 10, grupos: grupos({ petisco: ['Pão de alho'], bebida: ['Cerveja', 'Refrigerante'], generico: ['Guardanapo'] }) }), 5);
    assert.deepEqual(pares(b), [['Petiscos', 'Pão de alho'], ['Bebidas', 'Cerveja e Refrigerante'], ['Outros produtos', 'Guardanapo'], ['Carvão', 'Sim'], ['Margem de sobra', '10%']]);
    assert.equal(b.titulo, 'Extras');
});

test('resumo dos extras: nada escolhido, com carvão e sem margem', () => {
    assert.deepEqual(pares(bloco(resumo(), 5)), [['Itens', 'Nenhum escolhido'], ['Carvão', 'Sim'], ['Margem de sobra', 'Nenhuma']]);
});

test('resumo dos extras: carvão desmarcado e margem de 5%', () => {
    assert.deepEqual(pares(bloco(resumo({ carvao: false, margem: 5 }), 5)), [['Itens', 'Nenhum escolhido'], ['Carvão', 'Não'], ['Margem de sobra', '5%']]);
});

test('resumo: avisa quando nenhum item foi escolhido em lugar nenhum', () => {
    assert.equal(resumo().semItens, true);
    assert.equal(resumo({ grupos: grupos({ molho: ['Chimichurri'] }) }).semItens, false);
});

test('dica do álcool sem nenhum convidado: pede para informar os convidados', () => {
    assert.equal(dicaDaRestricao('alcool', { homens: 0, mulheres: 0, criancas: 0 }), 'Informe os convidados acima para escolher quantos não bebem.');
});

test('dica do álcool só com crianças: elas já não bebem', () => {
    assert.equal(dicaDaRestricao('alcool', { homens: 0, mulheres: 0, criancas: 3 }), 'Só tem crianças, e elas não bebem álcool.');
});

test('dica do álcool com adultos: nenhuma (os controles aparecem)', () => {
    assert.equal(dicaDaRestricao('alcool', { homens: 2, mulheres: 0, criancas: 0 }), '');
    assert.equal(dicaDaRestricao('alcool', { homens: 0, mulheres: 1, criancas: 4 }), '');
});

test('dica da carne: só quando não há ninguém na lista', () => {
    assert.equal(dicaDaRestricao('carne', { homens: 0, mulheres: 0, criancas: 0 }), 'Informe os convidados acima para escolher quantos não comem carne.');
    assert.equal(dicaDaRestricao('carne', { homens: 0, mulheres: 0, criancas: 1 }), '');
});

test('dica com quantidades inválidas conta como zero', () => {
    assert.equal(dicaDaRestricao('carne', { homens: NaN, mulheres: undefined, criancas: '' }), 'Informe os convidados acima para escolher quantos não comem carne.');
});

const combo = extra => ({ cortesBovinos: [], cortesSuinos: [], cortesFrango: [], cortesCordeiro: [], petiscos: [], molhos: [], temperos: [], bebidas: [], itensExtras: [], produtosGenericos: [], favorito: false, ...extra });

test('ícone do combo do app: só carnes é o espeto', () => {
    assert.equal(iconeDoCombo(combo({ cortesBovinos: [0, 1], cortesFrango: [0] }), false), 'kebab_dining');
});

test('ícone do combo do app: carnes e bebidas é a caneca', () => {
    assert.equal(iconeDoCombo(combo({ cortesBovinos: [0], bebidas: [2] }), false), 'sports_bar');
});

test('ícone do combo do app: carnes e acompanhamentos, sem bebida, é o prato', () => {
    assert.equal(iconeDoCombo(combo({ cortesSuinos: [1], petiscos: [0] }), false), 'restaurant');
    assert.equal(iconeDoCombo(combo({ cortesSuinos: [1], molhos: [0] }), false), 'restaurant');
});

test('ícone do combo do app: carnes, acompanhamentos e bebidas é a grelha', () => {
    assert.equal(iconeDoCombo(combo({ cortesBovinos: [0], petiscos: [0], bebidas: [1] }), false), 'outdoor_grill');
    assert.equal(iconeDoCombo(combo({ cortesCordeiro: [0], temperos: [0], bebidas: [1] }), false), 'outdoor_grill');
});

test('ícone do combo do app: produtos genéricos e itens extras contam como acompanhamento', () => {
    assert.equal(iconeDoCombo(combo({ cortesBovinos: [0], produtosGenericos: ['a'] }), false), 'restaurant');
    assert.equal(iconeDoCombo(combo({ cortesBovinos: [0], itensExtras: [0], bebidas: [0] }), false), 'outdoor_grill');
});

test('ícone do combo do app: sem carne, só bebida é o copo e o resto é o prato', () => {
    assert.equal(iconeDoCombo(combo({ bebidas: [0] }), false), 'local_bar');
    assert.equal(iconeDoCombo(combo({ petiscos: [0] }), false), 'restaurant');
    assert.equal(iconeDoCombo(combo(), false), 'restaurant');
});

test('ícone do combo pessoal: estrela se favorito, marcador se não, seja qual for o conteúdo', () => {
    assert.equal(iconeDoCombo(combo({ cortesBovinos: [0], bebidas: [0], favorito: true }), true), 'star');
    assert.equal(iconeDoCombo(combo({ cortesBovinos: [0], bebidas: [0] }), true), 'bookmark');
});

test('ícone do combo: listas ausentes ou nulas contam como vazias', () => {
    assert.equal(iconeDoCombo({ cortesBovinos: null, bebidas: undefined }, false), 'restaurant');
    assert.equal(iconeDoCombo({ cortesBovinos: [0] }, false), 'kebab_dining');
});

test('passo da entrada do histórico: mesma geração mostra o passo guardado', () => {
    assert.equal(passoParaEntrada({ passo: 4, geracao: 2 }, 2, 1), 4);
});

test('passo da entrada do histórico: formulário reiniciado depois (outra geração) volta ao primeiro passo', () => {
    assert.equal(passoParaEntrada({ passo: 5, geracao: 1 }, 2, 1), 1);
    assert.equal(passoParaEntrada({ passo: 5, geracao: 1 }, 2, 2), 2);
});

test('passo da entrada do histórico: nunca fica abaixo do primeiro nem acima do último', () => {
    assert.equal(passoParaEntrada({ passo: 1, geracao: 3 }, 3, 2), 2);
    assert.equal(passoParaEntrada({ passo: 9, geracao: 3 }, 3, 1), 6);
    assert.equal(passoParaEntrada({ passo: 0, geracao: 3 }, 3, 1), 1);
});

test('passo da entrada do histórico: entrada sem passo ou sem geração não decide nada (nulo) ou volta ao início', () => {
    assert.equal(passoParaEntrada(null, 1, 1), null);
    assert.equal(passoParaEntrada({}, 1, 1), null);
    assert.equal(passoParaEntrada({ passo: 3 }, 1, 1), 1);
    assert.equal(passoParaEntrada({ passo: '3', geracao: 1 }, 1, 1), null);
});

test('validação do passo 3 e restrições aguentam respostas ausentes', () => {
    assert.deepEqual(chaves(3, { nome: 'x', homens: 2, mulheres: 0, criancas: 0 }), []);
    assert.deepEqual(puro(restricoesNormalizadas({ homens: 2, mulheres: 1, criancas: 1 })), { naoBebemHomens: 0, naoBebemMulheres: 0, naoComemCarneHomens: 0, naoComemCarneMulheres: 0, naoComemCarneCriancas: 0 });
});

const { lerOrcamentoPorPessoa, apresentacaoDoCardapio } = vm.runInContext('({ lerOrcamentoPorPessoa, apresentacaoDoCardapio })', contexto);
test('orçamento opcional aceita vírgula e ponto, inclusive zero', () => {
    assert.equal(lerOrcamentoPorPessoa(''), null);
    assert.equal(lerOrcamentoPorPessoa(' 50,25 '), 50.25);
    assert.equal(lerOrcamentoPorPessoa('50.25'), 50.25);
    assert.equal(lerOrcamentoPorPessoa('0'), 0);
    for (const valor of ['-1', 'abc', 'Infinity', '5,000', '1.000,00']) assert.ok(Number.isNaN(lerOrcamentoPorPessoa(valor)));
});
test('opções apresentam reais e selo conforme o orçamento', () => {
    const opcao = { total: 500, porPessoa: 50, cabeNoOrcamento: true, semPreco: [] };
    assert.equal(apresentacaoDoCardapio(opcao, 50).selo, 'Cabe no orçamento');
    const acima = apresentacaoDoCardapio({ ...opcao, cabeNoOrcamento: false }, 40);
    assert.match(acima.selo.replace(/\s/g, ' '), /^Passa de R\$ 40,00 por pessoa$/);
    assert.match(acima.total.replace(/\s/g, ' '), /^R\$ 500,00$/);
    assert.equal(apresentacaoDoCardapio({ ...opcao, cabeNoOrcamento: null }, null).selo, '');
});
test('referência ausente esconde totais parciais e selo, com aviso dos itens', () => {
    const texto = apresentacaoDoCardapio({ total: 10, porPessoa: 1, cabeNoOrcamento: true, semPreco: ['Picanha', 'Farofa'] }, 50);
    assert.equal(texto.total, 'Preço indisponível');
    assert.equal(texto.porPessoa, '');
    assert.equal(texto.selo, '');
    assert.equal(texto.aviso, 'Sem preço de referência para: Picanha, Farofa.');
    assert.equal(apresentacaoDoCardapio({ total: null, porPessoa: null, semPreco: [] }, 50).selo, '');
    assert.equal(apresentacaoDoCardapio({ total: 10, porPessoa: 1, semPreco: [] }, null).aviso, '');
});

function ambienteOrcamento() {
    const fonte = fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'wizard-form.js'), 'utf8');
    const elementos = new Map();
    const chamadas = [];
    const obter = id => {
        if (!elementos.has(id)) {
            const valor = id === 'orcamento-slider' ? '9' : '0';
            elementos.set(id, { value: valor, checked: true, textContent: '', innerHTML: '', className: '', hidden: false, disabled: false,
                replaceChildren() { this.innerHTML = ''; }, focus() {}, setAttribute() {},
                get lastChild() { return this._ultimo || (this._ultimo = { textContent: '' }); } });
        }
        return elementos.get(id);
    };
    const c = vm.createContext({
        modoVisitante: false, currentToken: 'fictício', churrascoEditandoId: null, API_URL: '/api', TypeError, setTimeout, clearTimeout,
        porIdDoWizard: obter, lerDadosDoWizard: () => dados(), duracaoDoSlider: () => 4, restricoesNormalizadas, chamadas,
        passosDoOrcamento, escadaDoOrcamento, opcoesDoOrcamento, textoRecomendacaoOrcamento, reaisDoCardapio: contexto.reaisDoCardapio, escapeHtml: x => String(x),
        fetch: async (url, requisicao) => { chamadas.push({ url, requisicao }); return { ok: true, status: 200, json: async () => ({ opcoes: [] }) }; },
        logout() { c.currentToken = null; }
    });
    vm.runInContext("let opcoesOrcamento=[]; let assinaturaOrcamento=''; let versaoOrcamento=0; let cardapioPendente=null; let orcamentoMarcado=null; let orcamentoUsado=null; let carregandoOrcamento=false; let erroOrcamento=''; let timerOrcamento=null;", c);
    for (const nome of ['corpoOrcamento', 'orcamentoDoControle', 'recomendadaDoOrcamento', 'marcarRecomendadaDoOrcamento', 'pintarOrcamento', 'pintarResumoOrcamento', 'aoMoverOrcamento', 'invalidarOpcoesOrcamento', 'carregarEscadaOrcamento']) {
        const inicio = fonte.search(new RegExp(`(?:async )?function ${nome}\\(`));
        vm.runInContext(fonte.slice(inicio, fonte.indexOf('\n}', inicio) + 2), c);
    }
    return { c, obter, chamadas };
}
test('orçamento não envia chamada autenticada no visitante nem durante edição', async () => {
    const { c, chamadas } = ambienteOrcamento();
    c.modoVisitante = true;
    await c.carregarEscadaOrcamento();
    c.modoVisitante = false; c.churrascoEditandoId = 'existente';
    await c.carregarEscadaOrcamento();
    assert.equal(chamadas.length, 0);
});
test('orçamento apresenta mensagem 429 do servidor e deixa tentar de novo', async () => {
    const { c, obter } = ambienteOrcamento();
    c.fetch = async () => ({ ok: false, status: 429, json: async () => ({ mensagem: 'Muitas solicitações. Tente novamente em instantes.' }) });
    await c.carregarEscadaOrcamento();
    assert.equal(obter('orcamento-recomendacao').lastChild.textContent, 'Muitas solicitações. Tente novamente em instantes.');
    assert.equal(vm.runInContext('carregandoOrcamento', c), false);
    assert.equal(vm.runInContext("assinaturaOrcamento", c), '');
});
test('resposta em voo não restaura opções depois de mudar os dados', async () => {
    const { c, obter } = ambienteOrcamento();
    let concluir;
    c.fetch = () => new Promise(resolve => { concluir = resolve; });
    const pendente = c.carregarEscadaOrcamento();
    obter('orcamento-slider').value = '0';
    obter('margemExtra').value = '20';
    c.invalidarOpcoesOrcamento();
    concluir({ ok: true, status: 200, json: async () => ({ opcoes: [{ id: 'a', total: 100, porPessoa: 10, semPreco: [] }] }) });
    await pendente;
    assert.equal(vm.runInContext('opcoesOrcamento.length', c), 0);
    assert.equal(obter('orcamento-opcoes').innerHTML, '');
});
test('mexer na bolinha calcula a escada uma vez e já marca o cardápio mais perto', async () => {
    const { c, obter, chamadas } = ambienteOrcamento();
    const opcoes = [17.13, 38.35, 52.29, 68.09, 81.52, 100.41, 121.39, 151].map((porPessoa, i) => ({ id: `nivel-${i + 1}`, nome: `Nível ${i + 1}`, descricao: `d${i + 1}`, total: porPessoa * 16, porPessoa, semPreco: [], selecao: {} }));
    c.fetch = async (url, requisicao) => { chamadas.push({ url, requisicao }); return { ok: true, status: 200, json: async () => ({ opcoes }) }; };
    c.aoMoverOrcamento();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(chamadas.length, 1);
    assert.equal(JSON.parse(chamadas[0].requisicao.body).orcamentoPorPessoa, null);
    assert.equal(vm.runInContext('orcamentoMarcado.papel', c), 'Econômico');
    assert.match(obter('orcamento-recomendacao').lastChild.textContent.replace(/\s/g, ' '), /^Nossa recomendação para R\$ 50: Econômico, R\$ 2,29 mais caro do que você quer gastar\.$/);
    assert.equal(obter('orcamento-usar').textContent, 'Usar o cardápio Econômico');
    assert.equal(obter('orcamento-usar').disabled, false);
    obter('orcamento-slider').value = '12';
    c.aoMoverOrcamento();
    assert.equal(chamadas.length, 1, 'mexer de novo não chama o servidor');
    assert.equal(vm.runInContext('orcamentoMarcado.papel', c), 'Econômico');
});

test('valorDoControleRestrito: lembra a escolha quando o grupo encolhe e volta', () => {
    assert.equal(valorDoControleRestrito(2, 12), 2);
    assert.equal(valorDoControleRestrito(2, 0), 0);
    assert.equal(valorDoControleRestrito(2, 1), 1);
    assert.equal(valorDoControleRestrito(2, 14), 2);
    assert.equal(valorDoControleRestrito(undefined, 5), 0);
    assert.equal(valorDoControleRestrito(-3, 5), 0);
    assert.equal(valorDoControleRestrito('4', 9), 4);
});


const { passosDoOrcamento, escadaDoOrcamento, opcoesDoOrcamento, textoRecomendacaoOrcamento } =
    vm.runInContext('({ passosDoOrcamento, escadaDoOrcamento, opcoesDoOrcamento, textoRecomendacaoOrcamento })', contexto);

// Preços por pessoa reais da escada (16 convidados, 5 h): 17, 38, 52, 68, 82, 100, 121 e 151 reais.
const ESCADA = [17.13, 38.35, 52.29, 68.09, 81.52, 100.41, 121.39, 151].map((porPessoa, i) => ({ id: `nivel-${i + 1}`, porPessoa, total: porPessoa * 16, semPreco: [], descricao: `d${i + 1}` }));
const papeis = orcamento => puro(opcoesDoOrcamento(ESCADA, orcamento).map(o => [o.papel, o.cardapio.porPessoa]));
const recomendada = orcamento => opcoesDoOrcamento(ESCADA, orcamento).find(o => o.recomendada);

test('orçamento: a bolinha parte de zero, vai a 10, de 5 em 5, de 10 em 10 e termina em 250', () => {
    const passos = passosDoOrcamento();
    assert.deepEqual(puro(passos.slice(0, 11)), [0, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60]);
    assert.deepEqual(puro(passos.slice(-3)), [190, 200, 250]);
    assert.equal(passos.length, 26);
    assert.equal(passos[passos.length - 1], 250);
    assert.equal(passos[passos.length - 2], 200);
    assert.ok(!passos.includes(5) && !passos.includes(55));
});

test('orçamento: só entram cardápios com preço, do mais barato ao mais caro e sem preço repetido', () => {
    const escada = escadaDoOrcamento([
        { id: 'b', total: 200, porPessoa: 20, semPreco: [] },
        { id: 'a', total: 100, porPessoa: 10, semPreco: [] },
        { id: 'c', total: null, porPessoa: null, semPreco: ['picanha'] },
        { id: 'd', total: 300, porPessoa: 30, semPreco: ['vinho'] },
        { id: 'e', total: 200, porPessoa: 20, semPreco: [] }
    ]);
    assert.deepEqual(puro(escada.map(o => o.id)), ['a', 'b']);
});

test('orçamento: sem valor nenhuma opção; R$ 10 mostra só o cardápio mais barato', () => {
    assert.deepEqual(puro(opcoesDoOrcamento(ESCADA, 0)), []);
    assert.deepEqual(papeis(10), [['Econômico', 17.13]]);
    assert.match(textoRecomendacaoOrcamento(ESCADA, 10, recomendada(10)).replace(/\s/g, ' '), /É o mais barato que temos\./);
});

test('orçamento: R$ 30, 50 e 80 trazem Econômico, Tradicional e Caprichado perto do valor', () => {
    assert.deepEqual(papeis(30), [['Econômico', 17.13], ['Tradicional', 38.35], ['Caprichado', 52.29]]);
    assert.equal(recomendada(30).papel, 'Tradicional');
    assert.deepEqual(papeis(50), [['Econômico', 52.29], ['Tradicional', 68.09], ['Caprichado', 81.52]]);
    assert.equal(recomendada(50).papel, 'Econômico');
    assert.deepEqual(papeis(80).map(o => o[0]), ['Econômico', 'Tradicional', 'Caprichado']);
});

test('orçamento: o Caprichado some quando seria um absurdo para o valor', () => {
    assert.deepEqual(papeis(100), [['Econômico', 100.41], ['Tradicional', 151]]);
});

test('orçamento: a partir de R$ 120 não aparece Econômico', () => {
    assert.deepEqual(papeis(120), [['Tradicional', 121.39], ['Caprichado', 151]]);
    assert.equal(recomendada(120).papel, 'Tradicional');
    assert.ok(!papeis(200).some(o => o[0] === 'Econômico'));
});

test('orçamento: acima do cardápio mais completo aparece só ele, avisando', () => {
    assert.deepEqual(papeis(150), [['Caprichado', 151]]);
    assert.deepEqual(papeis(250), [['Caprichado', 151]]);
    assert.match(textoRecomendacaoOrcamento(ESCADA, 250, recomendada(250)).replace(/\s/g, ' '), /Caprichado, R\$ 99,00 mais barato do que você quer gastar\. Esse é o nosso cardápio mais completo\./);
    assert.doesNotMatch(textoRecomendacaoOrcamento(ESCADA, 150, recomendada(150)), /mais completo/);
});

test('orçamento: a recomendação é sempre a mais perto do valor e diz quanto fica acima ou abaixo', () => {
    const r = recomendada(120);
    assert.equal(r.recomendada, true);
    assert.equal(r.diferenca, 1.39);
    assert.equal(opcoesDoOrcamento(ESCADA, 120).filter(o => o.recomendada).length, 1);
    assert.match(textoRecomendacaoOrcamento(ESCADA, 120, r).replace(/\s/g, ' '), /^Nossa recomendação para R\$ 120: Tradicional, R\$ 1,39 mais caro do que você quer gastar\.$/);
    const exata = opcoesDoOrcamento([{ porPessoa: 50 }, { porPessoa: 90 }], 50)[0];
    assert.match(textoRecomendacaoOrcamento([{ porPessoa: 50 }, { porPessoa: 90 }], 50, exata), /no valor que você quer gastar/);
});
