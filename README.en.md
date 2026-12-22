# Churrasdora

[![CI](https://github.com/vicentebrenner/Churrasdora/actions/workflows/ci.yml/badge.svg)](https://github.com/vicentebrenner/Churrasdora/actions/workflows/ci.yml)
[![Security](https://github.com/vicentebrenner/Churrasdora/actions/workflows/seguranca.yml/badge.svg)](https://github.com/vicentebrenner/Churrasdora/actions/workflows/seguranca.yml)

Barbecue planning app: works out how much to buy, builds the shopping list, invites the guests and splits the bill.

Live at [churrasdora.vicentebrenner.com](https://churrasdora.vicentebrenner.com/) and on [Google Play](https://play.google.com/store/apps/details?id=com.churrasdora.app), in Portuguese. The calculator works without an account. [Português](README.md)

<p>
  <img src="Churrasdora/mobile/publicar-play/capturas-celular/01-inicio.png" alt="Home screen" width="200">
  <img src="Churrasdora/mobile/publicar-play/capturas-celular/04-lista-de-compras.png" alt="Shopping list" width="200">
  <img src="Churrasdora/mobile/publicar-play/capturas-celular/05-convidados.png" alt="Guests" width="200">
  <img src="Churrasdora/mobile/publicar-play/capturas-celular/06-divisao.png" alt="Bill split" width="200">
</p>

## Features

- **Calculator:** meat, drinks, snacks and charcoal per man, woman and child, counting who doesn't drink, who doesn't eat meat, duration and heat.
- **Shopping list:** prices updated daily and items that can be checked off offline.
- **Guests:** one link to confirm attendance and say what they will bring, no account needed.
- **Bill split:** people who don't drink don't pay for the beer, with Pix (Brazilian instant payment) and payment tracking.
- **Shared planning:** other accounts can help, with different roles.
- **Learns from use:** what was left over or ran out adjusts the next calculation.
- **Android:** app with Google sign-in and reminders.

## Architecture

```mermaid
flowchart LR
  U[Browser or Android app] --> CF[Cloudflare]
  CF --> API[Render<br/>ASP.NET Core<br/>API + website]
  API --> DB[(PostgreSQL)]
  API -->|prices, daily| SM[Supermarkets]
```

## Stack

C# and ASP.NET Core 10 · EF Core · PostgreSQL · Identity and JWT · vanilla JavaScript · Capacitor (Android) · Docker · Render · Supabase · Cloudflare Workers · Sentry · GitHub Actions, Dependabot and Gitleaks

## Documentation

In Portuguese, with diagrams: [Architecture and security](docs/architecture.md) · [Database](docs/database.md) · [Calculation rules](docs/calculation-rules.md)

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
