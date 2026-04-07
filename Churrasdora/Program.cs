using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using System.Globalization;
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

var app = builder.Build();

app.UseCors();
app.UseAuthorization();
app.MapControllers();

Console.WriteLine("--- CHURRASDORA API INICIADA ---");
Console.WriteLine("Aguardando requisições da interface...");

app.Run();