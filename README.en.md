<div align="center">

<img src="Churrasdora/wwwroot/icon.svg" alt="" width="96">

# Churrasdora

**Works out how much to buy for a barbecue, builds the shopping list, invites the guests and splits the bill.**

[**Open the website**](https://churrasdora.vicentebrenner.com/) · [**Google Play**](https://play.google.com/store/apps/details?id=com.churrasdora.app) · [Português](README.md)

[![CI](https://github.com/vicentebrenner/Churrasdora/actions/workflows/ci.yml/badge.svg)](https://github.com/vicentebrenner/Churrasdora/actions/workflows/ci.yml)
[![Security](https://github.com/vicentebrenner/Churrasdora/actions/workflows/seguranca.yml/badge.svg)](https://github.com/vicentebrenner/Churrasdora/actions/workflows/seguranca.yml)

![C#](https://img.shields.io/badge/C%23-512BD4?style=flat&logo=csharp&logoColor=white)
![ASP.NET Core 10](https://img.shields.io/badge/ASP.NET_Core_10-512BD4?style=flat&logo=dotnet&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-336791?style=flat&logo=postgresql&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black)
![Capacitor](https://img.shields.io/badge/Capacitor-119EFF?style=flat&logo=capacitor&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat&logo=docker&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat&logo=cloudflare&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?style=flat&logo=githubactions&logoColor=white)

</div>

<img src="docs/screenshots/telas-1.webp" alt="Four phone screens: home, shopping list, guests and bill split">

The website is live and the app is on Google Play, both in Portuguese. The calculator works without an account.

## Features

- **Calculator:** meat, drinks, snacks and charcoal per man, woman and child, counting who doesn't drink, who doesn't eat meat, duration and heat.
- **Shopping list:** prices updated daily and items that can be checked off offline.
- **Guests:** one link to confirm attendance and say what they will bring, no account needed.
- **Repeat:** plans a past barbecue again with the same people, items and guests.
- **Bill split:** people who don't drink don't pay for the beer, with Pix (Brazilian instant payment) payment tracking and a choice of how many people will pay.
- **Shared planning:** other accounts can help, with different roles.
- **Learns from use:** what was left over or ran out adjusts the next calculation.
- **Android:** app with Google sign-in and reminders.

<img src="docs/screenshots/telas-2.webp" alt="Four more screens: new barbecue, details, history in dark theme and history in light theme">

## Technical highlights

- **A calculator with real rules.** Duration, heat, children, non-drinkers, and similar items that share a quota instead of adding up. [`CalculadoraService`](Churrasdora/Services/CalculadoraService.cs)
- **Real prices.** A background service checks three supermarkets a day and drops outliers using the IQR. [`ScraperSupermercadoService`](Churrasdora/Services/ScraperSupermercadoService.cs)
- **Role-based access.** Owner, co-organizer and helper, checked by a filter before each action. [`AcessoChurrascoService`](Churrasdora/Services/AcessoChurrascoService.cs)
- **Concurrency.** `pg_advisory_xact_lock` where counting and inserting must happen together. [`ResultadoRepository`](Churrasdora/Business/Repositorio/ResultadoRepository.cs)
- **A list that works offline.** Service worker plus a queue that syncs when the connection returns. [`offline.js`](Churrasdora/wwwroot/src/offline.js)
- **Security.** Sessions revoked on password change, two-factor sign-in for the admin panel, leaked passwords rejected, CSP and per-IP limits. [Details](docs/architecture.md#segurança)
- **CI on every push.** Builds, runs backend and frontend tests and scans for secrets and vulnerable dependencies.

## Architecture

```mermaid
flowchart LR
  U[Browser or Android app] --> CF[Cloudflare]
  CF --> API[Render<br/>ASP.NET Core<br/>API + website]
  API --> DB[(PostgreSQL)]
  API -->|prices, daily| SM[Supermarkets]
```

## Database

PostgreSQL with EF Core. Each row in `Resultados` is a barbecue.

```mermaid
erDiagram
  direction LR
  AspNetUsers ||--o{ Resultados : "organizes"
  Resultados ||--|| Configuracoes : "chosen items"
  Resultados ||--|| Convidados : "head count"
  Resultados ||--o{ ItensCompra : "shopping list"
  Resultados ||--o{ ConvidadosNomeados : "named guests"
  Resultados ||--o{ ConvidadosPendentes : "link replies"
  Resultados ||--o{ ColaboradoresChurrasco : "helpers"
```

Columns, indexes and the other tables: [docs/database.md](docs/database.md).

## Documentation

In Portuguese, with diagrams.

| Document | Contents |
|---|---|
| [Architecture and security](docs/architecture.md) | request path, folders and decisions |
| [Database](docs/database.md) | diagrams with the main columns and rules enforced by the database |
| [Calculation rules](docs/calculation-rules.md) | amounts per person, formulas, prices and bill split |

## Run locally

You need Git and Docker. Migrations run on startup. Replace the sample passwords.

```bash
git clone https://github.com/vicentebrenner/Churrasdora.git
cd Churrasdora/Churrasdora
docker network create churrasdora
docker run -d --name churrasdora-db --network churrasdora -e POSTGRES_PASSWORD=change-this-password -e POSTGRES_DB=churrasdora postgres:17
docker build -t churrasdora .
docker run --rm --name churrasdora --network churrasdora -p 8080:8080 \
  -e "ConnectionStrings__DefaultConnection=Host=churrasdora-db;Database=churrasdora;Username=postgres;Password=change-this-password" \
  -e "Jwt__Key=change-this-to-a-key-with-32-or-more-characters" \
  -e "SuperAdmin__Email=admin@example.com" \
  -e "SuperAdmin__Password=change-this-password" \
  churrasdora
```

Open http://localhost:8080/churrasdora/. Email, Google sign-in, Turnstile and Sentry are optional.

To change the website, edit `wwwroot/src/`, generate the files and run the tests (Node.js 22):

```bash
npm ci
npm run build:js
npm test
```

## Authors

Built by [Vicente Brenner](https://github.com/vicentebrenner). Classmates Murilo Silva, Isabela and Jean contributed to the first version.
