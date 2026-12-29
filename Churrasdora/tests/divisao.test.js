// Testes do motor da divisão (wwwroot/src/divisao.js): parte de cada um, ajuda, e os três jeitos do item levado entrar na conta.
// Rodar com `npm test` (Node 18+, sem dependência nenhuma).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'divisao.js'), 'utf8'), contexto);
const { calcularDivisao, valorDoConvidado, perfisDaDivisao, MODO_LEVA } = vm.runInContext('({ calcularDivisao, valorDoConvidado, perfisDaDivisao, MODO_LEVA })', contexto);

const RACHAR = MODO_LEVA.RACHAR;
const POR_CONTA = MODO_LEVA.POR_CONTA_DELE;
const SEM_TROCO = MODO_LEVA.SEM_TROCO;

const PICANHA = { categoria: 0, nome: 'Picanha', valorAproximado: 150 };
const CARVAO = { categoria: 4, nome: 'Carvão', valorAproximado: 20 };
const CERVEJA = { categoria: 5, nome: 'Cerveja', valorAproximado: 400 };
const OUTROS = { categoria: 4, nome: 'Outros itens', valorAproximado: 430 };
const chave = item => `${item.categoria}|${item.nome}`;

// R$ 1.000 para 10 pessoas que comem e bebem: parte de R$ 100.
function churrasco(extra = {}) {
    return {
        cobrarCriancas: false,
        convidados: { homens: 10, mulheres: 0, criancas: 0, naoBebemAlcool: 0, naoComemCarne: 0 },
        listaDeCompras: [PICANHA, CARVAO, CERVEJA, OUTROS],
        ...extra
    };
}

const convidado = (nome, extra = {}) => ({ id: nome, nome, tipo: 0, naoBebeAlcool: false, naoComeCarne: false, naoPaga: false, ajuda: 0, levaDetalhes: [], ...extra });
const levando = (item, modo, custo) => ({ chave: chave(item), modo, custo });
const turma = (n, extra = {}) => Array.from({ length: n }, (_, i) => convidado(`Pessoa ${i + 1}`, extra));
const casas = valor => Math.round(valor * 100) / 100;

function conta(churras, nomeados) {
    const d = calcularDivisao(churras, nomeados);
    return { d, de: g => valorDoConvidado(d, g, churras) };
}

test('sem nada levado: cada um paga a sua parte', () => {
    const nomeados = turma(10);
    const { d, de } = conta(churrasco(), nomeados);
    assert.equal(d.valorTotal, 1000);
    assert.equal(d.valorACobrar, 1000);
    nomeados.forEach(g => {
        assert.equal(de(g).devido, 100);
        assert.equal(de(g).aReceber, 0);
    });
});

test('rachar um item de R$ 20: paga R$ 80 e todos os outros continuam com R$ 100', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(CARVAO, RACHAR, 20)];
    const { d, de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[0]).devido, 80);
    assert.equal(de(nomeados[0]).aReceber, 0);
    assert.equal(de(nomeados[1]).devido, 100);
    assert.equal(d.valorTotal, 1000);
    assert.equal(d.valorACobrar, 980);
});

test('rachar um item de R$ 150: paga R$ 0 e tem R$ 50 a receber', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(PICANHA, RACHAR, 150)];
    const { d, de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[0]).devido, 0);
    assert.equal(de(nomeados[0]).aReceber, 50);
    assert.equal(de(nomeados[1]).devido, 100);
    assert.equal(d.valorACobrar, 900);
});

test('por conta dele: o item sai do total e a parte de todos (inclusive a dele) cai para R$ 85', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(PICANHA, POR_CONTA, null)];
    const { d, de } = conta(churrasco(), nomeados);
    assert.equal(d.valorTotal, 850);
    assert.equal(d.valorRemovido, 150);
    nomeados.forEach(g => {
        assert.equal(de(g).devido, 85);
        assert.equal(de(g).aReceber, 0);
    });
});

test('rachar sem troco: paga R$ 0, não recebe nada e a sobra abate a parte dos outros', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(PICANHA, SEM_TROCO, 150)];
    const { d, de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[0]).devido, 0);
    assert.equal(de(nomeados[0]).aReceber, 0);
    // os outros 9 cobrem os R$ 850 que faltam
    const parteDosOutros = 850 / 9;
    assert.ok(Math.abs(de(nomeados[1]).devido - parteDosOutros) < 1e-9);
    assert.ok(de(nomeados[1]).devido < 100);
    assert.ok(Math.abs(d.valorACobrar - 850) < 1e-9);
    assert.ok(de(nomeados[0]).ajudaDoCredito > 0);
});

test('rachar sem troco com custo menor que a parte: paga só a diferença', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(CARVAO, SEM_TROCO, 20)];
    const { de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[0]).devido, 80);
    assert.equal(de(nomeados[0]).aReceber, 0);
    assert.equal(de(nomeados[1]).devido, 100);
});

