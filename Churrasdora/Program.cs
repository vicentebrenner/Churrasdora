using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.AspNetCore.RateLimiting;
using Sentry;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.RateLimiting;
using System;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using System.Text;
using Churrasdora.Interfaces;
using Churrasdora.Interfaces.Repositorio;
using Churrasdora.Business.Services;
using Churrasdora.Business.Repositorio;
using Churrasdora.Business.Models;
using Churrasdora.Data;
using Churrasdora.Services;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Caching.Memory;
using System.Security.Claims;

// O ASP.NET Core cria por padrão um FileSystemWatcher (inotify) para recarregar o
// appsettings.json em runtime. O container do Render tem um limite baixo de instâncias de
// inotify e isso já derrubou o boot com "IOException: user limit (128) on inotify reached".
// A config aqui só muda via variável de ambiente + restart, então desligamos o watcher — precisa
// ser ANTES de WebApplication.CreateBuilder, que é onde ele é criado.
Environment.SetEnvironmentVariable("DOTNET_hostBuilder__reloadConfigOnChange", "false");
Environment.SetEnvironmentVariable("hostBuilder__reloadConfigOnChange", "false");

var culturaBrasileira = new CultureInfo("pt-BR");
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
Thread.CurrentThread.CurrentCulture = culturaBrasileira;
Thread.CurrentThread.CurrentUICulture = culturaBrasileira;

var builder = WebApplication.CreateBuilder(args);

// Se "Sentry:Dsn" não estiver configurada, o SDK simplesmente não envia nada — diferente do
// Jwt/SuperAdmin abaixo, não é fail-fast porque monitoramento é opcional pro app funcionar.
builder.WebHost.UseSentry(options =>
{
    options.Dsn = builder.Configuration["Sentry:Dsn"] ?? string.Empty;
    options.Debug = builder.Environment.IsDevelopment();

    // Por padrão o SDK intercepta toda chamada HTTP de saída (via HttpClientFactory) e cria uma
    // issue sozinho pra qualquer 5xx -- ANTES até do nosso próprio try/catch rodar. Isso ignora a
    // decisão deliberada do código (ex: ScraperSupermercadoService.BuscarPrecos já trata falha de
    // rede de cada loja com LogDebug de propósito, porque Zaffari/Atacadão/Muffato instáveis são
    // esperados e não é bug nosso -- ver comentário no topo do arquivo sobre 403/503/404 vindos do
    // IP do Render). Sem isso, um 500 passageiro de qualquer uma das 3 lojas virava alerta no
    // Sentry sem nenhuma ação possível da nossa parte. Lugares que realmente querem Sentry avisado
    // de uma falha HTTP (ex: EmailSender quando o Resend falha) já fazem isso com LogError manual,
    // que continua indo pro Sentry normalmente através do logging.
    options.CaptureFailedRequests = false;
});

var jwtKey = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || jwtKey.Length < 32)
{
    // HMAC-SHA256 exige uma chave de pelo menos 256 bits (32 caracteres ASCII).
    throw new InvalidOperationException("ERRO FATAL: A variável 'Jwt:Key' (ou Jwt__Key) não foi configurada ou é muito curta (mínimo 32 caracteres). Configure-a no painel do Render.");
}

var superAdminEmail = builder.Configuration["SuperAdmin:Email"];
if (string.IsNullOrWhiteSpace(superAdminEmail))
{
    throw new InvalidOperationException("ERRO FATAL: A variável 'SuperAdmin:Email' (ou SuperAdmin__Email) não foi configurada. Configure-a no painel do Render.");
}

var superAdminPassword = builder.Configuration["SuperAdmin:Password"];
if (string.IsNullOrWhiteSpace(superAdminPassword))
{
    throw new InvalidOperationException("ERRO FATAL: A variável 'SuperAdmin:Password' (ou SuperAdmin__Password) não foi configurada. Configure-a no painel do Render.");
}

// O pooler do Supabase (modo sessão, plano grátis) aceita só 15 conexões no total e o Npgsql abriria até 100 por padrão
// (EMAXCONNSESSION = erro 500). Limitar aqui faz o excesso esperar na fila (até Timeout) em vez de falhar; o ocioso
// fecha logo pra um deploy novo (que roda junto com a instância antiga por um tempo) não estourar o limite.
var conexaoBanco = new Npgsql.NpgsqlConnectionStringBuilder(builder.Configuration.GetConnectionString("DefaultConnection"))
{
    MaxPoolSize = 8,
    Timeout = 30,
    ConnectionIdleLifetime = 60
}.ConnectionString;

