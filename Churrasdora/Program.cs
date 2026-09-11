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

// Por padrão, o ASP.NET Core cria um FileSystemWatcher (via inotify no Linux) para recarregar
// o appsettings.json em tempo real. O container do Render tem um limite baixo de instâncias de
// inotify, e isso já derrubou o boot inteiro com "IOException: The configured user limit (128)
// on the number of inotify instances has been reached". Como a config nunca muda em runtime aqui
// (só muda via variável de ambiente + restart), desligamos esse watcher — precisa ser feito ANTES
// de WebApplication.CreateBuilder, porque é lá dentro que o watcher é criado.
Environment.SetEnvironmentVariable("DOTNET_hostBuilder__reloadConfigOnChange", "false");
Environment.SetEnvironmentVariable("hostBuilder__reloadConfigOnChange", "false");

var culturaBrasileira = new CultureInfo("pt-BR");
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
Thread.CurrentThread.CurrentCulture = culturaBrasileira;
Thread.CurrentThread.CurrentUICulture = culturaBrasileira;

var builder = WebApplication.CreateBuilder(args);

// Monitoramento de erros (Sentry). Se "Sentry:Dsn" não estiver configurada (ex: rodando local
// sem essa env var), o SDK simplesmente não envia nada — não é fail-fast como o Jwt/SuperAdmin
// abaixo, porque monitoramento é opcional pro app funcionar.
builder.WebHost.UseSentry(options =>
{
    options.Dsn = builder.Configuration["Sentry:Dsn"];
    options.Debug = builder.Environment.IsDevelopment();
});

// --- VERIFICAÇÃO DE SEGURANÇA E AMBIENTE (FAIL-FAST) ---
var jwtKey = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || jwtKey.Length < 32)
{
    // HMAC-SHA256 exige uma chave de pelo menos 256 bits (32 caracteres ASCII) para ter a força de segurança nominal do algoritmo.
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
// -------------------------------------------------------

// Configuração do DbContext (PostgreSQL)
builder.Services.AddDbContext<ApplicationDbContext>(options =>
{
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection"));
    options.ConfigureWarnings(warnings => warnings.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning));
});

// Configuração do Identity
builder.Services.AddIdentity<Usuario, IdentityRole>(options =>
{
    options.Password.RequireDigit = true;
    options.Password.RequiredLength = 8;
    options.Password.RequireNonAlphanumeric = false;
    options.Password.RequireUppercase = false;
    options.Password.RequireLowercase = true;
    options.Password.RequiredUniqueChars = 4;

    // Impede duas contas com o mesmo e-mail e ativa o bloqueio por tentativas de login inválidas
    options.User.RequireUniqueEmail = true;
    options.Lockout.MaxFailedAccessAttempts = 5;
    options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
})
    .AddErrorDescriber<IdentityMensagensPortugues>()
    .AddEntityFrameworkStores<ApplicationDbContext>()
    .AddDefaultTokenProviders();

// Configuração do JWT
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
});

// Origens confiáveis: o próprio site (chamadas same-origin da web e do app mobile, que carrega
// essa mesma URL via Capacitor) e, opcionalmente, outras origens definidas em "Cors:AllowedOrigins".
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
    });

