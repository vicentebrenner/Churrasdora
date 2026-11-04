# Imagens oficiais da Microsoft (Ubuntu 24.04, a mesma base de antes): SDK só para compilar, runtime só para rodar.
FROM mcr.microsoft.com/dotnet/sdk:10.0-noble AS build
WORKDIR /src

# Restaura em uma camada própria: só refaz quando o .csproj muda.
COPY ["Churrasdora.csproj", "./"]
RUN dotnet restore "Churrasdora.csproj"

COPY . .
RUN dotnet publish "Churrasdora.csproj" -c Release -o /app/publish --no-restore -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble AS final
WORKDIR /app
COPY --from=build /app/publish .

# Usuário sem privilégios que a imagem já traz.
USER app

ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "Churrasdora.dll"]
