// Parte pura do Pix: validação da chave e "Pix copia e cola" (BR Code). Carregado pelo app (antes de pix.js) e pela página do convidado.

const ROTULO_TIPO_PIX = { cpf: 'CPF', cnpj: 'CNPJ', telefone: 'Telefone', email: 'E-mail', aleatoria: 'Chave aleatória' };
const MENSAGEM_PIX_INVALIDO = 'Chave Pix inválida. Use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória.';

function cpfValido(d) {
    if (/^(\d)\1+$/.test(d)) return false;
    for (let n = 9; n < 11; n++) {
        let soma = 0;
        for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
        const dv = (soma * 10 % 11) % 10;
        if (dv !== Number(d[n])) return false;
    }
    return true;
}

function cnpjValido(d) {
    if (/^(\d)\1+$/.test(d)) return false;
    const digito = pesos => {
        const soma = pesos.reduce((s, peso, i) => s + Number(d[i]) * peso, 0);
        const resto = soma % 11;
        return resto < 2 ? 0 : 11 - resto;
    };
    return digito([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && digito([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
}

function telefonePix(digitos) {
    if (digitos.length === 13 && digitos.startsWith('55')) digitos = digitos.slice(2);
    if (digitos.length !== 11 || digitos[0] === '0' || digitos[2] !== '9') return null;
    return `+55${digitos}`;
}

// Mesma regra do servidor (ChavePixValidacao): telefone sai como +55DDDNUMERO, CPF/CNPJ só com dígitos.
function normalizarChavePix(texto) {
    const bruto = (texto || '').trim();
    if (!bruto) return { vazio: true };
    const invalida = { erro: MENSAGEM_PIX_INVALIDO };
    if (bruto.length > 100) return invalida;

    const minusculo = bruto.toLowerCase();
    if (minusculo.includes('@')) {
        const email = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
        return minusculo.length <= 77 && email.test(minusculo) ? { chave: minusculo, tipo: 'email' } : invalida;
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(minusculo)) return { chave: minusculo, tipo: 'aleatoria' };
    if (!/^[\d\s().\-/+]+$/.test(bruto)) return invalida;

    const digitos = bruto.replace(/\D/g, '');
    if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(bruto)) return cpfValido(digitos) ? { chave: digitos, tipo: 'cpf' } : invalida;
    if (/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(bruto)) return cnpjValido(digitos) ? { chave: digitos, tipo: 'cnpj' } : invalida;
    const telefone = telefonePix(digitos);
    if ((bruto.startsWith('+') || bruto.includes('(')) && telefone) return { chave: telefone, tipo: 'telefone' };
    if (digitos.length === 11 && cpfValido(digitos)) return { chave: digitos, tipo: 'cpf' };
    if (digitos.length === 14 && cnpjValido(digitos)) return { chave: digitos, tipo: 'cnpj' };
    return telefone ? { chave: telefone, tipo: 'telefone' } : invalida;
}

function formatarChavePix(chave, tipo) {
    if (tipo === 'cpf') return chave.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
    if (tipo === 'cnpj') return chave.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
    if (tipo === 'telefone') return chave.replace(/^\+55(\d{2})(\d{5})(\d{4})$/, '+55 ($1) $2-$3');
    return chave;
}

function campoEmv(id, valor) {
    return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

function crc16Pix(texto) {
    let crc = 0xFFFF;
    for (let i = 0; i < texto.length; i++) {
        crc ^= texto.charCodeAt(i) << 8;
        for (let bit = 0; bit < 8; bit++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Nome do recebedor no Pix: sem acento, maiúsculo, só letras/números/espaço, até 25 caracteres.
function nomeParaPix(nome) {
    const limpo = (nome || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, 25).trim();
    return limpo || 'CHURRASDORA';
}

// "Pix copia e cola" estático (BR Code); sem valor, quem paga digita o quanto.
function gerarPixCopiaECola({ chave, valor, nome }) {
    const conta = campoEmv('00', 'br.gov.bcb.pix') + campoEmv('01', chave);
    let payload = campoEmv('00', '01') + campoEmv('01', '11') + campoEmv('26', conta) + campoEmv('52', '0000') + campoEmv('53', '986');
    if (valor > 0) payload += campoEmv('54', valor.toFixed(2));
    payload += campoEmv('58', 'BR') + campoEmv('59', nomeParaPix(nome !== undefined ? nome : localStorage.getItem('churras_name'))) + campoEmv('60', 'BRASIL') + campoEmv('62', campoEmv('05', '***'));
    payload += '6304';
    return payload + crc16Pix(payload);
}
