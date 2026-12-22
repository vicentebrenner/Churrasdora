# Churrasdora

[![CI](https://github.com/vicentebrenner/Churrasdora/actions/workflows/ci.yml/badge.svg)](https://github.com/vicentebrenner/Churrasdora/actions/workflows/ci.yml)
[![Segurança](https://github.com/vicentebrenner/Churrasdora/actions/workflows/seguranca.yml/badge.svg)](https://github.com/vicentebrenner/Churrasdora/actions/workflows/seguranca.yml)

App para planejar churrasco: calcula quanto comprar, monta a lista de compras, chama os convidados e divide a conta.

No ar em [churrasdora.vicentebrenner.com](https://churrasdora.vicentebrenner.com/) e na [Google Play](https://play.google.com/store/apps/details?id=com.churrasdora.app). O cálculo funciona sem criar conta. [English](README.en.md)

<p>
  <img src="Churrasdora/mobile/publicar-play/capturas-celular/01-inicio.png" alt="Tela inicial" width="200">
  <img src="Churrasdora/mobile/publicar-play/capturas-celular/04-lista-de-compras.png" alt="Lista de compras" width="200">
  <img src="Churrasdora/mobile/publicar-play/capturas-celular/05-convidados.png" alt="Convidados" width="200">
  <img src="Churrasdora/mobile/publicar-play/capturas-celular/06-divisao.png" alt="Divisão da conta" width="200">
</p>

## O que faz

- **Cálculo:** carnes, bebidas, petiscos e carvão por homem, mulher e criança, contando quem não bebe, quem não come carne, a duração e o calor.
- **Lista de compras:** preços atualizados todo dia e marcação que funciona sem internet.
- **Convidados:** um link para confirmar presença e dizer o que vai levar, sem precisar de conta.
- **Divisão da conta:** quem não bebe não paga a cerveja, com Pix e controle de quem pagou.
- **Colaboração:** outras contas ajudam a organizar, com papéis diferentes.
- **Aprende com o uso:** o que sobrou ou faltou ajusta o próximo cálculo.
- **Android:** app com login do Google e lembretes.

## Arquitetura

```mermaid
flowchart LR
  U[Navegador ou app Android] --> CF[Cloudflare]
  CF --> API[Render<br/>ASP.NET Core<br/>API + site]
  API --> DB[(PostgreSQL)]
  API -->|preços, todo dia| SM[Supermercados]
```

## Stack

C# e ASP.NET Core 10 · EF Core · PostgreSQL · Identity e JWT · JavaScript puro · Capacitor (Android) · Docker · Render · Supabase · Cloudflare Workers · Sentry · GitHub Actions, Dependabot e Gitleaks

## Documentação

[Arquitetura e segurança](docs/architecture.md) · [Banco de dados](docs/database.md) · [Regras de cálculo](docs/calculation-rules.md)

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