test('mesmo item levado por duas pessoas: cada uma tem o crédito do que gastou', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(PICANHA, RACHAR, 100)];
    nomeados[1].levaDetalhes = [levando(PICANHA, RACHAR, 60)];
    const { d, de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[0]).devido, 0);
    assert.equal(de(nomeados[0]).aReceber, 0);
    assert.equal(de(nomeados[1]).devido, 40);
    assert.equal(de(nomeados[2]).devido, 100);
    assert.equal(d.valorACobrar, 840);
});

test('item por conta de um, e outro rachando o mesmo item: o item sai do total uma vez só', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(PICANHA, POR_CONTA, null)];
    nomeados[1].levaDetalhes = [levando(PICANHA, POR_CONTA, null)];
    const { d } = conta(churrasco(), nomeados);
    assert.equal(d.valorTotal, 850);
    assert.equal(d.itensRemovidos.length, 1);
});

test('crédito maior que a parte: o que passa é a receber', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(PICANHA, RACHAR, 250)];
    const { de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[0]).devido, 0);
    assert.equal(de(nomeados[0]).aReceber, 150);
});

test('um item rachado e outro sem troco: recebe só o do rachado', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(CARVAO, RACHAR, 50), levando(PICANHA, SEM_TROCO, 150)];
    const { d, de } = conta(churrasco(), nomeados);
    const eu = de(nomeados[0]);
    assert.equal(eu.devido, 0);
    assert.equal(eu.aReceber, 50);
    assert.ok(eu.ajudaDoCredito > 0);
    // tudo o que ele pôs (R$ 200) = a parte dele + o troco + a ajuda que sobrou
    assert.ok(Math.abs(de(nomeados[0]).credito - (d.valorPara({ bebe: true, come: true }) + eu.aReceber + eu.ajudaDoCredito)) < 1e-9);
});

test('duas pessoas sem troco ao mesmo tempo: a conta fecha', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(PICANHA, SEM_TROCO, 150)];
    nomeados[1].levaDetalhes = [levando(CERVEJA, SEM_TROCO, 300)];
    const { d, de } = conta(churrasco(), nomeados);
    const soma = nomeados.reduce((s, g) => s + de(g).devido, 0);
    assert.ok(Math.abs(soma - d.valorACobrar) < 1e-6, `${soma} != ${d.valorACobrar}`);
    assert.equal(de(nomeados[0]).devido, 0);
    assert.equal(de(nomeados[1]).devido, 0);
    assert.ok(Math.abs(d.valorACobrar - 550) < 1e-6);
});

test('a soma do que cada um entrega fecha com o que o anfitrião espera receber (todos na lista)', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [levando(CARVAO, RACHAR, 20), levando(PICANHA, POR_CONTA, null)];
    nomeados[1].levaDetalhes = [levando(CERVEJA, RACHAR, 500)];
    nomeados[2].ajuda = 30;
    const { d, de } = conta(churrasco(), nomeados);
    const soma = nomeados.reduce((s, g) => s + de(g).devido, 0);
    assert.ok(Math.abs(soma - d.valorACobrar) < 1e-6, `${soma} != ${d.valorACobrar}`);
});

test('anfitrião que não paga e compra o carvão rachando: recebe tudo de volta e a parte dos outros sobe', () => {
    const nomeados = [convidado('Anfitrião', { naoPaga: true, levaDetalhes: [levando(CARVAO, RACHAR, 20)] }), ...turma(9)];
    const { d, de } = conta(churrasco(), nomeados);
    assert.equal(d.pagantes, 9);
    assert.equal(de(nomeados[0]).valor, null);
    assert.equal(de(nomeados[0]).devido, 0);
    assert.equal(de(nomeados[0]).aReceber, 20);
    assert.ok(Math.abs(de(nomeados[1]).devido - 1000 / 9) < 1e-9);
});

test('ajuda manual continua valendo e se soma com o crédito', () => {
    const nomeados = turma(10);
    nomeados[0].ajuda = 50;
    nomeados[0].levaDetalhes = [levando(CARVAO, RACHAR, 20)];
    const { d, de } = conta(churrasco(), nomeados);
    // total 1000 - ajuda 50 = 950 / 10 = 95 de parte; ele paga 95 + 50 - 20
    assert.ok(Math.abs(de(nomeados[1]).devido - 95) < 1e-9);
    assert.ok(Math.abs(de(nomeados[0]).devido - 125) < 1e-9);
    assert.ok(Math.abs(d.valorACobrar - 980) < 1e-6);
});

test('item que saiu da lista ou custo inválido não muda nada', () => {
    const nomeados = turma(10);
    nomeados[0].levaDetalhes = [
        { chave: '0|Item que sumiu', modo: RACHAR, custo: 80 },
        levando(CARVAO, RACHAR, 0),
        levando(PICANHA, RACHAR, -5),
        levando(CERVEJA, RACHAR, 'abc')
    ];
    const { d, de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[0]).devido, 100);
    assert.equal(d.valorACobrar, 1000);
});

