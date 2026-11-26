using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using AutoMaster.Infrastructure.Data;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace AutoMaster.Tests;

/// <summary>
/// Поднимает API целиком (WebApplicationFactory) на ОТДЕЛЬНОЙ БД, пересоздаваемой на каждый прогон.
/// Строка подключения: переменная окружения AUTOMASTER_TEST_DB, иначе — из appsettings.Development.json API
/// с заменой имени БД на automaster_autotests. Рабочая БД не затрагивается.
/// </summary>
public class ApiFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    private const string TestDbName = "automaster_autotests";
    private readonly Dictionary<string, string> _tokens = new();

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static string ConnectionString { get; } = ResolveConnectionString();

    private static string ResolveConnectionString()
    {
        var env = Environment.GetEnvironmentVariable("AUTOMASTER_TEST_DB");
        if (!string.IsNullOrWhiteSpace(env)) return env;

        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "AutoMaster.slnx"))) dir = dir.Parent;
        var devSettings = dir is null ? null : Path.Combine(dir.FullName, "AutoMaster.API", "appsettings.Development.json");
        if (devSettings is null || !File.Exists(devSettings))
            throw new InvalidOperationException("Задайте AUTOMASTER_TEST_DB или создайте appsettings.Development.json");

        using var doc = JsonDocument.Parse(File.ReadAllText(devSettings));
        var cs = doc.RootElement.GetProperty("ConnectionStrings").GetProperty("DefaultConnection").GetString()!;
        return Regex.Replace(cs, @"Database=[^;]+", $"Database={TestDbName}");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development"); // демо-данные сидера
        builder.UseSetting("ConnectionStrings:DefaultConnection", ConnectionString);
        builder.UseSetting("RateLimiting:AuthPermitLimit", "1000");
    }

    public async Task InitializeAsync()
    {
        // Чистая БД на каждый прогон
        var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(ConnectionString).Options;
        await using (var db = new AppDbContext(options))
            await db.Database.EnsureDeletedAsync();

        _ = Server; // старт хоста → миграции + сидер
    }

    async Task IAsyncLifetime.DisposeAsync() => await DisposeAsync();

    public async Task<HttpClient> ClientAs(string role)
    {
        if (!_tokens.TryGetValue(role, out var token))
        {
            var (email, password) = role switch
            {
                "Admin" => ("admin@automaster.tj", "Admin123!"),
                "Manager" => ("manager@automaster.tj", "Manager123!"),
                "Mechanic" => ("mechanic@automaster.tj", "Mechanic123!"),
                "Accountant" => ("accountant@automaster.tj", "Account123!"),
                "Client" => ("client@automaster.tj", "Client123!"),
                _ => throw new ArgumentException(role)
            };
            var res = await CreateClient().PostAsJsonAsync("/api/auth/login", new { email, password });
            res.EnsureSuccessStatusCode();
            token = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("accessToken").GetString()!;
            _tokens[role] = token;
        }
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    public T Db<T>(Func<AppDbContext, T> query)
    {
        using var scope = Services.CreateScope();
        return query(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}

[CollectionDefinition("api")]
public class ApiCollection : ICollectionFixture<ApiFixture>;
