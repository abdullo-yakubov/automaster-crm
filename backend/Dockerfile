# AutoMaster API — многоэтапная сборка
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Сначала только проекты — слой restore кешируется, пока не меняются зависимости
COPY AutoMaster.slnx ./
COPY AutoMaster.Domain/AutoMaster.Domain.csproj AutoMaster.Domain/
COPY AutoMaster.Application/AutoMaster.Application.csproj AutoMaster.Application/
COPY AutoMaster.Infrastructure/AutoMaster.Infrastructure.csproj AutoMaster.Infrastructure/
COPY AutoMaster.API/AutoMaster.API.csproj AutoMaster.API/
RUN dotnet restore AutoMaster.API/AutoMaster.API.csproj

COPY AutoMaster.Domain/ AutoMaster.Domain/
COPY AutoMaster.Application/ AutoMaster.Application/
COPY AutoMaster.Infrastructure/ AutoMaster.Infrastructure/
COPY AutoMaster.API/ AutoMaster.API/
RUN dotnet publish AutoMaster.API/AutoMaster.API.csproj -c Release -o /app --no-restore /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app ./
# Логи пишутся в /app/logs — каталог должен принадлежать непривилегированному пользователю
RUN mkdir -p /app/logs && chown -R $APP_UID /app/logs
USER $APP_UID
ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_RUNNING_IN_CONTAINER=true
EXPOSE 8080
ENTRYPOINT ["dotnet", "AutoMaster.API.dll"]
