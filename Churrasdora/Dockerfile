# Build stage
FROM ubuntu:24.04 AS build
WORKDIR /src

# Install dependencies
RUN apt-get update && apt-get install -y wget libicu-dev && rm -rf /var/lib/apt/lists/*

# Install .NET SDK 10.0 using dotnet-install.sh
RUN wget https://dot.net/v1/dotnet-install.sh -O dotnet-install.sh && \
    chmod +x dotnet-install.sh && \
    ./dotnet-install.sh --channel 10.0 --install-dir /usr/share/dotnet

# Add dotnet to PATH
ENV PATH="/usr/share/dotnet:${PATH}"
ENV DOTNET_ROOT="/usr/share/dotnet"

# Copy csproj and restore dependencies
COPY ["Churrasdora.csproj", "./"]
RUN dotnet restore "Churrasdora.csproj"

# Copy all source files and publish
COPY . .
RUN dotnet publish "Churrasdora.csproj" -c Release -o /app/publish /p:UseAppHost=false

# Runtime stage
FROM ubuntu:24.04 AS final
WORKDIR /app

# Install runtime dependencies
RUN apt-get update && apt-get install -y wget libicu-dev && rm -rf /var/lib/apt/lists/*

# Install ASP.NET Core Runtime 10.0 using dotnet-install.sh
RUN wget https://dot.net/v1/dotnet-install.sh -O dotnet-install.sh && \
    chmod +x dotnet-install.sh && \
    ./dotnet-install.sh --channel 10.0 --runtime aspnetcore --install-dir /usr/share/dotnet

# Add dotnet to PATH
ENV PATH="/usr/share/dotnet:${PATH}"
ENV DOTNET_ROOT="/usr/share/dotnet"

COPY --from=build /app/publish .

# Usuário sem privilégios (já existe na imagem do Ubuntu 24.04).
USER ubuntu

# Render exposes and listens on port 10000 by default, or detects EXPOSE.
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "Churrasdora.dll"]
