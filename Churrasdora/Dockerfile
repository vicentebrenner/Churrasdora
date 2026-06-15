# Build stage
FROM mcr.microsoft.com/dotnet/sdk:9.0-bookworm-slim AS build
WORKDIR /src

# Copy csproj and restore dependencies
COPY ["Churrasdora.csproj", "./"]
RUN dotnet restore "Churrasdora.csproj"

# Copy all source files and publish
COPY . .
RUN dotnet publish "Churrasdora.csproj" -c Release -o /app/publish /p:UseAppHost=false

# Runtime stage
FROM mcr.microsoft.com/dotnet/aspnet:9.0-bookworm-slim AS final
WORKDIR /app
COPY --from=build /app/publish .

# Render exposes and listens on port 10000 by default, or detects EXPOSE.
# Let's set the ASP.NET Core URL to port 8080 which is default for .NET 9 containers.
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "Churrasdora.dll"]
