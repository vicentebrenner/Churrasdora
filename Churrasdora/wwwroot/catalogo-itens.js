const EnumBovino = ["Picanha", "Costela", "Fraldinha", "Alcatra", "Contra Filé", "Maminha", "Vazio", "Entrecot", "Chuleta", "Cupim", "Filé Mignon", "Matambre", "Coxão Mole", "Coxão Duro", "Patinho", "Bife Ancho", "Bife Chorizo", "Peixinho", "Lagarto", "Língua Bovina", "Paleta Bovina"];
const EnumSuino = ["Costelinha", "Lombo", "Pernil", "Barriga", "Picanha Suína", "Copa Lombo", "Filé Mignon Suíno", "Bisteca Suína", "Panceta", "Joelho Suíno", "Toucinho", "Leitão", "Papada Suína", "Paleta Suína"];
const EnumFrango = ["Coxa", "Sobrecoxa", "Asa", "Peito", "Tulipa", "Coxinha da Asa", "Filé de Peito", "Frango Inteiro", "Sassami", "Frango a Passarinho", "Filé de Coxa", "Meio da Asa", "Peito com Osso"];
const EnumCordeiro = ["Costela de Cordeiro", "Pernil de Cordeiro", "Paleta de Cordeiro", "Carré de Cordeiro"];

// Cada índice aqui é o ÍNDICE ORIGINAL do array Enum* (== ordinal do enum C#) -- só a ordem de
// exibição muda. Nunca reordenar os arrays Enum* diretamente, ou o valor salvo no banco desalinha.
const OrdemExibicaoBovino = [0, 3, 1, 2, 20, 5, 4, 9, 8, 10, 7, 12, 13, 14, 6, 15, 16, 11, 17, 18];
const OrdemExibicaoSuino = [0, 4, 2, 13, 7, 1, 3, 8, 5, 6, 9, 11];
const OrdemExibicaoFrango = [0, 1, 2, 3, 7, 9, 4, 5, 6, 11, 10, 12];
const EnumPetisco = ["Pão de Alho", "Coraçãozinho", "Salsichão", "Linguiça", "Farofa", "Pão", "Queijo Coalho", "Maionese", "Vinagrete", "Batata Assada", "Abacaxi Assado", "Sal Grosso", "Arroz", "Linguiça Calabresa", "Linguiça Toscana", "Linguiça Suína", "Linguiça Cuiabana", "Pão de Queijo", "Milho Assado", "Torresmo", "Mandioca", "Provolone", "Coxinha", "Banana Assada", "Kibe", "Bolinho de Aipim", "Pimenta Biquinho", "Alho Frito", "Bacon", "Batata Frita", "Anéis de Cebola", "Polenta Frita", "Cebola Assada", "Pimentão Assado", "Croquete", "Bolinho de Queijo", "Bolinho de Bacalhau", "Maionese de Batata"];
const EnumBebida = ["Cerveja", "Água", "Refrigerante", "Suco", "Vinho", "Água de Coco", "Isotônico", "Energético", "Cerveja Sem Álcool", "Chá Gelado", "Ice", "Água com Gás", "Chopp", "Beats"];
const OrdemExibicaoBebida = [0, 12, 8, 10, 13, 1, 11, 5, 2, 9, 3, 4, 6, 7];
const EnumOutros = ["Gelo", "Copo Descartável", "Prato Descartável", "Guardanapo", "Papel Alumínio", "Palito de Churrasco", "Álcool", "Fósforo/Isqueiro", "Saco de Lixo", "Toalha de Papel", "Garfo Descartável", "Faca Descartável"];
const EnumMolho = ["Molho Barbecue", "Molho Chimichurri", "Vinagrete", "Maionese", "Molho de Alho", "Molho de Pimenta", "Ketchup", "Mostarda", "Maionese Verde", "Mostarda e Mel"];
const OrdemExibicaoMolho = [2, 0, 1, 3, 8, 6, 7, 9, 4, 5];
const EnumTempero = ["Sal Grosso", "Pimenta do Reino", "Pimenta Biquinho", "Alho Frito", "Páprica", "Alecrim", "Orégano", "Cominho", "Alho Picado", "Tempero Pronto para Carne", "Molho Inglês", "Limão", "Tempero Verde", "Sal de Parrilla", "Azeite de Oliva"];
const OrdemExibicaoTempero = [0, 13, 8, 3, 11, 14, 1, 2, 9, 12, 10, 4, 5, 6];