builder.Services.AddDbContext<ApplicationDbContext>(options =>
{
    options.UseNpgsql(conexaoBanco);
    options.ConfigureWarnings(warnings => warnings.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning));
});

builder.Services.AddIdentity<Usuario, IdentityRole>(options =>
{
    options.Password.RequireDigit = true;
    options.Password.RequiredLength = 8;
    options.Password.RequireNonAlphanumeric = false;
    options.Password.RequireUppercase = false;
    options.Password.RequireLowercase = true;
    options.Password.RequiredUniqueChars = 4;

    options.User.RequireUniqueEmail = true;
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
})
    .AddErrorDescriber<IdentityMensagensPortugues>()
    .AddPasswordValidator<SenhaVazadaValidator>()
    .AddEntityFrameworkStores<ApplicationDbContext>()
    .AddDefaultTokenProviders();

var key = Encoding.ASCII.GetBytes(jwtKey!);

builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.RequireHttpsMetadata = !builder.Environment.IsDevelopment();
    options.SaveToken = true;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(key),
        ValidateIssuer = true,
        ValidIssuer = builder.Configuration["Jwt:Issuer"],
        ValidateAudience = true,
        ValidAudience = builder.Configuration["Jwt:Audience"],
        ValidateLifetime = true,
        RoleClaimType = System.Security.Claims.ClaimTypes.Role
    };

    // Token de usuário carrega o SecurityStamp (claim "sstamp"); trocar/redefinir a senha renova o stamp
    // no banco e derruba todos os tokens emitidos antes. O do Super Admin carrega a marca da senha dele. Sem a
    // claim (tokens de usuário anteriores a essa checagem) o token segue valendo normalmente.
    options.Events = new JwtBearerEvents
    {
        OnTokenValidated = async context =>
        {
            var stampDoToken = context.Principal?.FindFirst("sstamp")?.Value;
            if (context.Principal?.IsInRole("SuperAdmin") == true)
            {
                var configuracao = context.HttpContext.RequestServices.GetRequiredService<IConfiguration>();
                if (stampDoToken != ProtecaoContaRegras.MarcaDaSenha(configuracao["Jwt:Key"]!, configuracao["SuperAdmin:Password"]!)) context.Fail("Sessão encerrada.");
                return;
            }
            if (stampDoToken == null) return;

            var userId = context.Principal!.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? context.Principal.FindFirst("sub")?.Value;
            if (userId == null)
            {
                context.Fail("Token sem usuário.");
                return;
            }

            var cache = context.HttpContext.RequestServices.GetRequiredService<IMemoryCache>();
            var chave = $"sstamp_{userId}";
            if (!cache.TryGetValue(chave, out string? stampAtual) || stampAtual == null)
            {
                var db = context.HttpContext.RequestServices.GetRequiredService<ApplicationDbContext>();
                var stampsDoUsuario = await db.Users.AsNoTracking()
                    .Where(u => u.Id == userId)
                    .Select(u => u.SecurityStamp ?? string.Empty)
                    .ToListAsync();
                stampAtual = stampsDoUsuario.Count == 0 ? "__usuario_inexistente__" : stampsDoUsuario[0];
                cache.Set(chave, stampAtual, TimeSpan.FromMinutes(1));
            }

            if (stampAtual != stampDoToken)
            {
                context.Fail("Sessão encerrada.");
            }
        }
    };
});

// Inclui o app mobile, que carrega essa mesma URL via Capacitor (mesma origem).
var allowedOrigins = (builder.Configuration["Cors:AllowedOrigins"] ?? "https://churrasdora-cigf.onrender.com")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
        options.JsonSerializerOptions.Converters.Add(new DataUtcJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new TextoSemNuloJsonConverter());
    });

