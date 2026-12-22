# 🔥 Churrasdora

🇧🇷 App para planejar churrasco: calcula quanto comprar, monta a lista de compras, chama os convidados e divide a conta.

🇺🇸 Barbecue planning app: works out how much to buy, builds the shopping list, invites the guests and splits the bill.

[**Site / Website**](https://churrasdora.vicentebrenner.com/) · [**Google Play**](https://play.google.com/store/apps/details?id=com.churrasdora.app)

| Início / Home | Lista / Shopping list | Convidados / Guests | Divisão / Bill split |
|:---:|:---:|:---:|:---:|
| <img src="Churrasdora/mobile/publicar-play/capturas-celular/01-inicio.png" width="200" alt="Tela inicial"> | <img src="Churrasdora/mobile/publicar-play/capturas-celular/04-lista-de-compras.png" width="200" alt="Lista de compras"> | <img src="Churrasdora/mobile/publicar-play/capturas-celular/05-convidados.png" width="200" alt="Convidados"> | <img src="Churrasdora/mobile/publicar-play/capturas-celular/06-divisao.png" width="200" alt="Divisão da conta"> |

## ✨ O que faz / Features

| 🇧🇷 | 🇺🇸 |
|---|---|
| Calcula carnes, petiscos, bebidas, acompanhamentos e carvão por homem, mulher e criança, contando quem não bebe e quem não come carne | Works out meat, snacks, drinks, sides and charcoal per man, woman and child, counting who doesn't drink or eat meat |
| Cardápios prontos, combos próprios e sugestão pelo orçamento | Ready-made menus, custom combos and suggestions by budget |
| Lista de compras com preço estimado, que dá para marcar sem internet | Shopping list with estimated prices that can be checked off offline |
| Convite por link: o convidado confirma presença e diz o que leva | Invite link: guests confirm and say what they will bring |
| Divisão da conta por perfil, com Pix e controle de quem pagou | Bill split by guest profile, with Pix (Brazilian instant payment) and payment tracking |
| Organização em conjunto com outras contas | Shared planning with other accounts |
| Mapa, previsão do tempo e lembretes | Map, weather forecast and reminders |
| Histórico, com ajuste das quantidades pelo que sobrou ou faltou | History, adjusting amounts based on what was left over or ran out |
| Tema claro e escuro | Light and dark themes |

## 🛠️ Tecnologias / Tech stack

- **Backend:** C# · ASP.NET Core 10 · EF Core · PostgreSQL · Identity · JWT
- **Frontend:** HTML, CSS e JavaScript puro / vanilla JavaScript · Leaflet
- **Mobile:** Capacitor (Android)
- **Infra:** Docker · Render · Supabase · Cloudflare Workers · Sentry · GitHub Actions

## ▶️ Como executar / How to run

🇧🇷 Precisa só do Docker. As migrations rodam sozinhas quando o servidor inicia. Troque os valores de exemplo.

🇺🇸 Only Docker is needed. Migrations run on startup. Replace the sample values.

```bash
git clone https://github.com/vicentebrenner/Churrasdora.git
cd Churrasdora/Churrasdora
docker network create churrasdora
docker run -d --name churrasdora-db --network churrasdora -e POSTGRES_PASSWORD=troque-esta-senha -e POSTGRES_DB=churrasdora postgres:17
docker build -t churrasdora .
```

```bash
docker run --rm --name churrasdora --network churrasdora -p 8080:8080 \
  -e "ConnectionStrings__DefaultConnection=Host=churrasdora-db;Database=churrasdora;Username=postgres;Password=troque-esta-senha" \
  -e "Jwt__Key=troque-por-uma-chave-com-32-caracteres-ou-mais" \
  -e "SuperAdmin__Email=admin@example.com" \
  -e "SuperAdmin__Password=troque-esta-senha" \
  churrasdora
```

Site: http://localhost:8080/churrasdora/

🇧🇷 E-mail (Resend), login com Google, Turnstile e Sentry são opcionais e também entram por variável de ambiente.

🇺🇸 Email (Resend), Google sign-in, Turnstile and Sentry are optional and also set through environment variables.

### Frontend

🇧🇷 `app.js`, `pix.js` e outros arquivos de `wwwroot/` são gerados: edite em `wwwroot/src/` e rode o build.

🇺🇸 `app.js`, `pix.js` and other files in `wwwroot/` are generated: edit them in `wwwroot/src/` and run the build.

```bash
npm ci
npm run build:js
npm test
```

## 📁 Estrutura / Structure

| Pasta / Folder | Descrição / Description |
|---|---|
| `Churrasdora/Controllers`, `Services`, `Business`, `Data`, `Models` | API |
| `Churrasdora/wwwroot/` | Site / Website |
| `Churrasdora/tests/` | Testes do front / Frontend tests |
| `Churrasdora/mobile/` | App (Capacitor) |
| `Churrasdora/docs/` | Planos e histórico técnico / Plans and technical history |
| `cloudflare/` | Workers do domínio antigo e da tela de espera / Workers for the old domain and the waiting page |
| `.github/workflows/` | Testes, segurança e backup do banco / Tests, security checks and database backup |

## 👤 Autor / Author

Vicente Brenner — [@vicentebrenner](https://github.com/vicentebrenner)
