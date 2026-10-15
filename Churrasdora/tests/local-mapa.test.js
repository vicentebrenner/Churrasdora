// Testes das regras puras do mapa do passo Evento (wwwroot/src/local-mapa.js). Rodar com `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = { console };
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'local-mapa.js'), 'utf8'), contexto);
const { consultaDeLugar, podeBuscarLugar, lugaresParaSugerir, campoAceitaEndereco, acaoDoBotaoDoMapa, consultaParaBuscar, textoDoLocal, LIMITE_LOCAL_EVENTO, LIMITE_SUGESTOES_MAPA } =
    vm.runInContext('({ consultaDeLugar, podeBuscarLugar, lugaresParaSugerir, campoAceitaEndereco, acaoDoBotaoDoMapa, consultaParaBuscar, textoDoLocal, LIMITE_LOCAL_EVENTO, LIMITE_SUGESTOES_MAPA })', contexto);

const puro = x => JSON.parse(JSON.stringify(x));
const lugar = (nome, latitude = -30.1, longitude = -51.2) => ({ nome, latitude, longitude });

test('consulta: tira espaços das pontas e junta os do meio', () => {
    assert.equal(consultaDeLugar('  Rua   das  Flores 10 '), 'Rua das Flores 10');
});

test('consulta: nulo, indefinido e só espaços viram texto vazio', () => {
    assert.equal(consultaDeLugar(null), '');
    assert.equal(consultaDeLugar(undefined), '');
    assert.equal(consultaDeLugar('   '), '');
});

test('buscar: precisa de pelo menos 3 caracteres depois de arrumar o texto', () => {
    assert.equal(podeBuscarLugar('ab'), false);
    assert.equal(podeBuscarLugar('  ab  '), false);
    assert.equal(podeBuscarLugar('abc'), true);
    assert.equal(podeBuscarLugar('a   b'), true);
});

test('buscar: texto muito longo não vai para o servidor (limite de 120)', () => {
    assert.equal(podeBuscarLugar('a'.repeat(120)), true);
    assert.equal(podeBuscarLugar('a'.repeat(121)), false);
});

test('buscar: o mesmo texto da busca anterior não busca de novo', () => {
    assert.equal(podeBuscarLugar('Rua das Flores', 'Rua das Flores'), false);
    assert.equal(podeBuscarLugar('Rua das  Flores ', 'Rua das Flores'), false);
    assert.equal(podeBuscarLugar('Rua das Flores 10', 'Rua das Flores'), true);
});

test('sugestões: tira repetidas pelo nome e mantém a ordem', () => {
    const r = puro(lugaresParaSugerir([lugar('A'), lugar('B'), lugar('A'), lugar('C')]));
    assert.deepEqual(r.map(l => l.nome), ['A', 'B', 'C']);
});

test('sugestões: limita a quantidade mostrada', () => {
    const muitas = Array.from({ length: 12 }, (_, i) => lugar('Lugar ' + i));
    assert.equal(lugaresParaSugerir(muitas).length, LIMITE_SUGESTOES_MAPA);
    assert.equal(lugaresParaSugerir(muitas, 3).length, 3);
});

test('sugestões: ignora coordenadas fora do mundo (latitude acima de 90, longitude acima de 180)', () => {
    const r = puro(lugaresParaSugerir([lugar('Alto', 91, 10), lugar('Longe', 10, 181), lugar('Baixo', -91, 0), lugar('Borda', 90, 180), lugar('Origem', 0, 0)]));
    assert.deepEqual(r.map(l => l.nome), ['Borda', 'Origem']);
});

test('sugestões: nome que não é texto é ignorado e limite zero ou negativo não devolve nada', () => {
    assert.deepEqual(puro(lugaresParaSugerir([{ nome: 123, latitude: 1, longitude: 1 }, lugar('Ok')])).map(l => l.nome), ['Ok']);
    assert.equal(lugaresParaSugerir([lugar('A'), lugar('B')], 0).length, 0);
    assert.equal(lugaresParaSugerir([lugar('A'), lugar('B')], -1).length, 0);
});

