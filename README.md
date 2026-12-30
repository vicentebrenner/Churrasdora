<div align="center">

<img src="Churrasdora/wwwroot/icon.svg" alt="" width="96">

# Churrasdora

**Calcula quanto comprar para o churrasco, monta a lista, chama os convidados e divide a conta.**

[**Abrir o site**](https://churrasdora.vicentebrenner.com/) · [**Google Play**](https://play.google.com/store/apps/details?id=com.churrasdora.app) · [English](README.en.md)

[![CI](https://github.com/vicentebrenner/Churrasdora/actions/workflows/ci.yml/badge.svg)](https://github.com/vicentebrenner/Churrasdora/actions/workflows/ci.yml)
[![Segurança](https://github.com/vicentebrenner/Churrasdora/actions/workflows/seguranca.yml/badge.svg)](https://github.com/vicentebrenner/Churrasdora/actions/workflows/seguranca.yml)

![C#](https://img.shields.io/badge/C%23-512BD4?style=flat&logo=csharp&logoColor=white)
![ASP.NET Core 10](https://img.shields.io/badge/ASP.NET_Core_10-512BD4?style=flat&logo=dotnet&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-336791?style=flat&logo=postgresql&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black)
![Capacitor](https://img.shields.io/badge/Capacitor-119EFF?style=flat&logo=capacitor&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat&logo=docker&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat&logo=cloudflare&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=flat&logo=githubactions&logoColor=white)

</div>

<img src="docs/screenshots/telas-1.webp" alt="Quatro telas no celular: início, lista de compras, convidados e divisão da conta">

O site está no ar e o app está na Google Play. Dá para fazer um cálculo sem criar conta.

## O que faz

- **Cálculo:** carnes, bebidas, petiscos e carvão por homem, mulher e criança, contando quem não bebe, quem não come carne, a duração e o calor.
- **Lista de compras:** preços atualizados todo dia e marcação que funciona sem internet.
- **Convidados:** um link para confirmar presença e dizer o que vai levar, sem precisar de conta.
- **Repetir:** refaz um churrasco antigo com as mesmas pessoas, itens e convidados.
- **Divisão da conta:** quem não bebe não paga a cerveja, com Pix, controle de quem pagou e escolha de quantas pessoas vão pagar.
- **Colaboração:** outras contas ajudam a organizar, com papéis diferentes.
- **Aprende com o uso:** o que sobrou ou faltou ajusta o próximo cálculo.
- **Android:** app com login do Google e lembretes.

<img src="docs/screenshots/telas-2.webp" alt="Mais quatro telas: novo churrasco, detalhes, histórico no tema escuro e histórico no tema claro">

## Destaques técnicos

- **Cálculo com regras de verdade.** Duração, calor, crianças, quem não bebe e itens parecidos que dividem a cota em vez de somar. [`CalculadoraService`](Churrasdora/Services/CalculadoraService.cs)
- **Preços reais.** Um serviço em segundo plano consulta três supermercados por dia e descarta valores fora da curva por IQR. [`ScraperSupermercadoService`](Churrasdora/Services/ScraperSupermercadoService.cs)
- **Permissão por papel.** Dono, co-organizador e ajudante, conferidos por um filtro antes de cada ação. [`AcessoChurrascoService`](Churrasdora/Services/AcessoChurrascoService.cs)
- **Concorrência.** `pg_advisory_xact_lock` onde contar e inserir precisam acontecer juntos. [`ResultadoRepository`](Churrasdora/Business/Repositorio/ResultadoRepository.cs)
- **Lista que funciona sem internet.** Service worker e fila que sincroniza quando a conexão volta. [`offline.js`](Churrasdora/wwwroot/src/offline.js)
- **Segurança.** Sessão revogada ao trocar a senha, segundo fator no painel, recusa de senha vazada, CSP e limite por IP. [Detalhes](docs/architecture.md#segurança)
- **CI a cada push.** Compila, roda os testes do servidor e do front e procura segredos e dependências vulneráveis.

## Arquitetura

```mermaid
flowchart LR
  U[Navegador ou app Android] --> CF[Cloudflare]
  CF --> API[Render<br/>ASP.NET Core<br/>API + site]
  API --> DB[(PostgreSQL)]
  API -->|preços, todo dia| SM[Supermercados]
```

## Banco de dados

PostgreSQL com EF Core. Cada linha de `Resultados` é um churrasco.

```mermaid
erDiagram
  direction LR
  AspNetUsers ||--o{ Resultados : "organiza"
  Resultados ||--|| Configuracoes : "itens escolhidos"
  Resultados ||--|| Convidados : "contagem de pessoas"
  Resultados ||--o{ ItensCompra : "lista de compras"
  Resultados ||--o{ ConvidadosNomeados : "convidados por nome"
  Resultados ||--o{ ConvidadosPendentes : "respostas do link"
  Resultados ||--o{ ColaboradoresChurrasco : "quem ajuda"
```

Colunas, índices e as outras tabelas: [docs/database.md](docs/database.md).

## Documentação

| Documento | O que tem |
|---|---|
| [Arquitetura e segurança](docs/architecture.md) | caminho de uma requisição, pastas e decisões |
| [Banco de dados](docs/database.md) | diagramas com as colunas principais e regras garantidas pelo banco |
| [Regras de cálculo](docs/calculation-rules.md) | consumo por pessoa, fórmulas, preços e divisão da conta |

## Rodar localmente

Precisa de Git e Docker. As migrations rodam sozinhas quando o servidor inicia. Troque as senhas de exemplo.

```bash
git clone https://github.com/vicentebrenner/Churrasdora.git
cd Churrasdora/Churrasdora
docker network create churrasdora
docker run -d --name churrasdora-db --network churrasdora -e POSTGRES_PASSWORD=troque-esta-senha -e POSTGRES_DB=churrasdora postgres:17
docker build -t churrasdora .
docker run --rm --name churrasdora --network churrasdora -p 8080:8080 \
  -e "ConnectionStrings__DefaultConnection=Host=churrasdora-db;Database=churrasdora;Username=postgres;Password=troque-esta-senha" \
  -e "Jwt__Key=troque-por-uma-chave-com-32-caracteres-ou-mais" \
  -e "SuperAdmin__Email=admin@example.com" \
  -e "SuperAdmin__Password=troque-esta-senha" \
  churrasdora
```

Abra http://localhost:8080/churrasdora/. E-mail, login com Google, Turnstile e Sentry são opcionais.

Para mexer no site, edite `wwwroot/src/`, gere os arquivos e rode os testes (Node.js 22):

```bash
npm ci
npm run build:js
npm test
```

## Autores

Feito por [Vicente Brenner](https://github.com/vicentebrenner). Os colegas Murilo Silva, Isabela e Jean participaram da primeira versão.