// Limite global generoso cobre qualquer endpoint sem precisar configurar rota por rota; a
// política "registro" é mais restrita, especificamente contra criação em massa de contas.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // O front sempre espera um JSON com "mensagem" nas respostas de erro; sem isso o 429 viria
    // sem corpo e cairia na mensagem genérica de "verifique seus dados".
    options.OnRejected = async (contexto, cancellationToken) =>
    {
        contexto.HttpContext.Response.ContentType = "application/json";
        await contexto.HttpContext.Response.WriteAsJsonAsync(
            new { mensagem = "Muitas tentativas. Aguarde um instante e tente novamente." },
            cancellationToken);
    };

    static string ObterIpParticao(HttpContext contexto) =>
        IpDoCliente.Rede(contexto.Connection.RemoteIpAddress);

    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 300,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    options.AddPolicy("registro", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(10),
            QueueLimit = 0
        }));

    options.AddPolicy("colaboracao", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    options.AddPolicy("orcamento", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 30,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    options.AddPolicy("calculoPublico", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 20,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    // O lockout do Identity e o do Super Admin travam força bruta CONTRA UMA CONTA específica,
    // mas não limitam um mesmo IP testando muitas contas diferentes (credential stuffing).
    options.AddPolicy("login", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 20,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    // /api/cron/scrape é [AllowAnonymous] (precisa ser público pra serviços externos chamarem) e
    // só é protegido pela CRON_SECRET_KEY — limita tentativas de força bruta contra essa chave.
    options.AddPolicy("cron", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    options.AddPolicy("csp", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 30,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    // Página pública do convidado (link de convite): sem login, então o limite por IP é o que segura abuso.
    // A chave é o token do link (o IP pode ser forjado via X-Forwarded-For); sem token na rota cai para o IP.
    options.AddPolicy("publico", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(
            contexto.Request.RouteValues["token"] is string token ? "token:" + token : ObterIpParticao(contexto),
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 120,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));

    // Cada envio dispara um e-mail via Resend — sem limite dedicado, dava pra gerar spam de
    // e-mail / estourar a cota do Resend reenviando até o limite global (300/min).
    options.AddPolicy("feedback", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    options.AddPolicy("geocodificarBusca", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 60,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    options.AddPolicy("clima", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 40,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    options.AddPolicy("geocodificar", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 20,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));
});

builder.Services.AddHttpContextAccessor();

// Também usado pelo AuthController para limitar tentativas de login do Super Admin.
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<ControleEnviosEmail>();
builder.Services.AddSingleton<CacheGeocodificacao>();

builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
});
builder.Services.Configure<BrotliCompressionProviderOptions>(options =>
{
    options.Level = System.IO.Compression.CompressionLevel.Fastest;
});
builder.Services.Configure<GzipCompressionProviderOptions>(options =>
{
    options.Level = System.IO.Compression.CompressionLevel.Fastest;
});

builder.Services.AddScoped<IPrecoProdutoRepository, PrecoProdutoRepository>();
builder.Services.AddScoped<IResultadoRepository, ResultadoRepository>();
builder.Services.AddScoped<IConvidadoNomeadoRepository, ConvidadoNomeadoRepository>();
builder.Services.AddScoped<IConviteRepository, ConviteRepository>();
builder.Services.AddScoped<IDicaRepository, DicaRepository>();
builder.Services.AddScoped<IComboRepository, ComboRepository>();
builder.Services.AddScoped<IProdutoGenericoRepository, ProdutoGenericoRepository>();
builder.Services.AddScoped<INotificacaoRepository, NotificacaoRepository>();
builder.Services.AddScoped<IContaExcluidaRepository, ContaExcluidaRepository>();
builder.Services.AddScoped<IFeedbackRepository, FeedbackRepository>();
builder.Services.AddScoped<ILogAuditoriaRepository, LogAuditoriaRepository>();
builder.Services.AddScoped<AcessoChurrascoService>();
builder.Services.AddScoped<AuditLogService>();
builder.Services.AddScoped<ExclusaoContaService>();

builder.Services.AddHttpClient<ScraperSupermercadoService>();

// Timeout curto: chamada externa opcional pro Monitor do admin, não pode travar o carregamento
// se Sentry/GitHub estiverem lentos.
builder.Services.AddHttpClient<SentryMonitorService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
});

builder.Services.AddHttpClient<GeocodificadorService>(client =>
{
    client.BaseAddress = new Uri("https://nominatim.openstreetmap.org/");
    client.Timeout = TimeSpan.FromSeconds(6);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("Churrasdora/1.0 (https://churrasdora.vicentebrenner.com)");
});

builder.Services.AddHttpClient<VerificadorSenhaVazada>(client =>
{
    client.BaseAddress = new Uri("https://api.pwnedpasswords.com/");
    client.Timeout = TimeSpan.FromSeconds(3);
    client.DefaultRequestHeaders.Add("Add-Padding", "true");
    client.DefaultRequestHeaders.UserAgent.ParseAdd("Churrasdora/1.0 (https://churrasdora.vicentebrenner.com)");
});

builder.Services.AddHttpClient<VerificadorTurnstile>(client =>
{
    client.BaseAddress = new Uri("https://challenges.cloudflare.com/");
    client.Timeout = TimeSpan.FromSeconds(4);
});

builder.Services.AddHttpClient<ClimaService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(4);
    client.DefaultRequestHeaders.UserAgent.ParseAdd("Churrasdora/1.0 (https://churrasdora.vicentebrenner.com)");
});

