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
const semExtras = { perguntaCarne: true, perguntaAlcool: true, leva: false, pagamento: false, agenda: false };

test('padrão do link: presença, as duas perguntas de preferência e a agenda ligadas; levar item e pagamento desligados', () => {
    assert.deepEqual(puro(opcoesDoConvite(null)), { perguntaCarne: true, perguntaAlcool: true, leva: false, pagamento: false, agenda: true });
    assert.deepEqual(puro(opcoesDoConvite(undefined)), puro(opcoesDoConvite({})));
});

test('opções do servidor: valores booleanos valem, o resto cai no padrão', () => {
    const o = puro(opcoesDoConvite({ perguntaCarne: false, leva: true, pagamento: 'sim', agenda: 1, extra: true }));
    assert.deepEqual(o, { perguntaCarne: false, perguntaAlcool: true, leva: true, pagamento: false, agenda: true });
});

test('a agenda desligada pelo anfitrião continua desligada', () => {
    assert.equal(opcoesDoConvite({ agenda: false }).agenda, false);
});

test('as chaves das opções são as cinco combinadas com o servidor', () => {
    assert.deepEqual(puro(OPCOES_DO_CONVITE.map(o => o.chave)), ['perguntaCarne', 'perguntaAlcool', 'leva', 'pagamento', 'agenda']);
});

test('grupos do painel: as duas perguntas ficam junto com a presença, o resto nos extras', () => {
    assert.deepEqual(puro(OPCOES_DO_CONVITE.filter(o => o.grupo === 'perguntas').map(o => o.chave)), ['perguntaCarne', 'perguntaAlcool']);
    assert.deepEqual(puro(OPCOES_DO_CONVITE.filter(o => o.grupo === 'extras').map(o => o.chave)), ['leva', 'pagamento', 'agenda']);
    OPCOES_DO_CONVITE.forEach(o => {
        assert.ok(o.titulo && o.ajuda && o.icone, o.chave);
    });
});

test('só levar item e pagamento vêm desligados por padrão', () => {
    assert.deepEqual(puro(OPCOES_DO_CONVITE.filter(o => !o.padrao).map(o => o.chave)), ['leva', 'pagamento']);
});

test('textos do painel curtos: o painel cabe sem rolar nos celulares comuns', () => {
    OPCOES_DO_CONVITE.forEach(o => {
        assert.ok(o.titulo.length <= 28, `${o.chave}: título com ${o.titulo.length}`);
        assert.ok(o.ajuda.length <= 36, `${o.chave}: ajuda com ${o.ajuda.length}`);
    });
});

test('resumo padrão: presença e agenda (as perguntas de preferência não entram)', () => {
    assert.equal(resumoDoConvite(null), 'Os convidados vão confirmar a presença e adicionar à agenda.');
});

test('resumo: só presença quando tudo opcional está desligado', () => {
    assert.equal(resumoDoConvite(semExtras), 'Os convidados só confirmam a presença.');
    assert.equal(resumoDoConvite({ perguntaCarne: false, perguntaAlcool: false, agenda: false }), 'Os convidados só confirmam a presença.');
});

test('resumo: uma opção ligada', () => {
    assert.equal(resumoDoConvite({ ...semExtras, leva: true }), 'Os convidados vão confirmar a presença e escolher o que levar.');
    assert.equal(resumoDoConvite({ ...semExtras, pagamento: true }), 'Os convidados vão confirmar a presença e ver quanto pagar e o Pix.');
    assert.equal(resumoDoConvite({ ...semExtras, agenda: true }), 'Os convidados vão confirmar a presença e adicionar à agenda.');
});

test('resumo: duas e três opções ligadas, na mesma ordem da lista', () => {
    assert.equal(resumoDoConvite({ ...semExtras, leva: true, agenda: true }), 'Os convidados vão confirmar a presença, escolher o que levar e adicionar à agenda.');
    assert.equal(resumoDoConvite({ ...semExtras, leva: true, pagamento: true, agenda: true }),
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

const { dataValidaDoConvite, hojeDoConvite, erroPrazoDoConvite, resumoPrazoDoConvite, ajudaPrazoDoConvite } = contexto;
test('prazo aceita apenas datas reais no formato exato', () => {
    for (const data of ['2026-02-30', '2026-2-02', '0000-01-01', '', '2026-13-01', 'abc', null]) assert.equal(dataValidaDoConvite(data), false);
    assert.equal(dataValidaDoConvite('2028-02-29'), true);
});
test('prazo pode ser hoje ou a data do evento e null limpa', () => {
    assert.equal(erroPrazoDoConvite(null, null, '2026-10-22'), null);
    assert.equal(erroPrazoDoConvite('2026-10-22', '2026-10-22', '2026-10-22'), null);
    assert.match(erroPrazoDoConvite('2026-10-21', null, '2026-10-22'), /anterior/);
    assert.match(erroPrazoDoConvite('2026-11-01', '2026-10-30', '2026-10-22'), /depois/);
    assert.match(erroPrazoDoConvite('inválida', null), /válida/);
});
test('hoje do convite usa UTC-3 e resumo não muda de dia por fuso', () => {
    assert.equal(hojeDoConvite(new Date('2026-10-23T02:59:59Z')), '2026-10-22');
    assert.equal(hojeDoConvite(new Date('2026-10-23T03:00:00Z')), '2026-10-23');
    assert.equal(resumoPrazoDoConvite('2026-11-10'), 'Respostas até 10/11');
    assert.equal(resumoPrazoDoConvite(null), 'Sem prazo');
});
test('ajuda do prazo explica o que acontece com e sem data', () => {
    assert.equal(ajudaPrazoDoConvite(null), 'Sem prazo: o link aceita respostas sempre.');
    assert.equal(ajudaPrazoDoConvite('2026-11-10'), 'O link para de aceitar respostas depois de 10/11.');
});
