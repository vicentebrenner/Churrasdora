// Testes das funções puras do Pix (wwwroot/src/pix.js): chave, BR Code (copia e cola / QR), valor digitado e temas do cartão.
// Rodar com `npm test` (Node 18+, sem dependência nenhuma).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function carregarPix(nomeDaConta = 'Vicente') {
    const contexto = {
        window: {},
        document: { getElementById: () => null },
        navigator: {},
        localStorage: { getItem: chave => (chave === 'churras_name' ? nomeDaConta : null), setItem() {}, removeItem() {} },
        console
    };
    vm.createContext(contexto);
    ['pixbr.js', 'pix.js'].forEach(arquivo => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', arquivo), 'utf8'), contexto));
    return vm.runInContext(`({ normalizarChavePix, formatarChavePix, crc16Pix, nomeParaPix, gerarPixCopiaECola, lerValorQr, temaQrPorId, TEMAS_QR, personalizacaoQr })`, contexto);
}

const pix = carregarPix();

// Lê um BR Code como lista de { id, valor }, conferindo que cada tamanho declarado bate com o conteúdo.
function lerTlv(texto) {
    const campos = [];
    let i = 0;
    while (i < texto.length) {
        const id = texto.slice(i, i + 2);
        const tamanho = Number(texto.slice(i + 2, i + 4));
        assert.ok(Number.isInteger(tamanho), `tamanho inválido no campo ${id}`);
        const valor = texto.slice(i + 4, i + 4 + tamanho);
        assert.equal(valor.length, tamanho, `campo ${id} cortado`);
        campos.push({ id, valor });
        i += 4 + tamanho;
    }
    return campos;
}

test('CRC16 do Pix bate com o vetor de referência', () => {
    assert.equal(pix.crc16Pix('123456789'), '29B1');
});

test('chave Pix: CPF, CNPJ, telefone, e-mail e chave aleatória válidos', () => {
    assert.deepEqual(plain(pix.normalizarChavePix('529.982.247-25')), { chave: '52998224725', tipo: 'cpf' });
    assert.deepEqual(plain(pix.normalizarChavePix('52998224725')), { chave: '52998224725', tipo: 'cpf' });
    assert.deepEqual(plain(pix.normalizarChavePix('11.222.333/0001-81')), { chave: '11222333000181', tipo: 'cnpj' });
    assert.deepEqual(plain(pix.normalizarChavePix('(11) 91234-5678')), { chave: '+5511912345678', tipo: 'telefone' });
    assert.deepEqual(plain(pix.normalizarChavePix('  Fulano@Exemplo.COM ')), { chave: 'fulano@exemplo.com', tipo: 'email' });
    assert.deepEqual(plain(pix.normalizarChavePix('123E4567-E89B-12D3-A456-426614174000')), { chave: '123e4567-e89b-12d3-a456-426614174000', tipo: 'aleatoria' });
});

test('chave Pix: valores inválidos são recusados', () => {
    ['529.982.247-26', '111.111.111-11', '11.222.333/0001-82', '123', 'sem-arroba', 'abc def', '00000000000'].forEach(texto => {
        const resultado = pix.normalizarChavePix(texto);
        assert.ok(resultado.erro, `deveria recusar "${texto}"`);
    });
    assert.ok(pix.normalizarChavePix('').vazio);
});

test('formatarChavePix mostra CPF, CNPJ e telefone com máscara', () => {
    assert.equal(pix.formatarChavePix('52998224725', 'cpf'), '529.982.247-25');
    assert.equal(pix.formatarChavePix('11222333000181', 'cnpj'), '11.222.333/0001-81');
    assert.equal(pix.formatarChavePix('+5511912345678', 'telefone'), '+55 (11) 91234-5678');
    assert.equal(pix.formatarChavePix('a@b.co', 'email'), 'a@b.co');
});

test('nomeParaPix: sem acento, maiúsculo, só letras e números, até 25 caracteres', () => {
    assert.equal(pix.nomeParaPix('João da Silva-Ávila'), 'JOAO DA SILVAAVILA');
    assert.equal(pix.nomeParaPix('Nome Muito Muito Muito Longo Mesmo'), 'NOME MUITO MUITO MUITO LO');
    assert.equal(pix.nomeParaPix(''), 'CHURRASDORA');
    assert.equal(pix.nomeParaPix('!!!'), 'CHURRASDORA');
});

