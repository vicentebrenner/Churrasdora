// Os mesmos casos rodam no servidor (Churrasdora.Tests/DivisaoTests.cs): os dois motores têm de dar o mesmo valor.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = {};
vm.createContext(contexto);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'wwwroot', 'src', 'divisao.js'), 'utf8'), contexto);
const { calcularDivisao, valorDoConvidado } = vm.runInContext('({ calcularDivisao, valorDoConvidado })', contexto);
const casos = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'Churrasdora.Tests', 'divisao-casos.json'), 'utf8'));

casos.forEach(caso => test(`divisão igual à do servidor: ${caso.nome}`, () => {
    const churras = { cobrarCriancas: caso.cobrarCriancas, pagantesManual: caso.pagantesManual, convidados: caso.convidados, listaDeCompras: caso.itens };
    const divisao = calcularDivisao(churras, caso.nomeados);
    caso.nomeados.forEach((pessoa, i) => {
        const obtido = valorDoConvidado(divisao, pessoa, churras);
        for (const [campo, esperado] of Object.entries(caso.esperado[i])) {
            if (esperado === null) assert.equal(obtido[campo], null);
            else assert.ok(Math.abs(obtido[campo] - esperado) < 1e-6, `${campo}: ${obtido[campo]} != ${esperado}`);
        }
    });
}));
