# Banco de dados

PostgreSQL com EF Core. As migrations ficam em `Churrasdora/Migrations` e rodam quando o servidor inicia.

O centro é `Resultados`: cada linha é um churrasco.

## Churrasco

```mermaid
erDiagram
  direction LR
  AspNetUsers ||--o{ Resultados : organiza
  Resultados ||--|| Configuracoes : "itens escolhidos"
  Resultados ||--|| Convidados : "contagem de pessoas"
  Resultados ||--o{ ItensCompra : "lista de compras"
  Resultados ||--o{ ConvidadosNomeados : "convidados por nome"
  Resultados ||--o{ ConvidadosPendentes : "respostas do link"
  Resultados ||--o{ ColaboradoresChurrasco : "quem ajuda"
  Resultados ||--o{ ConvitesColaboracao : "links para ajudar"
  AspNetUsers ||--o{ ColaboradoresChurrasco : participa

  AspNetUsers {
    text Id PK
    text Nome
    text Email
    text ChavePixPadrao
    timestamptz UltimaAtividade
  }
  Resultados {
    uuid Id PK
    text UsuarioId FK
    uuid ConfiguracaoId FK
    uuid ConvidadosId FK
    text NomeEvento
    text DataEvento
    int DuracaoHoras
    bool DividirConta
    text LinkConvidadoToken UK
    int ConviteOpcoes
    text PrazoConvite
  }
  Configuracoes {
    uuid Id PK
    integer[] CortesBovinos
    integer[] Bebidas
    integer[] Petiscos
    bool CalcularCarvao
    float MargemExtra
  }
  Convidados {
    uuid Id PK
    int Homens
    int Mulheres
    int Criancas
    int NaoBebemAlcool
    int NaoComemCarne
  }
  ItensCompra {
    uuid Id PK
    uuid ResultadoId FK
    text Nome
    int Categoria
    float Quantidade
    text UnidadeMedida
    float ValorAproximado
    bool Comprado
    float QuantidadeSobra
    bool Faltou
  }
  ConvidadosNomeados {
    uuid Id PK
    uuid ResultadoId FK
    text Nome
    int Tipo
    int Porcao
    bool NaoPaga
    bool JaPagou
    float ValorPago
    text[] Leva
  }
  ConvidadosPendentes {
    uuid Id PK
    uuid ResultadoId FK
    uuid ConvidadoNomeadoId
    text Nome
    int Status
    int PagamentoStatus
  }
  ColaboradoresChurrasco {
    uuid Id PK
    uuid ResultadoId FK
    text UsuarioId FK
    int Papel
  }
  ConvitesColaboracao {
    uuid Id PK
    uuid ResultadoId FK
    text UsadoPor FK
    text TokenHash UK
    timestamptz ExpiraEm
    timestamptz UsadoEm
  }
```

## Cardápios, avisos e catálogo

```mermaid
erDiagram
  direction LR
  AspNetUsers ||--o{ CombosPredefinidos : cria
  AspNetUsers ||--o{ CombosOcultosUsuario : esconde
  CombosPredefinidos ||--o{ CombosOcultosUsuario : "escondido por"
  AspNetUsers ||--o{ Notificacoes : recebe
  AspNetUsers ||--o{ NotificacoesUsuario : "leu ou dispensou"
  Notificacoes ||--o{ NotificacoesUsuario : "estado por pessoa"
  Feedbacks ||--o{ FeedbacksHistorico : "versões anteriores"

  CombosPredefinidos {
    uuid Id PK
    text UsuarioId FK "nulo = combo do app"
    text Nome
    bool Favorito
  }
  CombosOcultosUsuario {
    text UsuarioId PK
    uuid ComboId PK
  }
  Notificacoes {
    uuid Id PK
    text UsuarioId FK "nulo = para todos"
    text Tipo
    text Chave
  }
  NotificacoesUsuario {
    text UsuarioId PK
    uuid NotificacaoId PK
    timestamptz LidaEm
  }
  Feedbacks {
    uuid Id PK
    text UsuarioId "sem chave estrangeira"
    int Estrelas
    text Mensagem
  }
  FeedbacksHistorico {
    uuid Id PK
    uuid FeedbackId FK
    int NumeroEdicao
  }
  PrecosProdutos {
    uuid Id PK
    text NomeProduto UK
    decimal ValorPorKg
    bool AjustadoManualmente
  }
  ProdutosGenericos {
    uuid Id PK
    text Nome UK
    int Unidade
    int Publico
    float Rendimento
    decimal Preco
  }
```

Tabelas soltas: `DicasChurrasco`, `LogsAuditoria` e `ContasExcluidas`. O login usa as tabelas padrão do ASP.NET Identity (`AspNet*`). Os diagramas mostram só as colunas principais.

## Regras garantidas pelo banco

- Apagar um churrasco apaga junto itens, convidados, respostas e colaboradores.
- Uma pessoa tem um só papel por churrasco: índice único em `(ResultadoId, UsuarioId)`.
- Um aviso não se repete: índice único em `(UsuarioId, Chave)`.
- O link do convidado e o hash do convite de colaboração são únicos.

O app usa `pg_advisory_xact_lock` onde contar e inserir precisam acontecer juntos: limite de churrascos por conta, respostas do convite e colaboradores.
