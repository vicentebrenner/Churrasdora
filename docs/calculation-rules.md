# Regras de cálculo

Quem calcula a lista de compras é o servidor, em `CalculadoraService`. A divisão da conta roda no site (`wwwroot/src/divisao.js`) e, para a página do convidado, no servidor (`DivisaoPorcaoPublica`).

## Consumo por pessoa

| Item | Homem | Mulher | Criança |
|---|---|---|---|
| Carne | 500 g | 300 g | 200 g |
| Pão | 2 | 1 | 1 |
| Cerveja ou chopp | 700 ml | 700 ml | não conta |
| Vinho | 150 ml | 150 ml | não conta |
| Refrigerante | 600 ml | 600 ml | 600 ml |
| Água | 500 ml | 500 ml | 500 ml |

- Bebida alcoólica conta só os adultos que bebem.
- Quem bebe álcool conta 250 ml de água. No refrigerante conta 300 ml, se houver bebida alcoólica na lista.
- Cerveja sem álcool: 350 ml por adulto que não bebe. Criança nunca entra.
- Se já houver pão de alho, a quantidade de pão cai pela metade.
- Cada convidado pode ter porção pequena (0,75), média (1) ou grande (1,25).

## Fórmula da carne

**Total** = consumo por pessoa × parte que come carne × petiscos × histórico × margem × duração

| Fator | Regra |
|---|---|
| Petiscos | 0,9 com mais de 3 petiscos; senão 1 |
| Histórico | de 0,80 a 1,10, pelo que sobrou ou faltou |
| Margem | 1 + a margem escolhida (0 a 100%) |
| Duração | 1 em 4 h. Menos que isso: √(horas ÷ 4). Mais: 1 + 0,5 × log₂(horas ÷ 4) |

**Entre os tipos de carne**

- Com carne bovina: ela recebe o total. Frango e suíno somam 30% cada, e cordeiro 20%.
- Sem bovina: o total é dividido com pesos 0,7 (frango), 0,85 (suíno) e 0,75 (cordeiro).
- Dentro de cada tipo, os cortes dividem o peso por igual.
- Frango inteiro (1,8 kg) e leitão (7 kg) viram unidades inteiras.

## Itens parecidos dividem a cota

Quem escolhe dois itens parecidos come ou bebe um pouco de cada, então a quantidade não soma:

- **Tipo cerveja:** cerveja, chopp, ice e beats.
- **Tipo refrigerante:** refrigerante, chá gelado, água de coco e isotônico.
- **Linguiças:** 150 g por pessoa, divididos entre os tipos escolhidos.
- **Petiscos por peso:** até 200 g por pessoa somando todos, com teto de 150 g por item (60 g para provolone, bacon e torresmo).

## Outros ajustes

- **Calor:** bebidas +10% de 30 a 34 °C e +20% a partir de 35 °C.
- **Carvão:** 1 kg por kg de carne, ou 1,2 kg a partir de 10 kg de carne. Um saco de 3 kg se couber; senão, sacos de 5 kg.
- **Embalagens:** o que se compra fechado arredonda para cima.

## Aprendizado pelo histórico

Depois do evento, a pessoa marca o que sobrou ou faltou. O ajuste usa os 5 últimos churrascos respondidos, separado para carnes, bebidas e petiscos:

- precisa de pelo menos 2 respostas no grupo;
- diferença média menor que 5% é ignorada;
- "faltou" conta como 10% a mais;
- o ajuste fica entre −20% e +10%.

## Preços

- Um serviço busca os preços em três supermercados uma vez por dia.
- O produto só vale se o nome tiver todas as palavras da busca.
- Com até 3 preços, vale a média. Com mais, os valores fora de 1,5 × IQR são descartados e vale a mediana.
- Preço ajustado à mão no painel não é sobrescrito.
- Se a busca falhar, ficam os últimos preços salvos.

## Divisão da conta

- **Carne:** só entre quem paga e come carne.
- **Álcool:** só entre quem paga e bebe.
- **O resto:** entre todos que pagam. Criança paga só se o anfitrião quiser.
- **Porções:** quando alguém tem porção pequena ou grande, comida e bebida seguem esse peso.

Quando um convidado leva um item da lista:

| Modo | Efeito |
|---|---|
| Rachar | o valor vira crédito, e ele pode receber troco |
| Por conta dele | o item sai do total de todos |
| Sem troco | vira crédito, e o que passar da parte dele abate a dos outros |

No modo sem troco, a sobra de um muda a parte de todos, inclusive a dele. Por isso o cálculo se repete até o valor parar de mudar.

## Convite e papéis

```mermaid
stateDiagram-v2
  [*] --> Pendente: convidado responde pelo link
  Pendente --> Aprovado: anfitrião aprova
  Pendente --> Recusado: anfitrião recusa
  Aprovado --> [*]: entra na lista de convidados
```

Enquanto a resposta está pendente, o convidado pode corrigi-la. O prazo do convite vale até o fim do dia, no horário de Brasília.

| Ação | Ajudante | Co-organizador | Dono |
|---|:---:|:---:|:---:|
| Ver o churrasco e marcar compras | ✅ | ✅ | ✅ |
| Editar itens, convidados e divisão | | ✅ | ✅ |
| Convite, chave Pix, colaboradores e exclusão | | | ✅ |
