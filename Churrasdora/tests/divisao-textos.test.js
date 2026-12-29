// Testes dos textos da aba Divisão (wwwroot/src/divisao-textos.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
['divisao.js', 'divisao-textos.js'].forEach(arquivo =>
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', arquivo), 'utf8'), contexto));
const { calcularDivisao, MODO_LEVA, fraseLevaDivisao, textoFaltamNomes, textoFaltamPagantes, faltaGenteNaLista, linhasResumoDivisao, textoOrigemDoValor, textoPorPessoaDetalhes, formatarKg, textoKg, petiscosEmKg, textoRestricaoSub, textoTipoDoLote, textoLimparConvidados, rotulosRestricaoDoNovo, rotuloTipoDoNovo, textoErroTipoDoNovo } =
    vm.runInContext('({ calcularDivisao, MODO_LEVA, fraseLevaDivisao, textoFaltamNomes, textoFaltamPagantes, faltaGenteNaLista, linhasResumoDivisao, textoOrigemDoValor, textoPorPessoaDetalhes, formatarKg, textoKg, petiscosEmKg, textoRestricaoSub, textoTipoDoLote, textoLimparConvidados, rotulosRestricaoDoNovo, rotuloTipoDoNovo, textoErroTipoDoNovo })', contexto);

// Objetos criados dentro do vm têm outro protótipo; normaliza antes do deepEqual.
const puro = x => JSON.parse(JSON.stringify(x));
const reais = v => `R$ ${v.toFixed(2).replace('.', ',')}`;
const PICANHA = { categoria: 0, nome: 'Picanha', valorAproximado: 150 };
const CERVEJA = { categoria: 5, nome: 'Cerveja', valorAproximado: 40 };
const OUTROS = { categoria: 4, nome: 'Outros itens', valorAproximado: 700 };
const chave = item => `${item.categoria}|${item.nome}`;

function churrasco(itens = [OUTROS]) {
    return {
        convidados: { homens: 4, mulheres: 3, criancas: 2, naoBebemAlcool: 0, naoComemCarne: 0 },
        cobrarCriancas: false,
        listaDeCompras: itens
    };
}

const convidado = (nome, extra = {}) => ({ nome, tipo: 0, leva: [], levaDetalhes: [], ...extra });

test('frase do que leva: item sem acerto só diz o nome', () => {
    const g = convidado('Ana', { leva: [chave(PICANHA)] });
    assert.equal(fraseLevaDivisao(g, [PICANHA], reais), 'Levou Picanha');
});

test('frase do que leva: presente sai do total', () => {
    const g = convidado('Ana', { leva: [chave(PICANHA)], levaDetalhes: [{ chave: chave(PICANHA), modo: MODO_LEVA.POR_CONTA_DELE, custo: null }] });
    assert.equal(fraseLevaDivisao(g, [PICANHA], reais), 'Levou Picanha de presente (sai do total)');
});

test('frase do que leva: reembolso mostra o valor e que recebe de volta', () => {
    const g = convidado('Ana', { leva: [chave(CERVEJA)], levaDetalhes: [{ chave: chave(CERVEJA), modo: MODO_LEVA.RACHAR, custo: 10 }] });
    assert.equal(fraseLevaDivisao(g, [CERVEJA], reais), 'Levou Cerveja (R$ 10,00) e recebe de volta');
});

test('frase do que leva: desconto na parte cita a pessoa', () => {
    const g = convidado('Ana', { leva: [chave(CERVEJA)], levaDetalhes: [{ chave: chave(CERVEJA), modo: MODO_LEVA.SEM_TROCO, custo: 10 }] });
    assert.equal(fraseLevaDivisao(g, [CERVEJA], reais), 'Levou Cerveja (R$ 10,00), descontado da parte de Ana');
});

test('frase do que leva: dois itens separados por ponto e vírgula, e item fora da lista é ignorado', () => {
    const g = convidado('Ana', { leva: [chave(PICANHA), chave(CERVEJA), '9|Sumiu'], levaDetalhes: [{ chave: chave(PICANHA), modo: MODO_LEVA.POR_CONTA_DELE, custo: null }] });
    assert.equal(fraseLevaDivisao(g, [PICANHA, CERVEJA], reais), 'Levou Picanha de presente (sai do total); Cerveja');
});

test('frase do que leva: itens sem acerto ficam separados por vírgula', () => {
    const g = convidado('Ana', { leva: [chave(PICANHA), chave(CERVEJA)] });
    assert.equal(fraseLevaDivisao(g, [PICANHA, CERVEJA], reais), 'Levou Picanha, Cerveja');
});

test('frase do que leva: vazia quando não leva nada da lista', () => {
    assert.equal(fraseLevaDivisao(convidado('Ana'), [PICANHA], reais), '');
    assert.equal(fraseLevaDivisao(convidado('Ana', { leva: ['9|Sumiu'] }), [PICANHA], reais), '');
});

test('aviso de nomes faltando: singular, plural e nada', () => {
    assert.equal(textoFaltamNomes(0, 0, reais), '');
    assert.equal(textoFaltamNomes(1, 100, reais), 'Falta 1 nome na lista de convidados. Já entra no cálculo (R$ 100,00).');
    assert.equal(textoFaltamNomes(3, 300, reais), 'Faltam 3 nomes na lista de convidados. Já entram no cálculo (R$ 300,00).');
});

test('quem falta na lista: 7 pagam, 2 nomeados', () => {
    const churras = churrasco();
    const nomeados = [convidado('Ana', { tipo: 1 }), convidado('Beto')];
    const d = calcularDivisao(churras, nomeados);
    assert.deepEqual(puro(faltaGenteNaLista(d, nomeados, churras)), { semNome: 5, valorSemNome: 500 });
});

test('quem falta na lista: ninguém falta quando os 7 estão nomeados', () => {
    const churras = churrasco();
    const nomeados = [0, 1, 2, 3].map(i => convidado('H' + i)).concat([0, 1, 2].map(i => convidado('M' + i, { tipo: 1 })));
    const d = calcularDivisao(churras, nomeados);
    assert.deepEqual(puro(faltaGenteNaLista(d, nomeados, churras)), { semNome: 0, valorSemNome: 0 });
});

test('quem falta na lista: lista vazia não gera NaN', () => {
    const churras = churrasco();
    const d = calcularDivisao(churras, []);
    assert.deepEqual(puro(faltaGenteNaLista(d, [], churras)), { semNome: 7, valorSemNome: 700 });
});

test('resumo: total é a soma da lista, inclusive o que saiu da conta como presente', () => {
    const churras = churrasco([PICANHA, OUTROS]);
    const carlos = convidado('Carlos', { leva: [chave(PICANHA)], levaDetalhes: [{ chave: chave(PICANHA), modo: MODO_LEVA.POR_CONTA_DELE, custo: null }] });
    const d = calcularDivisao(churras, [carlos]);
    assert.deepEqual(puro(linhasResumoDivisao(d, reais)), ['7 pessoas dividem a conta', 'Total do churrasco R$ 850,00']);
});

test('resumo: sem presente tem só as duas linhas', () => {
    const d = calcularDivisao(churrasco(), []);
    assert.deepEqual(puro(linhasResumoDivisao(d, reais)), ['7 pessoas dividem a conta', 'Total do churrasco R$ 700,00']);
});

test('resumo: ninguém paga', () => {
    const churras = { ...churrasco(), convidados: { homens: 0, mulheres: 0, criancas: 2, naoBebemAlcool: 0, naoComemCarne: 0 } };
    const d = calcularDivisao(churras, []);
    assert.deepEqual(puro(linhasResumoDivisao(d, reais)), ['Total do churrasco R$ 700,00']);
});

const dinheiro = v => `R$ ${v.toFixed(2).replace(".", ",")}`;

test('origem do valor: item de receber de volta abate da parte', () => {
    assert.equal(textoOrigemDoValor({ valor: 68.01, credito: 20, devido: 48.01, aReceber: 0 }, dinheiro), 'Sua parte é R$ 68,01, menos R$ 20,00 do que você leva.');
});

test('origem do valor: sem crédito não há o que explicar', () => {
    assert.equal(textoOrigemDoValor({ valor: 68.01, credito: 0, devido: 68.01, aReceber: 0 }, dinheiro), '');
});

test('origem do valor: fora da conta (valor nulo) não explica', () => {
    assert.equal(textoOrigemDoValor({ valor: null, credito: 20, devido: 0, aReceber: 20 }, dinheiro), '');
});

test('origem do valor: crédito maior que a parte (troco) não explica porque devido é zero', () => {
    assert.equal(textoOrigemDoValor({ valor: 68.01, credito: 100, devido: 0, aReceber: 31.99 }, dinheiro), '');
});

test('origem do valor: conta que não fecha (ex.: pagar a mais) não mostra texto errado', () => {
    assert.equal(textoOrigemDoValor({ valor: 68.01, credito: 20, devido: 58.01, aReceber: 0 }, dinheiro), '');
});

test('origem do valor: quando há texto, ele fecha com o valor que a tela mostra (varredura)', () => {
    const noNavegador = v => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const lerNumero = s => Number(s.replace('.', '').replace(',', '.'));
    let comTexto = 0;
    for (const pessoas of [3, 4, 6, 7, 8]) {
        for (let centavos = 10000; centavos <= 40000; centavos += 7) {
            const valor = centavos / 100 / pessoas;
            const devido = valor - 20;
            if (devido <= 0) continue;
            const texto = textoOrigemDoValor({ valor, credito: 20, devido, aReceber: 0 }, noNavegador);
            if (!texto) continue;
            comTexto++;
            const [, parte, abatido] = /Sua parte é R\$ ([\d.,]+), menos R\$ ([\d.,]+)/.exec(texto);
            assert.equal(Math.round((lerNumero(parte) - lerNumero(abatido)) * 100), Math.round(devido * 100), texto + ' / ' + devido);
        }
    }
    assert.ok(comTexto > 1000, 'a varredura precisa exercitar muitos casos');
});

test('frase do que leva: nome de item com parênteses sem acerto continua separado por vírgula', () => {
    const GELO = { categoria: 4, nome: 'Gelo (2 sacos)', valorAproximado: 20 };
    const SAL = { categoria: 1, nome: 'Sal', valorAproximado: 5 };
    const g = convidado('Ana', { leva: [chave(GELO), chave(SAL)] });
    assert.equal(fraseLevaDivisao(g, [GELO, SAL], reais), 'Levou Gelo (2 sacos), Sal');
});

const arredonda = v => Math.round(v * 100) / 100;

test('quem falta na lista: convidado que não paga não conta como pagante nomeado', () => {
    const churras = churrasco();
    const nomeados = [convidado('Ana', { tipo: 1, naoPaga: true }), convidado('Beto')];
    const d = calcularDivisao(churras, nomeados);
    const r = faltaGenteNaLista(d, nomeados, churras);
    assert.equal(r.semNome, 5);
    assert.equal(arredonda(r.valorSemNome), 583.33);
});

test('quem falta na lista: criança fora da conta não conta como pagante nomeado', () => {
    const churras = churrasco();
    const nomeados = [convidado('Zeca', { tipo: 2 })];
    const d = calcularDivisao(churras, nomeados);
    const r = faltaGenteNaLista(d, nomeados, churras);
    assert.equal(r.semNome, 7);
    assert.equal(arredonda(r.valorSemNome), 700);
});

test('quem falta na lista: quem levou mais que a própria parte conta como nomeado e não deixa valor negativo', () => {
    const churras = churrasco([PICANHA, OUTROS]);
    const nomeados = [convidado('Carlos', { leva: [chave(PICANHA)], levaDetalhes: [{ chave: chave(PICANHA), modo: MODO_LEVA.RACHAR, custo: 900 }] })];
    const d = calcularDivisao(churras, nomeados);
    const r = faltaGenteNaLista(d, nomeados, churras);
    assert.equal(r.semNome, 6);
    assert.ok(r.valorSemNome >= 0);
    assert.equal(arredonda(r.valorSemNome), arredonda(d.valorACobrar));
});

test('quem falta na lista: quem paga a mais entra no que já está coberto', () => {
    const churras = churrasco();
    const nomeados = [convidado('Beto', { ajuda: 30 })];
    const d = calcularDivisao(churras, nomeados);
    const r = faltaGenteNaLista(d, nomeados, churras);
    assert.equal(r.semNome, 6);
    assert.equal(arredonda(r.valorSemNome), 574.29);
});

const porPessoa = (churras, nomeados = []) => textoPorPessoaDetalhes(churras, calcularDivisao(churras, nomeados), reais);

test('por pessoa em Detalhes: um perfil só mostra o valor único', () => {
    assert.equal(porPessoa(churrasco()), 'R$ 100,00');
});

test('por pessoa em Detalhes: divisão ainda não escolhida mostra o valor estimado', () => {
    assert.equal(porPessoa({ ...churrasco(), dividirConta: null }), 'R$ 100,00');
});

test('por pessoa em Detalhes: quem não bebe paga menos, então mostra a faixa', () => {
    const churras = churrasco([CERVEJA, OUTROS]);
    churras.convidados.naoBebemAlcool = 2;
    assert.equal(porPessoa(churras), 'R$ 100,00 a R$ 108,00');
});

test('por pessoa em Detalhes: arredonda em centavos', () => {
    const churras = churrasco([{ categoria: 4, nome: 'Outros itens', valorAproximado: 100 }]);
    churras.convidados = { homens: 3, mulheres: 0, criancas: 0, naoBebemAlcool: 0, naoComemCarne: 0 };
    assert.equal(porPessoa(churras), 'R$ 33,33');
});

test('por pessoa em Detalhes: divisão marcada como dividir mostra o mesmo valor', () => {
    assert.equal(porPessoa({ ...churrasco(), dividirConta: true }), 'R$ 100,00');
});

test('por pessoa em Detalhes: bebida e carne ao mesmo tempo geram faixa do menor ao maior', () => {
    const churras = churrasco([PICANHA, CERVEJA, OUTROS]);
    churras.convidados.naoBebemAlcool = 2;
    churras.convidados.naoComemCarne = 1;
    const texto = porPessoa({ ...churras, dividirConta: true });
    const [menor, maior] = texto.replace(/R\$ /g, '').split(' a ').map(v => Number(v.replace(',', '.')));
    assert.ok(menor < maior, texto);
});

test('por pessoa em Detalhes: crianças que pagam entram na conta', () => {
    const churras = { ...churrasco(), cobrarCriancas: true };
    assert.equal(porPessoa(churras), 'R$ 77,78');
});

test('por pessoa em Detalhes: valor acima de mil usa o formatador do app (milhar com ponto)', () => {
    const reaisBr = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const churras = churrasco([{ categoria: 4, nome: 'Outros itens', valorAproximado: 7000 }]);
    assert.equal(textoPorPessoaDetalhes(churras, calcularDivisao(churras, []), reaisBr), 'R$ 1.000,00');
});

test('por pessoa em Detalhes: conta por conta do anfitrião não mostra valor', () => {
    assert.equal(porPessoa({ ...churrasco(), dividirConta: false }), 'A conta é sua (sem divisão)');
});

test('por pessoa em Detalhes: sem ninguém pagando avisa em vez de mostrar zero', () => {
    const churras = churrasco();
    churras.convidados = { homens: 0, mulheres: 0, criancas: 0, naoBebemAlcool: 0, naoComemCarne: 0 };
    assert.equal(porPessoa(churras), 'Sem pagantes');
});

test('por pessoa em Detalhes: usa os convidados nomeados (quem não paga sai da conta)', () => {
    const churras = churrasco();
    const nomeados = [convidado('Ana', { naoPaga: true })];
    assert.equal(porPessoa(churras, nomeados), 'R$ 116,67');
});

test('peso: vírgula, no mínimo 1 casa e no máximo 2', () => {
    assert.equal(formatarKg(1), '1,0');
    assert.equal(formatarKg(1.6), '1,6');
    assert.equal(formatarKg(2.97), '2,97');
    assert.equal(formatarKg(0.99), '0,99');
    assert.equal(formatarKg(3.3), '3,3');
    assert.equal(formatarKg(1.004), '1,0');
});

test('peso: valores inválidos viram 0,0 em vez de NaN, infinito ou negativo', () => {
    assert.equal(formatarKg(NaN), '0,0');
    assert.equal(formatarKg(undefined), '0,0');
    assert.equal(formatarKg(null), '0,0');
    assert.equal(formatarKg(Infinity), '0,0');
    assert.equal(formatarKg(-0.001), '0,0');
    assert.equal(formatarKg(-5), '0,0');
});

test('peso: texto numérico é tratado como número', () => {
    assert.equal(formatarKg('1.5'), '1,5');
});

test('peso: milhar com ponto', () => {
    assert.equal(formatarKg(1000), '1.000,0');
});

test('peso com unidade: sempre um espaço antes de kg', () => {
    assert.equal(textoKg(1.6), '1,6 kg');
    assert.equal(textoKg(2.97), '2,97 kg');
});

test('petiscos em kg: soma só petisco vendido em kg e ignora o resto', () => {
    const lista = [
        { categoria: 3, nome: 'Linguiça Toscana', unidadeMedida: 'kg', quantidade: 1.3 },
        { categoria: 3, nome: 'Pão de Alho', unidadeMedida: 'pacote', quantidade: 3 },
        { categoria: 3, nome: 'Torresmo', unidadeMedida: 'kg', quantidade: 0.5 },
        { categoria: 0, nome: 'Picanha', unidadeMedida: 'kg', quantidade: 1 }
    ];
    assert.equal(Math.round(petiscosEmKg(lista) * 100) / 100, 1.8);
});

test('petiscos em kg: item de outra categoria, mesmo minúsculo, não entra na soma', () => {
    const lista = [
        { categoria: 4, nome: 'Carvão', unidadeMedida: 'kg', quantidade: 0.004 },
        { categoria: 3, nome: 'Linguiça', unidadeMedida: 'kg', quantidade: 1.5 }
    ];
    assert.equal(petiscosEmKg(lista), 1.5);
});

test('petiscos em kg: lista vazia dá zero', () => {
    assert.equal(petiscosEmKg([]), 0);
});

test('petiscos em kg: sem petisco em kg dá zero', () => {
    assert.equal(petiscosEmKg([{ categoria: 0, nome: 'Picanha', unidadeMedida: 'kg', quantidade: 1 }]), 0);
});

test('resumo da restrição: contador zerado não mostra nada', () => {
    assert.equal(textoRestricaoSub(0, 0), '');
});

test('resumo da restrição: só gente sem nome na lista', () => {
    assert.equal(textoRestricaoSub(0, 2), '2 sem nome na lista');
});

test('resumo da restrição: todos com nome na lista', () => {
    assert.equal(textoRestricaoSub(2, 2), '2 com nome na lista');
});

test('resumo da restrição: parte com nome e parte sem', () => {
    assert.equal(textoRestricaoSub(1, 3), '1 com nome na lista · 2 sem nome');
});

test('resumo da restrição: estado impossível no app (marcados acima do contador) não quebra nem dá número negativo', () => {
    assert.equal(textoRestricaoSub(3, 2), '3 com nome na lista');
});

test('aviso do lote: sem tipo escolhido pede para escolher', () => {
    assert.equal(textoTipoDoLote(null), 'Escreva o tipo entre parênteses, ex.: Ana (mulher), ou escolha um tipo abaixo.');
});

test('aviso do lote: tipo indefinido também pede para escolher (nunca "undefined")', () => {
    assert.equal(textoTipoDoLote(undefined), 'Escreva o tipo entre parênteses, ex.: Ana (mulher), ou escolha um tipo abaixo.');
});

test('aviso do lote: diz o tipo escolhido para cada um dos três tipos', () => {
    assert.equal(textoTipoDoLote(0), 'Dica: escreva o tipo entre parênteses, ex.: Ana (mulher). Nomes sem parênteses entram como Homem.');
    assert.equal(textoTipoDoLote(1), 'Dica: escreva o tipo entre parênteses, ex.: Ana (mulher). Nomes sem parênteses entram como Mulher.');
    assert.equal(textoTipoDoLote(2), 'Dica: escreva o tipo entre parênteses, ex.: Ana (mulher). Nomes sem parênteses entram como Criança.');
});

test('limpar lista: um convidado fala no singular', () => {
    const r = puro(textoLimparConvidados(1));
    assert.equal(r.destaque, 'o convidado');
    assert.equal(r.botao, 'Apagar 1 convidado');
});

test('limpar lista: vários convidados dizem quantos são', () => {
    const r = puro(textoLimparConvidados(12));
    assert.equal(r.destaque, 'os 12 convidados');
    assert.equal(r.botao, 'Apagar 12 convidados');
});

test('limpar lista: no singular a frase também fala de uma pessoa só', () => {
    const r = puro(textoLimparConvidados(1));
    assert.match(r.resto, /o que ele leva e se já pagou/);
    assert.doesNotMatch(r.resto, /cada um/);
});

test('limpar lista: o aviso diz o que some junto e que dá para desfazer', () => {
    const r = puro(textoLimparConvidados(3));
    assert.match(r.resto, /o que cada um leva e quem já pagou/);
    assert.match(r.resto, /desfazer/);
});

test('limpar lista: sem convidados cai no texto genérico', () => {
    const r = puro(textoLimparConvidados(0));
    assert.equal(r.destaque, 'todos os convidados');
    assert.equal(r.botao, 'Apagar tudo');
});

test('restrições do pop-up de adicionar: um nome só fica no singular', () => {
    assert.deepEqual(puro(rotulosRestricaoDoNovo(false)), { naoBebe: 'Não bebe álcool', naoCome: 'Não come carne' });
});

test('restrições do pop-up de adicionar: vários nomes ficam no plural', () => {
    assert.deepEqual(puro(rotulosRestricaoDoNovo(true)), { naoBebe: 'Não bebem álcool', naoCome: 'Não comem carne' });
});

test('rótulo do tipo no pop-up: um nome só é "Tipo"; no lote fala dos nomes sem parênteses', () => {
    assert.equal(rotuloTipoDoNovo(false), 'Tipo');
    assert.equal(rotuloTipoDoNovo(true), 'Tipo dos nomes sem parênteses');
});

test('erro de tipo não escolhido: um nome só pergunta o tipo; no lote explica as duas saídas', () => {
    assert.equal(textoErroTipoDoNovo(false), 'Escolha se é homem, mulher ou criança.');
    assert.equal(textoErroTipoDoNovo(true), 'Escolha o tipo dos nomes sem parênteses (ou escreva (homem), (mulher) ou (criança) em cada linha).');
});

test('número de pagantes: diz quantos faltam marcar e o valor em Detalhes', () => {
    const churras = { ...churrasco(), pagantesManual: 2 };
    const g = [convidado('Ana', { pagaManual: true }), convidado('Bia')];
    const d = calcularDivisao(churras, g);
    const faltam = faltaGenteNaLista(d, g, churras);
    assert.deepEqual(puro(faltam), { semNome: 1, valorSemNome: 350 });
    assert.equal(textoFaltamPagantes(faltam.semNome, faltam.valorSemNome, reais), 'Falta marcar "Vai pagar" em 1 pessoa da lista abaixo (R$ 350,00).');
    assert.equal(textoPorPessoaDetalhes(churras, d, reais), 'R$ 350,00 (2 pagam)');
});