const OrdemExibicaoPetisco = [0, 3, 13, 14, 16, 15, 1, 2, 6, 21, 19, 28, 4, 12, 9, 29, 20, 10, 23, 18, 32, 30, 33, 31, 22, 24, 34, 25, 35, 17, 5, 37];

// Descreve cada categoria selecionável (usado pelos combos no app e no painel admin).
// "prefixo" é o name dos checkboxes do formulário (chk_<prefixo>); "campo" é a chave no JSON da API.
const CATALOGO_COMBO = [
    { campo: 'cortesBovinos', prefixo: 'bovino', titulo: 'Cortes Bovinos', nomes: EnumBovino, ordem: OrdemExibicaoBovino },
    { campo: 'cortesSuinos', prefixo: 'suino', titulo: 'Cortes Suínos', nomes: EnumSuino, ordem: OrdemExibicaoSuino },
    { campo: 'cortesFrango', prefixo: 'frango', titulo: 'Frango', nomes: EnumFrango, ordem: OrdemExibicaoFrango },
    { campo: 'cortesCordeiro', prefixo: 'cordeiro', titulo: 'Cordeiro', nomes: EnumCordeiro },
    { campo: 'petiscos', prefixo: 'petisco', titulo: 'Petiscos &amp; Acompanhamentos', nomes: EnumPetisco, ordem: OrdemExibicaoPetisco },
    { campo: 'molhos', prefixo: 'molho', titulo: 'Molhos', nomes: EnumMolho, ordem: OrdemExibicaoMolho },
    { campo: 'temperos', prefixo: 'tempero', titulo: 'Temperos', nomes: EnumTempero, ordem: OrdemExibicaoTempero },
    { campo: 'bebidas', prefixo: 'bebida', titulo: 'Bebidas', nomes: EnumBebida, ordem: OrdemExibicaoBebida },
    { campo: 'itensExtras', prefixo: 'outros', titulo: 'Itens Extras', nomes: EnumOutros }
];

function escaparTexto(texto) {
    return String(texto ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// "produtos" são os cadastrados pelo admin (opcional): ganham um grupo "Outros produtos" no fim.
function htmlSeletorCombo(selecao, produtos) {
    const sel = selecao || {};
    const grupos = CATALOGO_COMBO.map(g => {
        const marcados = new Set(sel[g.campo] || []);
        const indices = g.ordem || g.nomes.map((_, i) => i);
        const itens = indices.map(i => `<label class="combo-sel-item"><input type="checkbox" data-campo="${g.campo}" value="${i}"${marcados.has(i) ? ' checked' : ''}><span>${g.nomes[i].replace(/\//g, '/<wbr>')}</span></label>`).join('');
        return `<fieldset class="combo-sel-grupo"><legend>${g.titulo}</legend><div class="combo-sel-grid">${itens}</div></fieldset>`;
    }).join('');

    if (!produtos || produtos.length === 0) return grupos;
    const marcadosProdutos = new Set(sel.produtosGenericos || []);
    const itensProdutos = produtos.map(p => `<label class="combo-sel-item"><input type="checkbox" data-campo="produtosGenericos" value="${escaparTexto(p.id)}"${marcadosProdutos.has(p.id) ? ' checked' : ''}><span>${escaparTexto(p.nome)}${p.ativo === false ? ' (desativado)' : ''}</span></label>`).join('');
    return grupos + `<fieldset class="combo-sel-grupo"><legend>Outros produtos</legend><div class="combo-sel-grid">${itensProdutos}</div></fieldset>`;
}

function lerSeletorCombo(raiz) {
    const resultado = {};
    CATALOGO_COMBO.forEach(g => { resultado[g.campo] = []; });
    // Só manda os produtos se o grupo apareceu na tela; sem ele o servidor mantém os que o combo já tem.
    if (raiz.querySelector('input[data-campo="produtosGenericos"]')) resultado.produtosGenericos = [];
    raiz.querySelectorAll('input[data-campo]:checked').forEach(cb => {
        resultado[cb.dataset.campo].push(cb.dataset.campo === 'produtosGenericos' ? cb.value : parseInt(cb.value, 10));
    });
    return resultado;
}
