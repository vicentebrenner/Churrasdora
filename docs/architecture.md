# Arquitetura

```mermaid
flowchart LR
  U[Navegador] --> CF[Cloudflare<br/>proxy e Workers]
  APP[App Android<br/>Capacitor] --> CF
  CF --> API[Render<br/>ASP.NET Core 10<br/>API + site estático]
  API --> DB[(PostgreSQL<br/>Supabase)]
  API -->|preços, uma vez por dia| SM[Sites de supermercados]
  API -->|e-mail| RS[Resend]
  API -->|previsão e endereços| GEO[Open-Meteo, Nominatim e Photon]
  API -->|erros| SE[Sentry]
```

Um único container serve a API e o site. O app Android abre o mesmo site e troca só o que precisa ser nativo: login com Google, notificações, compartilhar e salvar arquivos.

## Caminho de uma requisição

```mermaid
flowchart LR
  A[Requisição] --> B[Cabeçalhos de segurança<br/>e CSP]
  B --> C[Limite por IP]
  C --> D[JWT]
  D --> E{Papel no churrasco}
  E -->|sem acesso| F[404]
  E -->|papel menor que o exigido| G[403]
  E -->|ok| H[Controller]
  H --> I[Serviços e regras puras]
  I --> J[Repositório]
  J --> K[(PostgreSQL)]
```

## Pastas

| Pasta | O que tem |
|---|---|
| `Churrasdora/Controllers` | rotas da API e validação da entrada |
| `Churrasdora/Services` | cálculo, regras do convite e da divisão, preços, e-mail, clima e mapa |
| `Churrasdora/Business`, `Interfaces` | enums e repositórios (EF Core) |
| `Churrasdora/Models`, `Data`, `Migrations` | entidades, `DbContext` e schema versionado |
| `Churrasdora/wwwroot` | site: `src/` é a fonte, o resto do JavaScript é gerado |
| `Churrasdora/tests` | testes do front (`node --test`) |
| `Churrasdora.Tests` | testes do servidor (xUnit, com um PostgreSQL descartável) |
| `Churrasdora/mobile` | projeto Capacitor |
| `cloudflare` | Workers: domínio antigo e tela de espera |

## Decisões

- **Front sem framework.** HTML, CSS e JavaScript puro. O cálculo da divisão, o assistente e os lembretes ficam em módulos sem DOM, testados à parte.
- **Regras em classes puras.** As classes `*Regras` não acessam banco nem HTTP.
- **Funciona sem internet.** O service worker guarda o site, e as marcas da lista de compras entram em uma fila e sobem quando a conexão volta.
- **Servidor que dorme.** A hospedagem grátis desliga sem acesso. Um Worker mostra uma tela de espera se o site não responder em 4 segundos e abre sozinho quando ele acorda.
- **JavaScript já comprimido.** `npm run build:js` minifica e gera os arquivos `.br`, para o servidor não gastar CPU comprimindo a cada pedido.

## Segurança

- **Senhas:** hash do ASP.NET Identity, recusa de senhas vazadas (Have I Been Pwned, só com os 5 primeiros caracteres do hash) e bloqueio de 15 minutos após 5 erros.
- **Sessão:** o JWT leva o `SecurityStamp`; trocar a senha derruba as sessões abertas em até 1 minuto.
- **Administração:** login separado, com comparação em tempo constante, segundo fator (TOTP) e registro de auditoria.
- **Convites:** tokens aleatórios. O de colaboração é guardado só como hash, vale 7 dias e uma única vez.
- **Abuso:** limite de requisições por IP, com limites menores em login, cadastro e rotas públicas, e Turnstile no cadastro.
- **Navegador:** CSP, HSTS, `X-Frame-Options` e `Permissions-Policy`.
- **Segredos:** só em variáveis de ambiente. O Gitleaks e a checagem de dependências rodam a cada push.