// Curto: o convidado espera esse envio antes de ver a confirmação.
builder.Services.AddHttpClient<PushService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(4);
});

builder.Services.AddHttpClient<GitHubBackupMonitorService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
});

builder.Services.AddHostedService<AtualizadorPrecosWorker>();

builder.Services.AddScoped<ICalculadoraService, CalculadoraService>();

// Timeout curto pra não travar a requisição de "esqueci minha senha" se o Resend ficar lento.
builder.Services.AddHttpClient<IEmailSender, EmailSender>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
});

builder.Services.AddScoped<IPasswordResetService, PasswordResetService>();

var app = builder.Build();

// Precisa ser o primeiro middleware do pipeline: o Render entrega requisições através de um
// proxy interno, então sem isso o esquema (https) e o IP do cliente chegam errados.
// O X-Forwarded-For NÃO é confiável (o cliente forja o valor mais à esquerda e burlava os limites
// por IP); o IP do cliente vem do True-Client-IP/CF-Connecting-IP, que a borda do Render sobrescreve.
var forwardedHeadersOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedProto
};
forwardedHeadersOptions.KnownIPNetworks.Clear();
forwardedHeadersOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedHeadersOptions);

app.Use(async (contexto, next) =>
{
    var ipDaBorda = contexto.Request.Headers["CF-Connecting-IP"].FirstOrDefault()
        ?? contexto.Request.Headers["True-Client-IP"].FirstOrDefault();
    if (System.Net.IPAddress.TryParse(ipDaBorda, out var ip))
    {
        contexto.Connection.RemoteIpAddress = ip;
    }
    await next();
});

// Precisa vir antes de qualquer middleware que gere a resposta (arquivos estáticos, controllers).
app.UseResponseCompression();

// O site passou a viver em /churrasdora, liberando a raiz do domínio (vicentebrenner.com)
// pra outros projetos no futuro. UsePathBase faz tudo que já existia (arquivos estáticos,
// controllers) continuar funcionando normalmente, só que também respondendo com esse prefixo na
// frente -- nenhuma outra rota/asset precisou mudar porque o front já usa só caminhos relativos
// (nunca "/app.js", sempre "app.js").
app.UsePathBase("/churrasdora");

var redirecionarDominioAntigo = EnderecoDoSite.EhDominioProprio(app.Configuration["App:BaseUrl"]);

