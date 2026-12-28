const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const fonte = fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'c2lmbbva.js'), 'utf8').replace(/\r\n/g, '\n');
const extrair = nome => fonte.match(new RegExp(`function ${nome}\\([\\s\\S]*?\\n}\\n`))[0];
const contemBusca = new Function(`${extrair('normalizarBusca')}${extrair('contemBusca')}return contemBusca;`)();

test('busca do painel ignora acento e maiúscula', () => {
    assert.ok(contemBusca('pao', 'Pão de Alho (pacote)'));
    assert.ok(contemBusca('LINGUIÇA', 'Linguica Toscana'));
    assert.ok(!contemBusca('picanha', 'Pão de Alho'));
});

test('busca do painel acha palavras fora de ordem e em campos diferentes', () => {
    assert.ok(contemBusca('alho pao', 'Pão de Alho'));
    assert.ok(contemBusca('ana preço', 'Ana', 'Editou preço'));
    assert.ok(!contemBusca('alho queijo', 'Pão de Alho'));
});

test('busca vazia mostra tudo, mesmo com campo nulo', () => {
    assert.ok(contemBusca('', null, undefined));
});

const { usuarioNoFiltro, ordenarUsuarios } = new Function(
    `const DIA_MS = 86400000;${extrair('usuarioNoFiltro')}${extrair('ordenarUsuarios')}return { usuarioNoFiltro, ordenarUsuarios };`)();
const agora = new Date(2026, 11, 28, 15);
const haDias = dias => new Date(agora - dias * 86400000).toISOString();
const usuario = (nome, cadastro, acesso, totalChurrascos = 0, online = false) =>
    ({ nome, dataCriacao: haDias(cadastro), ultimaAtividade: acesso === null ? null : haDias(acesso), totalChurrascos, online });

test('filtro de cadastro separa hoje, 7 e 30 dias', () => {
    const passa = (dias, filtro) => usuarioNoFiltro(usuario('Ana', dias, null), filtro, '', agora);
    assert.ok(passa(0.1, 'hoje'));
    assert.ok(!passa(0.9, 'hoje'));
    assert.ok(passa(6, '7') && !passa(8, '7'));
    assert.ok(passa(29, '30') && !passa(31, '30'));
    assert.ok(passa(400, ''));
});

test('filtro de situação e combinação com o cadastro', () => {
    const passa = (u, situacao, cadastro = '') => usuarioNoFiltro(u, cadastro, situacao, agora);
    assert.ok(passa(usuario('Ana', 2, 1), 'sem-churrasco', '7'));
    assert.ok(!passa(usuario('Ana', 20, 1), 'sem-churrasco', '7'));
    assert.ok(passa(usuario('Ana', 2, 1, 3), 'com-churrasco'));
    assert.ok(passa(usuario('Ana', 90, 0, 0, true), 'online'));
    assert.ok(passa(usuario('Ana', 90, 31), 'inativo'));
    assert.ok(!passa(usuario('Ana', 90, 5), 'inativo'));
    assert.ok(!passa(usuario('Ana', 5, null), 'inativo'));
    assert.ok(passa(usuario('Ana', 90, null), 'inativo'));
});

test('ordenação de usuários', () => {
    const lista = [usuario('Bia', 10, 1, 5), usuario('Ana', 30, null, 2), usuario('Caio', 1, 3, 2)];
    const nomes = ordem => ordenarUsuarios(lista, ordem).map(u => u.nome).join();
    assert.equal(nomes('recentes'), 'Caio,Bia,Ana');
    assert.equal(nomes('acesso'), 'Bia,Caio,Ana');
    assert.equal(nomes('churrascos'), 'Bia,Ana,Caio');
    assert.equal(nomes('nome'), 'Ana,Bia,Caio');
});
