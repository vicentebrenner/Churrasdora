using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System.Globalization;
using System.Threading;
using System;
using Churrasdora.Interfaces;
using Churrasdora.Business.Services;

var culturaBrasileira = new CultureInfo("pt-BR");
Thread.CurrentThread.CurrentCulture = culturaBrasileira;
Thread.CurrentThread.CurrentUICulture = culturaBrasileira;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyHeader()
              .AllowAnyMethod();
    });
});

builder.Services.AddControllers();
builder.Services.AddScoped<ICalculadoraService, CalculadoraService>();

var app = builder.Build();

app.UseCors();
app.UseAuthorization();
app.MapControllers();

Console.WriteLine("--- CHURRASDORA API INICIADA ---");
Console.WriteLine("Aguardando requisições da interface...");

app.Run();