test('consulta cortada: o nome longo de uma sugestão nunca passa de 120 para o servidor', () => {
    assert.equal(consultaParaBuscar('a'.repeat(160)).length, 120);
    assert.equal(consultaParaBuscar('  Rua   A  '), 'Rua A');
});

test('texto do local: o limite é 120, o mesmo do servidor', () => {
    assert.equal(LIMITE_LOCAL_EVENTO, 120);
});

test('texto do local: endereço longo do mapa é cortado em 120 e sem espaço sobrando no fim', () => {
    assert.equal(textoDoLocal('a'.repeat(160)).length, 120);
    assert.equal(textoDoLocal('a'.repeat(119) + ' ' + 'b'.repeat(40)), 'a'.repeat(119));
});

test('texto do local: o que já cabe fica igual (inclusive espaços do meio) e vazio continua vazio', () => {
    assert.equal(textoDoLocal('Rua  A, 10'), 'Rua  A, 10');
    assert.equal(textoDoLocal('a'.repeat(120)), 'a'.repeat(120));
    assert.equal(textoDoLocal(''), '');
    assert.equal(textoDoLocal(null), '');
    assert.equal(textoDoLocal(undefined), '');
});

test('texto do local: não corta no meio de um emoji (par substituto)', () => {
    const cortado = textoDoLocal('a'.repeat(119) + '🔥' + 'b');
    assert.equal(cortado, 'a'.repeat(119));
    assert.ok(cortado.length <= 120);
});

test('sugestões: ignora o que não tem nome ou ponto válido', () => {
    const r = puro(lugaresParaSugerir([lugar(''), lugar('Sem ponto', null, 1), lugar('Texto', 'x', 'y'), lugar('Bom'), null, undefined, { nome: 'Faltando' }]));
    assert.deepEqual(r.map(l => l.nome), ['Bom']);
});

test('sugestões: lista ausente ou vazia devolve lista vazia', () => {
    assert.deepEqual(puro(lugaresParaSugerir(null)), []);
    assert.deepEqual(puro(lugaresParaSugerir(undefined)), []);
    assert.deepEqual(puro(lugaresParaSugerir([])), []);
});

test('endereço do mapa: pode entrar no campo vazio', () => {
    assert.equal(campoAceitaEndereco('', null), true);
    assert.equal(campoAceitaEndereco('   ', 'Rua A'), true);
});

test('endereço do mapa: pode trocar o endereço que o próprio mapa colocou', () => {
    assert.equal(campoAceitaEndereco('Rua A, 10', 'Rua A, 10'), true);
    assert.equal(campoAceitaEndereco('  Rua A, 10 ', 'Rua A, 10'), true);
});

test('endereço do mapa: nunca troca o que a pessoa escreveu', () => {
    assert.equal(campoAceitaEndereco('Casa do Zé', null), false);
    assert.equal(campoAceitaEndereco('Casa do Zé', 'Rua A, 10'), false);
    assert.equal(campoAceitaEndereco('Rua A, 10 apto 3', 'Rua A, 10'), false);
});

test('botão do mapa sem pino: usar minha localização', () => {
    assert.deepEqual(puro(acaoDoBotaoDoMapa(false)), { acao: 'localizar', icone: 'my_location', texto: 'Usar minha localização' });
});

test('botão do mapa com pino (de qualquer origem): tirar o pino', () => {
    assert.deepEqual(puro(acaoDoBotaoDoMapa(true)), { acao: 'tirar', icone: 'location_off', texto: 'Tirar pino' });
});

test('botão do mapa: valor nulo ou indefinido conta como sem pino', () => {
    assert.equal(acaoDoBotaoDoMapa(null).acao, 'localizar');
    assert.equal(acaoDoBotaoDoMapa(undefined).acao, 'localizar');
});
