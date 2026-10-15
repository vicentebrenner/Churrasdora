// Testes das regras puras do "Personalizar" do link do convidado (wwwroot/src/convite-opcoes.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'convite-opcoes.js'), 'utf8'), contexto);
const { opcoesDoConvite, resumoDoConvite, faltaParaPagamento, OPCOES_DO_CONVITE } =
    vm.runInContext('({ opcoesDoConvite, resumoDoConvite, faltaParaPagamento, OPCOES_DO_CONVITE })', contexto);

const puro = x => JSON.parse(JSON.stringify(x));

test('padrão do link: só a presença, com as duas perguntas de preferência ligadas', () => {
    assert.deepEqual(puro(opcoesDoConvite(null)), { perguntaCarne: true, perguntaAlcool: true, leva: false, pagamento: false, agenda: false });
    assert.deepEqual(puro(opcoesDoConvite(undefined)), puro(opcoesDoConvite({})));
});

test('opções do servidor: valores booleanos valem, o resto cai no padrão', () => {
    const o = puro(opcoesDoConvite({ perguntaCarne: false, leva: true, pagamento: 'sim', agenda: 1, extra: true }));
    assert.deepEqual(o, { perguntaCarne: false, perguntaAlcool: true, leva: true, pagamento: false, agenda: false });
});

test('as chaves das opções são as cinco combinadas com o servidor', () => {
    assert.deepEqual(puro(OPCOES_DO_CONVITE.map(o => o.chave)), ['perguntaCarne', 'perguntaAlcool', 'leva', 'pagamento', 'agenda']);
});

test('as opções que vêm ligadas aparecem antes das opcionais, e só a presença não tem chave', () => {
    const ligadasPorPadrao = OPCOES_DO_CONVITE.filter(o => o.padrao).map(o => o.chave);
    assert.deepEqual(puro(ligadasPorPadrao), ['perguntaCarne', 'perguntaAlcool']);
    OPCOES_DO_CONVITE.forEach(o => {
        assert.ok(o.titulo && o.ajuda && o.icone, o.chave);
    });
});

test('resumo: só presença quando nada opcional está ligado (as perguntas de preferência não entram)', () => {
    assert.equal(resumoDoConvite(null), 'Os convidados só confirmam a presença.');
    assert.equal(resumoDoConvite({ perguntaCarne: false, perguntaAlcool: false }), 'Os convidados só confirmam a presença.');
});

test('resumo: uma opção ligada', () => {
    assert.equal(resumoDoConvite({ leva: true }), 'Os convidados vão confirmar a presença e escolher o que levar.');
    assert.equal(resumoDoConvite({ pagamento: true }), 'Os convidados vão confirmar a presença e ver quanto pagar e o Pix.');
    assert.equal(resumoDoConvite({ agenda: true }), 'Os convidados vão confirmar a presença e adicionar à agenda.');
});

test('resumo: duas e três opções ligadas, na mesma ordem da lista', () => {
    assert.equal(resumoDoConvite({ leva: true, agenda: true }), 'Os convidados vão confirmar a presença, escolher o que levar e adicionar à agenda.');
    assert.equal(resumoDoConvite({ leva: true, pagamento: true, agenda: true }),
        'Os convidados vão confirmar a presença, escolher o que levar, ver quanto pagar e o Pix e adicionar à agenda.');
});

test('pagamento: sem divisão da conta ligada falta ligar a divisão (null e false também)', () => {
    [undefined, null, false].forEach(dividirConta => {
        const falta = faltaParaPagamento({ dividirConta, temChave: true });
        assert.equal(falta.motivo, 'dividir');
        assert.ok(falta.texto && falta.acao);
    });
});

test('pagamento: com divisão ligada mas sem chave Pix falta a chave', () => {
    const falta = faltaParaPagamento({ dividirConta: true, temChave: false });
    assert.equal(falta.motivo, 'chave');
    assert.ok(falta.texto && falta.acao);
});

test('pagamento: com divisão e chave nada falta', () => {
    assert.equal(faltaParaPagamento({ dividirConta: true, temChave: true }), null);
});

test('pagamento: a divisão vem antes da chave quando faltam as duas', () => {
    assert.equal(faltaParaPagamento({ dividirConta: false, temChave: false }).motivo, 'dividir');
});