// Rate limiting por IP (mesma forma de obter o IP já usada nos bloqueios de login/esqueci-senha
// do AuthController). Um limite global generoso cobre qualquer endpoint sem precisar configurar
// rota por rota (inclui o cron público e o CRUD de churrasco); a política "registro" é mais
// restrita, especificamente contra criação em massa de contas.
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // Sem isso, a resposta 429 vem sem corpo, e o front (que sempre espera um JSON com
    // "mensagem" nas respostas de erro, igual ao bloqueio do Super Admin/esqueci-senha) cai na
    // mensagem genérica de "verifique seus dados" — confuso pra quem só caiu num limite de taxa.
    options.OnRejected = async (contexto, cancellationToken) =>
    {
        contexto.HttpContext.Response.ContentType = "application/json";
        await contexto.HttpContext.Response.WriteAsJsonAsync(
            new { mensagem = "Muitas tentativas. Aguarde um instante e tente novamente." },
            cancellationToken);
    };

    static string ObterIpParticao(HttpContext contexto) =>
        contexto.Connection.RemoteIpAddress?.ToString() ?? "desconhecido";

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

    // Política "login": o lockout do Identity (5 tentativas/15min) e o do Super Admin já travam
    // força bruta CONTRA UMA CONTA específica, mas nenhum dos dois limita o volume bruto de
    // tentativas de um mesmo IP testando MUITAS contas diferentes (credential stuffing) — sem
    // isso, o limite global de 300/min sozinho permitiria até 300 combinações de email/senha
    // por minuto vindas do mesmo IP.
    options.AddPolicy("login", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 20,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    // Política "cron": o endpoint /api/cron/scrape é [AllowAnonymous] (precisa ser público pra
    // serviços externos como cron-job.org chamarem) e só é protegido pela CRON_SECRET_KEY — sem
    // isso, o limite global de 300/min sozinho permitiria testar 300 chaves por minuto por IP.
    options.AddPolicy("cron", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));

    // Política "feedback": cada envio dispara um e-mail de notificação (via Resend) pro
    // desenvolvedor — sem um limite dedicado, um usuário autenticado poderia reenviar até 300
    // vezes/min (limite global) e gerar spam de e-mail / estourar a cota do Resend.
    options.AddPolicy("feedback", contexto =>
        RateLimitPartition.GetFixedWindowLimiter(ObterIpParticao(contexto), _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 10,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));
});

// Adicionar IHttpContextAccessor para acessar o usuário logado nos controllers
builder.Services.AddHttpContextAccessor();

// Cache em memória usado pelo AuthController para limitar tentativas de login do Super Admin
builder.Services.AddMemoryCache();

// Compressão de resposta (Brotli/Gzip) para HTML/CSS/JS estáticos e JSON da API — reduz
// bastante o tamanho transferido e acelera o carregamento, especialmente em conexões móveis.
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

// Repositórios
builder.Services.AddScoped<IPrecoProdutoRepository, PrecoProdutoRepository>();
builder.Services.AddScoped<IResultadoRepository, ResultadoRepository>();
builder.Services.AddScoped<IDicaRepository, DicaRepository>();
builder.Services.AddScoped<IContaExcluidaRepository, ContaExcluidaRepository>();
builder.Services.AddScoped<IFeedbackRepository, FeedbackRepository>();
builder.Services.AddScoped<ILogAuditoriaRepository, LogAuditoriaRepository>();
builder.Services.AddScoped<AuditLogService>();

// Scraper de supermercado (usa repositório e HttpClient via IHttpClientFactory)
builder.Services.AddHttpClient<ScraperSupermercadoService>();

// Busca as últimas issues do Sentry pro Monitor do painel admin. Timeout curto: é uma
// chamada externa opcional, não pode travar o carregamento do Monitor se o Sentry estiver lento.
builder.Services.AddHttpClient<SentryMonitorService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
});

// Busca o status da última execução do workflow de backup do banco pro Monitor do painel
// admin. Timeout curto pelo mesmo motivo do Sentry acima.
builder.Services.AddHttpClient<GitHubBackupMonitorService>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);
});

// Worker de atualização diária de preços (Singleton — BackgroundService)
builder.Services.AddHostedService<AtualizadorPrecosWorker>();

// Calculadora de churrasco (Scoped — usa repositório de preços)
builder.Services.AddScoped<ICalculadoraService, CalculadoraService>();

// Envio de e-mail via API HTTP do Resend (usado em "esqueci minha senha"). Timeout curto pra
// não repetir o travamento de ~100s que já aconteceu com o SMTP se o Resend ficar lento.
builder.Services.AddHttpClient<IEmailSender, EmailSender>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
});

// Gera e envia o link de redefinição de senha (usado pelo "esqueci minha senha" e pelo
// disparo manual do Super Admin no painel).
builder.Services.AddScoped<IPasswordResetService, PasswordResetService>();

var app = builder.Build();