var paginasMovidasParaChurrasdora = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
{
    "/", "/app", "/index.html", "/privacidade.html",
    "/redefinir-senha.html", "/excluir-conta.html"
};
app.Use(async (context, next) =>
{
    var semPrefixo = string.IsNullOrEmpty(context.Request.PathBase.Value);
    var caminho = context.Request.Path;
    var leitura = HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method);

    // No subdomínio próprio o site fica na raiz, sem o prefixo /churrasdora. O destino é sempre absoluto:
    // com caminho relativo, "/churrasdora//outro.com" viraria redirecionamento para outro site.
    if (context.Request.Host.Host.Equals(EnderecoDoSite.Dominio, StringComparison.OrdinalIgnoreCase))
    {
        if (!semPrefixo && leitura && !caminho.StartsWithSegments("/api"))
        {
            context.Response.Redirect(EnderecoDoSite.Url + (caminho.HasValue ? caminho.ToUriComponent() : "/") + context.Request.QueryString, permanent: false);
            return;
        }
        await next();
        return;
    }

    var dominioAntigo = context.Request.Host.Host.Equals("vicentebrenner.com", StringComparison.OrdinalIgnoreCase);

    // A raiz de vicentebrenner.com é do site pessoal do dono: o Churrasdora só responde ali sob /churrasdora
    // e na /api, que o app Android já instalado ainda usa.
    if (dominioAntigo && semPrefixo && !caminho.StartsWithSegments("/api"))
    {
        // Links antigos (ficha da Play, e-mails) dessas páginas ainda apontam para a raiz.
        if (caminho == "/") await context.Response.WriteAsync("Em breve.");
        else if (paginasMovidasParaChurrasdora.Contains(caminho.Value!) && caminho != "/index.html")
            context.Response.Redirect(EnderecoDoSite.Url + caminho.ToUriComponent() + context.Request.QueryString, permanent: false);
        else context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }

    // Endereço antigo: leva as páginas para o subdomínio, só depois que App:BaseUrl apontar para ele.
    if (redirecionarDominioAntigo && leitura && dominioAntigo
        && (!caminho.HasValue || caminho == "/" || caminho.Value!.EndsWith(".html", StringComparison.OrdinalIgnoreCase)))
    {
        context.Response.Redirect(EnderecoDoSite.Url + (caminho.HasValue ? caminho.ToUriComponent() : "/") + context.Request.QueryString, permanent: false);
        return;
    }

    // "/churrasdora" sem barra final vira Path vazio depois do UsePathBase acima (em vez de
    // "/") -- sem isso o UseDefaultFiles logo abaixo não reconhece como pedido da home.
    if (!semPrefixo && !context.Request.Path.HasValue)
    {
        context.Response.Redirect(context.Request.PathBase + "/" + context.Request.QueryString, permanent: false);
        return;
    }

    // URLs antigas (raiz, sem o prefixo) continuam vivas em e-mail já enviado (link de
    // redefinir senha) e em favoritos do dono -- redireciona pro novo caminho em vez de
    // quebrar. Só entra aqui quando a requisição NÃO veio com o prefixo (senão duplicaria).
    if (semPrefixo && paginasMovidasParaChurrasdora.Contains(context.Request.Path.Value ?? string.Empty))
    {
        var caminhoNovo = context.Request.Path == "/" ? "/churrasdora/" : "/churrasdora" + context.Request.Path;
        context.Response.Redirect(caminhoNovo + context.Request.QueryString, permanent: false);
        return;
    }

    await next();
});

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    db.Database.Migrate();

    // Só insere o que ainda não existe (nunca sobrescreve valor do scraper nem ajuste manual do
    // Super Admin) — assim um item novo adicionado aqui (como o Carvão) aparece no painel mesmo
    // com o banco já semeado antes.
    var nomesExistentes = db.PrecosProdutos.Select(p => p.NomeProduto).ToHashSet();
    foreach (var item in PrecosFallback.Itens)
    {
        if (nomesExistentes.Contains(item.Nome)) continue;

        db.PrecosProdutos.Add(new PrecoProduto
        {
            NomeProduto = item.Nome,
            Categoria = item.Categoria,
            ValorPorKg = item.Valor,
            DataAtualizacao = DateTime.UtcNow
        });
    }
    db.SaveChanges();

    // Só semeia se a tabela estiver vazia; depois disso a lista é gerenciada pelo Super Admin.
    if (!db.DicasChurrasco.Any())
    {
        string[] dicasIniciais =
        [
            "Tire a carne da geladeira uns 30-40 min antes de assar. Carne gelada demais esfria o carvão e cozinha por fora antes de dourar por dentro.",
            "Sal grosso na carne só na hora de colocar na brasa. Sal cedo demais puxa a umidade e resseca.",
            "Carvão bom demora pra virar brasa: acenda com 40-50 min de antecedência do horário que for assar.",
            "Picanha: comece sempre com a gordura virada pra baixo, pra derreter e temperar a carne por baixo.",
            "Frango demora mais que carne bovina: comece a assar coxas e sobrecoxas antes das carnes vermelhas.",
            "Linguiça fica mais suculenta se você não espetar ela com o garfo antes de virar.",
            "Um espeto de metal no meio de peças grandes ajuda a assar por dentro mais rápido.",
            "Calcule sempre um pouco a mais de carvão do que o cálculo exato. Imprevistos com vento acontecem.",
            "Queijo coalho vai melhor na brasa mais baixa, perto do final, pra não derreter rápido demais.",
            "Se o churrasco for à noite, deixe um ponto de luz perto da churrasqueira: assar no escuro é osso."
        ];

        foreach (var texto in dicasIniciais)
        {
            db.DicasChurrasco.Add(new DicaChurrasco { Texto = texto });
        }
        db.SaveChanges();
    }
}

