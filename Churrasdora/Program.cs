using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System.Globalization;
using System.Threading;
using System;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Churrasdora.Interfaces;
using Churrasdora.Business.Services;
using Churrasdora.Business.Models;
using Churrasdora.Data;
using Microsoft.Extensions.Configuration;

var culturaBrasileira = new CultureInfo("pt-BR");
AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);
Thread.CurrentThread.CurrentCulture = culturaBrasileira;
Thread.CurrentThread.CurrentUICulture = culturaBrasileira;

var builder = WebApplication.CreateBuilder(args);

// Configuração do DbContext (PostgreSQL)
builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));


builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
    });


builder.Services.AddScoped<ICalculadoraService, CalculadoraService>();

var app = builder.Build();

// Executa as migrações automaticamente no banco de dados
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
    db.Database.Migrate();
}

app.UseDefaultFiles();
app.UseStaticFiles();

app.UseCors();

app.UseAuthorization();

app.MapControllers();

Console.WriteLine("--- CHURRASDORA API INICIADA ---");
Console.WriteLine("Aguardando requisições da interface...");

app.Run();