test('convidado sem levaDetalhes (dados antigos) continua igual', () => {
    const nomeados = turma(10);
    delete nomeados[0].levaDetalhes;
    const { de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[0]).devido, 100);
});

test('perfis: quem não bebe e quem não come carne seguem a regra de sempre', () => {
    const churras = churrasco({ convidados: { homens: 6, mulheres: 2, criancas: 0, naoBebemAlcool: 2, naoComemCarne: 1 } });
    const d = calcularDivisao(churras, []);
    assert.equal(d.pagantes, 8);
    assert.equal(d.bebedores, 6);
    assert.equal(d.comemCarne, 7);
    const perfis = perfisDaDivisao(d);
    assert.equal(perfis.length, 4);
    const soma = 6 * 0 + perfis.find(p => p.bebe && p.come).valor * 5 + perfis.find(p => p.bebe && !p.come).valor
        + perfis.find(p => !p.bebe && p.come).valor * 2;
    assert.ok(Math.abs(soma - 1000) < 1e-6, `${soma}`);
});

test('ajuda maior que o total zera as partes', () => {
    const nomeados = turma(10);
    nomeados[0].ajuda = 2000;
    const { de } = conta(churrasco(), nomeados);
    assert.equal(de(nomeados[1]).devido, 0);
});

test('criança fora da conta que leva item recebe o troco e não entra no valor dos outros', () => {
    const churras = churrasco({ convidados: { homens: 9, mulheres: 0, criancas: 1, naoBebemAlcool: 0, naoComemCarne: 0 } });
    const crianca = convidado('Criança', { tipo: 2, levaDetalhes: [levando(CARVAO, RACHAR, 20)] });
    const { d, de } = conta(churras, [crianca, ...turma(9)]);
    assert.equal(d.pagantes, 9);
    assert.equal(de(crianca).valor, null);
    assert.equal(de(crianca).aReceber, 20);
});

test('dez porções médias preservam a divisão anterior', () => {
    const grupo = turma(10);
    const antigas = grupo.map(conta(churrasco(), grupo).de);
    const medias = grupo.map(g => ({ ...g, porcao: 1 }));
    assert.deepEqual(medias.map(conta(churrasco(), medias).de), antigas);
});

test('porções pesam consumo e dividem carvão e avulsos igualmente', () => {
    const grupo = turma(10).map((g, i) => ({ ...g, porcao: i < 2 ? 2 : i === 5 ? 0 : 1 }));
    const evento = churrasco({ listaDeCompras: [PICANHA, CERVEJA, CARVAO, OUTROS,
        { categoria: 3, nome: 'Pão', valorAproximado: 40 }, { categoria: 5, nome: 'Água', valorAproximado: 60 }] });
    const { d, de } = conta(evento, grupo);
    assert.equal(de(grupo[0]).valor, 45 + 1.25 * 650 / 10.25);
    assert.equal(de(grupo[5]).valor, 45 + .75 * 650 / 10.25);
    assert.ok(Math.abs(grupo.reduce((soma, g) => soma + de(g).devido, 0) - d.valorTotal) < 1e-9);
});

test('porção respeita quem não come carne, não bebe, não paga ou é criança', () => {
    const evento = churrasco({ convidados: { homens: 3, mulheres: 0, criancas: 1, naoBebemAlcool: 1, naoComemCarne: 1 }, listaDeCompras: [PICANHA, CERVEJA, CARVAO] });
    const grupo = [convidado('A', { porcao: 2 }), convidado('B', { porcao: 0, naoBebeAlcool: true, naoComeCarne: true }),
        convidado('C', { porcao: 2, naoPaga: true }), convidado('D', { tipo: 2, porcao: 2 })];
    const { d, de } = conta(evento, grupo);
    assert.equal(de(grupo[1]).valor, 10);
    assert.equal(de(grupo[2]).valor, null);
    assert.equal(de(grupo[3]).valor, null);
    assert.equal(de(grupo[0]).valor + de(grupo[1]).valor, d.valorTotal);
});

test('número de pagantes: 3 casais, 2 solteiros e 7 crianças com 3 pagando', () => {
    const evento = churrasco({ pagantesManual: 3, convidados: { homens: 4, mulheres: 4, criancas: 7, naoBebemAlcool: 3, naoComemCarne: 1 } });
    const { d } = conta(evento, []);
    assert.equal(d.pagantes, 3);
    assert.deepEqual(Array.from(perfisDaDivisao(d), p => casas(p.valor)), [333.33]);
    assert.equal(d.criancasFora, 0);
    assert.equal(calcularDivisao({ ...evento, pagantesManual: 0 }, []).pagantes, 8);
});