// Não usamos UseHttpsRedirection/UseHsts aqui: o Render já força HTTPS no próprio proxy, então
// seria redundante e arrisca redirect loop mal configurado atrás de um proxy sem IP fixo.

// CSP: o front-end usa muito onclick/style inline, então script-src e style-src precisam de
// 'unsafe-inline' até esse código ser refatorado. O ganho está no resto: connect-src
// impede um script injetado de mandar o token pra outro domínio, e object-src/base-uri/
// form-action/frame-ancestors fecham os demais vetores. Origens externas: fontes do Google, login
// com Google (GSI), Cloudflare Turnstile (cadastro) e Google Analytics (carregado pelo consent.js após o aceite de cookies). Violações vão pra /api/csp-report.
const string politicaCsp =
    "default-src 'self'; worker-src 'self'; " +
    "script-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/client https://challenges.cloudflare.com https://*.googletagmanager.com; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style; " +
    "font-src 'self' https://fonts.gstatic.com; " +
    "img-src 'self' data: https:; " +
    "frame-src https://accounts.google.com/gsi/ https://challenges.cloudflare.com; " +
    "connect-src 'self' https://accounts.google.com/gsi/ https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com; " +
    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; " +
    "report-uri /churrasdora/api/csp-report";

app.Use(async (context, next) =>
{
    context.Response.Headers.Append("Content-Security-Policy", politicaCsp);
    context.Response.Headers.Append("X-Content-Type-Options", "nosniff");
    context.Response.Headers.Append("X-Frame-Options", "DENY");
    context.Response.Headers.Append("Referrer-Policy", "strict-origin-when-cross-origin");
    context.Response.Headers.Append("Permissions-Policy", "geolocation=(self), camera=(), microphone=(), payment=(), usb=(), serial=(), bluetooth=(), accelerometer=(), gyroscope=(), magnetometer=()");
    // same-origin-allow-popups (não same-origin): o login com Google abre popup e quebraria.
    context.Response.Headers.Append("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    // Manual (sem app.UseHsts()): o Render termina o TLS antes do container, então
    // Request.IsHttps chega como false e o middleware nativo do HSTS nunca emitiria o header.
    context.Response.Headers.Append("Strict-Transport-Security", "max-age=31536000");
    await next();
});

// Qualquer 404 "cru" (rota/arquivo que não existe) vira essa página em vez da
// mensagem padrão do navegador. Só entra em ação quando a resposta ainda está vazia -- os 404
// da API (ex: "Churrasco não encontrado") já escrevem um corpo JSON antes, então não são afetados.
// UseStatusCodePages (sem "WithReExecute") de propósito: a variante ReExecute reaplica a página
// pra QUALQUER status 400-599 com corpo vazio, o que pegava até 401 de token inválido (testado e
// visto quebrando a resposta da API) -- aqui o corpo do 404.html é lido uma vez e filtrado pra só
// entrar em ação quando o status for exatamente 404.
var pagina404Html = File.ReadAllText(Path.Combine(app.Environment.WebRootPath, "404.html"));
app.UseStatusCodePages(async statusCodeContext =>
{
    var response = statusCodeContext.HttpContext.Response;
    if (response.StatusCode != StatusCodes.Status404NotFound) return;

    response.ContentType = "text/html; charset=utf-8";
    await response.WriteAsync(pagina404Html);
});

// .js/.css têm uma versão ".br" pronta (brotli no nível máximo, gerada pelo "npm run build:js"): se o navegador aceita brotli,
// serve ela direto, sem gastar CPU comprimindo a cada pedido. Sem o ".br" (ou sem suporte a brotli) cai no caminho normal.
var tiposPreComprimidos = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
{
    [".js"] = "text/javascript; charset=utf-8",
    [".css"] = "text/css; charset=utf-8"
};
const string chaveTipoPreComprimido = "tipoPreComprimido";
app.Use(async (context, next) =>
{
    var caminho = context.Request.Path.Value ?? string.Empty;
    if ((HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method))
        && tiposPreComprimidos.TryGetValue(Path.GetExtension(caminho), out var tipo)
        && context.Request.Headers.AcceptEncoding.ToString().Contains("br", StringComparison.OrdinalIgnoreCase)
        && app.Environment.WebRootFileProvider.GetFileInfo(caminho + ".br").Exists)
    {
        context.Request.Path = caminho + ".br";
        context.Response.Headers.ContentEncoding = "br";
        context.Response.Headers.Append("Vary", "Accept-Encoding");
        context.Items[chaveTipoPreComprimido] = tipo;
    }
    await next();
});