// Precisa ser o primeiro middleware do pipeline: o Render entrega as requisições através de
// um proxy interno, então sem isso HttpContext.Connection.RemoteIpAddress sempre mostra o IP
// do proxy (::1 / loopback), nunca o do visitante de verdade — o que quebrava silenciosamente
// tanto o log de auditoria quanto o bloqueio por IP de força bruta do login do Super Admin e
// do "esqueci minha senha". KnownNetworks/KnownProxies são limpos porque o Render não tem um
// IP de proxy fixo conhecido; o container só é alcançável através dele, então confiar no
// X-Forwarded-For aqui é seguro.
var forwardedHeadersOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
    // O Render tem mais de um salto de proxy interno antes de chegar no container (edge
    // público + roteamento interno), então o valor mais à direita do X-Forwarded-For ainda
    // é um IP privado (10.x) do próprio Render, não o do visitante. ForwardLimit null faz
    // o middleware descascar a cadeia inteira até o IP original de verdade (o mais à
    // esquerda). Seguro porque o container só é alcançável através do proxy do Render.
    ForwardLimit = null
};
forwardedHeadersOptions.KnownNetworks.Clear();
forwardedHeadersOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedHeadersOptions);

// Precisa vir antes de qualquer middleware que gere a resposta (arquivos estáticos, controllers).
app.UseResponseCompression();

// Executa as migrações automaticamente no banco de dados
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    db.Database.Migrate();

    // Garante que todo item de PrecosFallback exista na tabela de preços (sem nunca sobrescrever
    // o que já existe — nem valores do scraper, nem ajustes manuais do Super Admin). Roda em todo
    // start; só insere o que ainda não existe. Assim, itens novos adicionados aqui no código (como
    // o Carvão) aparecem automaticamente no painel, mesmo que o banco já tenha sido semeado antes.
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

    // Semeia as dicas iniciais só uma vez (se a tabela estiver totalmente vazia). Depois
    // disso, a lista vive inteiramente no banco e é gerenciada pelo Super Admin no painel.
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

// Nota: não usamos UseForwardedHeaders/UseHttpsRedirection/UseHsts aqui — o Render já força
// HTTPS no próprio proxy antes de a requisição chegar no app, então isso seria redundante e
// exigiria configurar corretamente os headers X-Forwarded-* (risco de redirect loop se mal
// configurado atrás de um proxy sem IP fixo conhecido).

// Headers de segurança básicos (sem CSP: o front-end usa muito onclick inline, uma CSP restrita
// quebraria a interface inteira sem uma refatoração maior).
app.Use(async (context, next) =>
{
    context.Response.Headers.Append("X-Content-Type-Options", "nosniff");
    context.Response.Headers.Append("X-Frame-Options", "DENY");
    context.Response.Headers.Append("Referrer-Policy", "strict-origin-when-cross-origin");
    // Adicionado manualmente (sem app.UseHsts()) porque o Render termina o TLS antes do
    // container: Request.IsHttps chega como false aqui dentro, e o middleware nativo do HSTS
    // só envia o header quando IsHttps é true — nunca seria emitido. Como o Render já garante
    // que só chega tráfego HTTPS até aqui (ver comentário acima), é seguro emitir sempre.
    context.Response.Headers.Append("Strict-Transport-Security", "max-age=31536000");
    await next();
});

app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        // .css/.js/fontes/imagens são sempre referenciados com "?v=x.x.x" no HTML (cache-busting
        // manual já usado no projeto) — podem ser cacheados por 1 ano sem risco: uma nova versão
        // vem com uma URL diferente. O próprio .html NUNCA pode ser cacheado assim, porque é ele
        // quem contém essas URLs versionadas; sem isso o navegador nunca veria as atualizações.
        var isHtml = ctx.File.Name.EndsWith(".html", StringComparison.OrdinalIgnoreCase);
        ctx.Context.Response.Headers.Append("Cache-Control", isHtml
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

app.MapControllers();

Console.WriteLine("--- CHURRASDORA API INICIADA ---");
Console.WriteLine("Aguardando requisições da interface...");

app.Run();