test('copia e cola: estrutura, ordem dos campos e CRC corretos (sem valor)', () => {
    const codigo = pix.gerarPixCopiaECola({ chave: 'fulano@exemplo.com', valor: 0 });
    const campos = lerTlv(codigo);
    assert.deepEqual(campos.map(c => c.id), ['00', '01', '26', '52', '53', '58', '59', '60', '62', '63']);
    assert.equal(campos[0].valor, '01');
    assert.equal(campos[1].valor, '11');
    assert.equal(campos.find(c => c.id === '58').valor, 'BR');
    assert.equal(campos.find(c => c.id === '59').valor, 'VICENTE');
    assert.deepEqual(lerTlv(campos.find(c => c.id === '26').valor), [{ id: '00', valor: 'br.gov.bcb.pix' }, { id: '01', valor: 'fulano@exemplo.com' }]);
    assert.equal(codigo.slice(-4), pix.crc16Pix(codigo.slice(0, -4)));
});

test('copia e cola: o valor entra no campo 54, antes do país, e o CRC continua certo', () => {
    const codigo = pix.gerarPixCopiaECola({ chave: '52998224725', valor: 100.5 });
    const campos = lerTlv(codigo);
    assert.deepEqual(campos.map(c => c.id), ['00', '01', '26', '52', '53', '54', '58', '59', '60', '62', '63']);
    assert.equal(campos.find(c => c.id === '54').valor, '100.50');
    assert.equal(codigo.slice(-4), pix.crc16Pix(codigo.slice(0, -4)));
});

test('copia e cola: o nome editado no cartão nunca muda o código (usa o nome da conta)', () => {
    const outra = carregarPix('Outra Pessoa');
    assert.equal(lerTlv(outra.gerarPixCopiaECola({ chave: 'a@b.co', valor: 0 })).find(c => c.id === '59').valor, 'OUTRA PESSOA');
});

test('lerValorQr aceita formatos comuns e recusa o resto', () => {
    const v = texto => plain(pix.lerValorQr(texto));
    assert.deepEqual(v(''), { vazio: true });
    assert.deepEqual(v('   '), { vazio: true });
    assert.deepEqual(v('100'), { valor: 100 });
    assert.deepEqual(v('100,5'), { valor: 100.5 });
    assert.deepEqual(v('1.234,56'), { valor: 1234.56 });
    assert.deepEqual(v('100.50'), { valor: 100.5 });
    assert.deepEqual(v('R$ 12,30'), { valor: 12.3 });
    assert.deepEqual(v('0,01'), { valor: 0.01 });
    assert.deepEqual(v('999999,99'), { valor: 999999.99 });
    ['0', '0,00', 'abc', '1,234', '10,5,5', '1000000', '-5', '1e3', '12,'].forEach(texto => {
        assert.ok(v(texto).erro, `deveria recusar "${texto}"`);
    });
});

test('temas do cartão: ids e nomes únicos, cores válidas e id desconhecido cai no branco', () => {
    const temas = pix.TEMAS_QR;
    assert.equal(new Set(temas.map(t => t.id)).size, temas.length);
    assert.equal(new Set(temas.map(t => t.nome)).size, temas.length);
    temas.forEach(t => {
        assert.match(t.nome, /^\p{Lu}/u, `nome "${t.nome}" deve começar com maiúscula`);
        assert.ok(t.cores.length >= 1 && t.cores.every(c => /^#[0-9a-fA-F]{6}$/.test(c)), `cores inválidas em ${t.id}`);
        assert.match(t.texto, /^#[0-9a-fA-F]{6}$/);
    });
    assert.equal(pix.temaQrPorId('nao-existe').id, 'branco');
    assert.equal(pix.temaQrPorId('<script>').id, 'branco');
    assert.equal(pix.temaQrPorId(undefined).id, 'branco');
});

function plain(objeto) {
    return JSON.parse(JSON.stringify(objeto));
}

test('copia e cola: o nome do recebedor pode vir de fora (página do convidado) e o CRC continua certo', () => {
    const codigo = pix.gerarPixCopiaECola({ chave: 'maria@exemplo.com', valor: 12.5, nome: 'Maria Sousa' });
    assert.ok(codigo.includes('5911MARIA SOUSA'));
    assert.ok(codigo.includes('540512.50'));
    assert.equal(codigo.slice(-4), pix.crc16Pix(codigo.slice(0, -4)));
});