var tiposDeConteudoEstaticos = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
tiposDeConteudoEstaticos.Mappings[".br"] = "application/octet-stream";

// Raiz = página inicial; "/app" = o aplicativo. Sem barra no final, os caminhos relativos do index.html continuam valendo.
app.Use(async (context, next) =>
{
    if (context.Request.Path == "/") context.Request.Path = "/inicio.html";
    else if (context.Request.Path.Value == "/app") context.Request.Path = "/index.html";
    await next();
});
app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = tiposDeConteudoEstaticos,
    OnPrepareResponse = ctx =>
    {
        if (ctx.Context.Items[chaveTipoPreComprimido] is string tipoOriginal)
        {
            ctx.Context.Response.ContentType = tipoOriginal;
        }

        // .css/.js/fontes/imagens são referenciados com "?v=x.x.x" (cache-busting manual), então
        // podem ser cacheados por 1 ano: uma nova versão vem com URL diferente. O .html nunca
        // pode, pois é ele quem contém essas URLs versionadas.
        var isHtml = ctx.File.Name.EndsWith(".html", StringComparison.OrdinalIgnoreCase);
        var redefinicaoSenha = ctx.File.Name.Equals("redefinir-senha.html", StringComparison.OrdinalIgnoreCase);
        var worker = ctx.File.Name is "sw.js" or "sw.js.br";
        ctx.Context.Response.Headers.Append("Cache-Control", redefinicaoSenha ? "no-store" : isHtml || worker
            ? "no-cache"
            : "public, max-age=31536000, immutable");
    }
});

app.UseCors();

app.UseRateLimiter();

// Importante: Authentication antes de Authorization
app.UseAuthentication();
app.UseAuthorization();

// "Quem está online" no painel admin: atualiza a última atividade do usuário autenticado,
// mas no máximo 1x a cada poucos minutos por usuário (throttle via cache em memória) — uma
// única query de UPDATE por PK é barata, mas fazer isso a cada requisição pesaria à toa.
var intervaloMinimoAtividade = TimeSpan.FromMinutes(3);
app.Use(async (context, next) =>
{
    if (context.User.Identity?.IsAuthenticated == true)
    {
        var userId = context.User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        // "superadmin" não é uma linha real em AspNetUsers (login separado, fora do Identity).
        if (!string.IsNullOrEmpty(userId) && userId != "superadmin")
        {
            var cache = context.RequestServices.GetRequiredService<IMemoryCache>();
            var chaveCache = $"atividade_atualizada_{userId}";
            if (!cache.TryGetValue(chaveCache, out _))
            {
                cache.Set(chaveCache, true, intervaloMinimoAtividade);
                try
                {
                    var db = context.RequestServices.GetRequiredService<ApplicationDbContext>();
                    await db.Users
                        .Where(u => u.Id == userId)
                        .ExecuteUpdateAsync(s => s.SetProperty(u => u.UltimaAtividade, DateTime.UtcNow));
                }
                catch (Exception ex)
                {
                    context.RequestServices.GetRequiredService<ILogger<Program>>()
                        .LogWarning(ex, "Falha ao atualizar UltimaAtividade do usuário {UserId}", userId);
                }
            }
        }
    }

    await next();
});

app.MapGet("/.well-known/security.txt", () => Results.Text(
    string.Join("\n",
        "Contact: mailto:contato@vicentebrenner.com",
        "Expires: 2027-10-18T00:00:00.000Z",
        "Preferred-Languages: pt, en",
        "Canonical: https://churrasdora.vicentebrenner.com/.well-known/security.txt") + "\n",
    "text/plain; charset=utf-8"));

// O monitor checa este endereço: a página do app é um arquivo e abriria mesmo com o banco fora do ar.
app.MapGet("/api/saude", async (HttpContext contexto, ApplicationDbContext db, ILogger<Program> logger) =>
{
    contexto.Response.Headers.CacheControl = "no-store";
    try
    {
        await db.Database.ExecuteSqlRawAsync("SELECT 1", contexto.RequestAborted);
        return Results.Ok(new { banco = "ok" });
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "Checagem de saúde: o banco não respondeu");
        return Results.Json(new { banco = "fora do ar" }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
});

app.MapControllers();

Console.WriteLine("--- CHURRASDORA API INICIADA ---");
Console.WriteLine("Aguardando requisições da interface...");

app.Run();
