# syntax=docker/dockerfile:1

# Build stage: restore first so a source-only change does not re-download every package.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY global.json ./
COPY src/MediPassPlus.Domain/MediPassPlus.Domain.csproj src/MediPassPlus.Domain/
COPY src/MediPassPlus.Application/MediPassPlus.Application.csproj src/MediPassPlus.Application/
COPY src/MediPassPlus.Infrastructure/MediPassPlus.Infrastructure.csproj src/MediPassPlus.Infrastructure/
COPY src/MediPassPlus.Api/MediPassPlus.Api.csproj src/MediPassPlus.Api/
RUN dotnet restore src/MediPassPlus.Api/MediPassPlus.Api.csproj

COPY src/ src/
RUN dotnet publish src/MediPassPlus.Api/MediPassPlus.Api.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore \
    /p:UseAppHost=false

# Runtime stage: the SDK is not part of the shipped image.
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

# curl is the health probe. The key ring and report storage are volumes mounted here; the API runs as the
# non-root `app` user that the .NET 8+ images already define.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /var/medipass/keys /var/medipass/reports \
    && chown -R app:app /var/medipass

COPY --from=build --chown=app:app /app/publish ./

USER app
ENV ASPNETCORE_URLS=http://+:8080 \
    DOTNET_RUNNING_IN_CONTAINER=true

EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
    CMD curl --fail --silent --show-error http://localhost:8080/health || exit 1

ENTRYPOINT ["dotnet", "MediPassPlus.Api.dll"]
