using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace AutoMaster.Tests;

/// <summary>
/// Автопроверка требований ТЗ (docs/TZ_backend.md). Имя теста начинается с ID требования.
/// </summary>
[Collection("api")]
public class TzComplianceTests
{
    private readonly ApiFixture _api;
    private static int _seq;

    public TzComplianceTests(ApiFixture api) => _api = api;

    private static string UniquePhone() => $"+99299{Interlocked.Increment(ref _seq) + Random.Shared.Next(1000000, 9000000):D7}";
    private static string UniquePlate() => $"T{Random.Shared.Next(100000, 999999)} TJ";

    private static object NewOrder(string phone, string plate, decimal labor = 500, decimal parts = 100, string name = "Тест Клиентов") => new
    {
        customerName = name, customerPhone = phone, vehicleMake = "Toyota", vehicleModel = "Camry",
        licensePlate = plate, vin = (string?)null, mileage = 95000, serviceDescription = "Замена масла",
        mechanicId = (Guid?)null, priority = "Normal", laborCost = labor, partsCost = parts, note = "=HYPERLINK(\"x\")"
    };

    private static async Task<JsonElement> Read(HttpResponseMessage res)
    {
        var body = await res.Content.ReadAsStringAsync();
        Assert.True(res.IsSuccessStatusCode, $"{(int)res.StatusCode}: {body}");
        return JsonDocument.Parse(body).RootElement.Clone();
    }

    // ---------- NFR ----------

    [Fact]
    public async Task BE_NFR_14_HealthCheck()
    {
        var res = await _api.CreateClient().GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Theory]
    [InlineData("/api/orders")]
    [InlineData("/api/customers")]
    [InlineData("/api/bi/summary")]
    [InlineData("/api/equipment")]
    [InlineData("/api/notifications")]
    public async Task BE_NFR_03_AnonymousIsRejected(string url)
    {
        var res = await _api.CreateClient().GetAsync(url);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Theory]
    [InlineData("Client", "/api/analytics/forecast")]
    [InlineData("Client", "/api/customers")]
    [InlineData("Mechanic", "/api/marketing/stats")]
    [InlineData("Mechanic", "/api/finance/stats")]
    [InlineData("Accountant", "/api/ai/predictive")]
    [InlineData("Manager", "/api/settings")]
    [InlineData("Admin", "/api/portal/me")]
    public async Task BE_NFR_03_RoleMatrixForbids(string role, string url)
    {
        var res = await (await _api.ClientAs(role)).GetAsync(url);
        Assert.Equal(HttpStatusCode.Forbidden, res.StatusCode);
    }

    [Theory]
    [InlineData("Accountant", "/api/mechanics")] // раньше бухгалтер получал 403 на своей странице
    [InlineData("Mechanic", "/api/digital-twin")]
    [InlineData("Client", "/api/portal/me")]
    public async Task BE_NFR_03_RoleMatrixAllows(string role, string url)
    {
        var res = await (await _api.ClientAs(role)).GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task BE_NFR_04_LockoutAfterFiveFailures()
    {
        // Отдельный пользователь, чтобы блокировка не мешала другим тестам
        var email = $"lock{Guid.NewGuid():N}@test.tj";
        _api.Db(db =>
        {
            db.Users.Add(new AutoMaster.Domain.Entities.User
            {
                Email = email, FullName = "Lockout Test", Role = AutoMaster.Domain.Enums.UserRole.Manager,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("Correct123!", 4)
            });
            return db.SaveChanges();
        });

        var c = _api.CreateClient();
        for (var i = 0; i < 5; i++)
            await c.PostAsJsonAsync("/api/auth/login", new { email, password = "wrong" });
        var res = await c.PostAsJsonAsync("/api/auth/login", new { email, password = "Correct123!" });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        var error = (await res.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString();
        Assert.Contains("попыток", error);
    }

    [Fact]
    public async Task BE_NFR_02_RefreshTokenIsHashedAndRotated()
    {
        var c = _api.CreateClient(); // клиент хранит cookie
        (await c.PostAsJsonAsync("/api/auth/login", new { email = "accountant@automaster.tj", password = "Account123!" })).EnsureSuccessStatusCode();
        var stored = _api.Db(db => db.Users.Single(u => u.Email == "accountant@automaster.tj").RefreshToken);
        Assert.Matches("^[0-9A-F]{64}$", stored!); // SHA-256 hex, не сам токен

        var first = await c.PostAsync("/api/auth/refresh", null);
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.NotEqual(stored, _api.Db(db => db.Users.Single(u => u.Email == "accountant@automaster.tj").RefreshToken));
    }

    [Fact]
    public async Task BE_NFR_07_InternalErrorsAreHidden()
    {
        var admin = await _api.ClientAs("Admin");
        var res = await admin.PostAsync("/api/data/import", new StringContent("[1,2,3]", Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode); // бизнес-ошибка — понятный текст
        var body = await res.Content.ReadAsStringAsync();
        Assert.DoesNotContain("Exception", body);
        Assert.DoesNotContain("   at ", body);
    }

    [Fact]
    public async Task BE_NFR_08_SecurityHeaders()
    {
        var res = await (await _api.ClientAs("Admin")).GetAsync("/api/settings");
        Assert.Equal("nosniff", res.Headers.GetValues("X-Content-Type-Options").Single());
        Assert.Equal("DENY", res.Headers.GetValues("X-Frame-Options").Single());
        Assert.True(res.Headers.Contains("Content-Security-Policy"));
    }

    [Fact]
    public async Task BE_NFR_13_MutationsAreAudited()
    {
        var admin = await _api.ClientAs("Admin");
        await Read(await admin.PostAsJsonAsync("/api/equipment", new { name = "Стенд аудита", intervalDays = 30 }));
        var logs = await Read(await admin.GetAsync("/api/audit/logs"));
        Assert.Contains(logs.EnumerateArray(), l => l.GetProperty("objectType").GetString() == "Оборудование"
                                                && l.GetProperty("action").GetString()!.StartsWith("Создание"));
    }

    // ---------- Дашборд ----------

    [Fact]
    public async Task BE_DASH_06_AiDirectorInsights()
    {
        var acc = await _api.ClientAs("Accountant");
        var insights = await Read(await acc.GetAsync("/api/dashboard/insights"));
        Assert.True(insights.GetArrayLength() >= 2);
        Assert.Contains(insights.EnumerateArray(), i => i.GetProperty("text").GetString()!.Contains("Загрузка мастеров"));
    }

    [Fact]
    public async Task BE_DASH_04_RecentOrders()
    {
        var res = await Read(await (await _api.ClientAs("Accountant")).GetAsync("/api/dashboard/recent-orders?take=5"));
        Assert.Equal(5, res.GetArrayLength());
    }

    // ---------- Заказы ----------

    [Fact]
    public async Task BE_ORD_10_CompletionCountsOnceAndCreatesIncome()
    {
        var admin = await _api.ClientAs("Admin");
        var phone = UniquePhone();
        var order = await Read(await admin.PostAsJsonAsync("/api/orders", NewOrder(phone, UniquePlate(), 900, 100)));
        var id = order.GetProperty("id").GetGuid();
        var number = order.GetProperty("orderNumber").GetString();

        await Read(await admin.PatchAsJsonAsync($"/api/orders/{id}/status", new { status = "Completed" }));
        await Read(await admin.PatchAsJsonAsync($"/api/orders/{id}/status", new { status = "Ready" }));
        await Read(await admin.PatchAsJsonAsync($"/api/orders/{id}/status", new { status = "Completed" }));

        var (points, spent, incomes) = _api.Db(db =>
        {
            var c = db.Customers.Single(x => x.Phone == phone);
            return (c.LoyaltyPoints, c.TotalSpent, db.Transactions.Count(t => t.Description.Contains(number!)));
        });
        Assert.Equal(10, points);      // 1000 TJS / 100, начислено один раз
        Assert.Equal(1000m, spent);
        Assert.Equal(1, incomes);      // доход создан один раз
    }

    [Fact]
    public async Task BE_ORD_03_SameStatusIsRejected()
    {
        var admin = await _api.ClientAs("Admin");
        var order = await Read(await admin.PostAsJsonAsync("/api/orders", NewOrder(UniquePhone(), UniquePlate())));
        var res = await admin.PatchAsJsonAsync($"/api/orders/{order.GetProperty("id").GetGuid()}/status", new { status = "Intake" });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task BE_ORD_09_OrderPdf()
    {
        var admin = await _api.ClientAs("Admin");
        var order = await Read(await admin.PostAsJsonAsync("/api/orders", NewOrder(UniquePhone(), UniquePlate())));
        var res = await (await _api.ClientAs("Accountant")).GetAsync($"/api/orders/{order.GetProperty("id").GetGuid()}/pdf");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("application/pdf", res.Content.Headers.ContentType!.MediaType);
        Assert.StartsWith("%PDF", Encoding.ASCII.GetString((await res.Content.ReadAsByteArrayAsync())[..4]));
    }

    [Fact]
    public async Task BE_ORD_08_CsvHasBomAndNoFormulaInjection()
    {
        var admin = await _api.ClientAs("Admin");
        var phone = UniquePhone();
        await Read(await admin.PostAsJsonAsync("/api/orders", NewOrder(phone, UniquePlate(), name: "=cmd|' /C calc'!A0")));

        var bytes = await (await _api.ClientAs("Accountant")).GetByteArrayAsync("/api/orders/export/csv");
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);
        var csv = Encoding.UTF8.GetString(bytes);
        Assert.DoesNotContain(",=cmd", csv);
        Assert.Contains("'=cmd", csv);
    }

    // ---------- Расписание ----------

    [Fact]
    public async Task BE_SCH_04_BookingConvertsToOrder_AndSlotIsExclusive()
    {
        var manager = await _api.ClientAs("Manager");
        var date = DateTime.UtcNow.AddHours(5).AddDays(3).ToString("yyyy-MM-dd");
        var phone = UniquePhone();
        var booking = await Read(await manager.PostAsJsonAsync("/api/bookings",
            new { customerName = "Запись Тестова", phone, date, time = "15:00", service = "Диагностика" }));

        var dup = await manager.PostAsJsonAsync("/api/bookings",
            new { customerName = "Другой", phone = UniquePhone(), date, time = "15:00", service = "Масло" });
        Assert.Equal(HttpStatusCode.BadRequest, dup.StatusCode);

        var id = booking.GetProperty("id").GetGuid();
        var order = await Read(await manager.PostAsJsonAsync($"/api/bookings/{id}/convert", NewOrder(phone, UniquePlate())));
        Assert.Equal("Intake", order.GetProperty("status").GetString());
        Assert.Equal("Converted", _api.Db(db => db.Bookings.Single(b => b.Id == id).Status.ToString()));

        var again = await manager.PostAsJsonAsync($"/api/bookings/{id}/convert", NewOrder(phone, UniquePlate()));
        Assert.Equal(HttpStatusCode.BadRequest, again.StatusCode);
    }

    // ---------- Мастера ----------

    [Fact]
    public async Task BE_MEC_03_PayrollIsSalaryPlusThreePercent()
    {
        var acc = await _api.ClientAs("Accountant");
        var mechanics = await Read(await acc.GetAsync("/api/mechanics"));
        var m = mechanics.EnumerateArray().First();
        var p = await Read(await acc.GetAsync($"/api/mechanics/{m.GetProperty("id").GetGuid()}/payroll"));
        var salary = p.GetProperty("salary").GetDecimal();
        var revenue = p.GetProperty("revenue").GetDecimal();
        Assert.Equal(salary + Math.Round(revenue * 0.03m, 2), p.GetProperty("total").GetDecimal());
    }

    // ---------- Операции ----------

    [Fact]
    public async Task BE_OPS_02_EquipmentMaintenance()
    {
        var admin = await _api.ClientAs("Admin");
        var overdueDate = DateTime.UtcNow.AddDays(-45).ToString("yyyy-MM-dd");
        var e = await Read(await admin.PostAsJsonAsync("/api/equipment", new { name = "Шиномонтажный станок", intervalDays = 30, lastServicedAt = overdueDate }));
        Assert.True(e.GetProperty("isOverdue").GetBoolean());

        var serviced = await Read(await admin.PostAsync($"/api/equipment/{e.GetProperty("id").GetGuid()}/service", null));
        Assert.False(serviced.GetProperty("isOverdue").GetBoolean());
        Assert.Equal(30, serviced.GetProperty("daysLeft").GetInt32());
    }

    [Fact]
    public async Task BE_OPS_01_ChecklistReset()
    {
        var manager = await _api.ClientAs("Manager");
        var items = await Read(await manager.GetAsync("/api/checklists/open"));
        var first = items[0].GetProperty("id").GetGuid();
        await Read(await manager.PatchAsync($"/api/checklists/open/{first}", null));
        var reset = await Read(await manager.PostAsync("/api/checklists/open/reset", null));
        Assert.All(reset.EnumerateArray(), i => Assert.False(i.GetProperty("isDone").GetBoolean()));
    }

    // ---------- QR ----------

    [Fact]
    public async Task BE_QR_04_SignedQrCannotBeForged()
    {
        var admin = await _api.ClientAs("Admin");
        var promo = await Read(await admin.PostAsJsonAsync("/api/qr/promo", new { code = "NAVRUZ25" }));
        var payload = promo.GetProperty("payload").GetString()!;
        var anon = _api.CreateClient();

        var ok = await Read(await anon.PostAsJsonAsync("/api/qr/verify", new { payload }));
        Assert.True(ok.GetProperty("isValid").GetBoolean());

        // Подменяем скидку 25% → 90% в теле, подпись оставляем
        var parts = payload.Split('.');
        var body = Encoding.UTF8.GetString(Convert.FromBase64String(parts[1].Replace('-', '+').Replace('_', '/').PadRight((parts[1].Length + 3) / 4 * 4, '=')));
        var forgedBody = Convert.ToBase64String(Encoding.UTF8.GetBytes(body.Replace("25%", "90%"))).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var forged = await Read(await anon.PostAsJsonAsync("/api/qr/verify", new { payload = $"{parts[0]}.{forgedBody}.{parts[2]}" }));
        Assert.False(forged.GetProperty("isValid").GetBoolean());
    }

    // ---------- Импорт ----------

    [Fact]
    public async Task BE_SET_02_ImportsMockupBackupAndIsIdempotent()
    {
        var admin = await _api.ClientAs("Admin");
        var phone = "+992 93 777 " + Random.Shared.Next(1000, 9999);
        var plate = UniquePlate();
        var mockup = $$"""
        {
          "customers": [{ "id": 1, "name": "Импорт Макетов", "phone": "{{phone}}", "status": "vip", "points": 850, "totalPaid": 18500 }],
          "vehicles": [{ "id": 1, "make": "BMW", "model": "320i", "year": 2018, "plate": "{{plate}}", "vin": "WBA8C9G56JNU12345", "mileage": 112000, "owner": "Импорт Макетов" }],
          "parts": [{ "name": "Фильтр импорта", "sku": "IMP-{{plate}}", "category": "Фильтры", "qty": 5, "minQty": 10, "cost": 12, "price": 25 }],
          "transactions": [{ "type": "expense", "amount": 777, "desc": "Импорт {{plate}}", "category": "Аренда", "date": "2026-01-15" }],
          "orders": [{ "id": 1 }]
        }
        """;
        var first = await Read(await admin.PostAsync("/api/data/import", new StringContent(mockup, Encoding.UTF8, "application/json")));
        Assert.Equal(1, first.GetProperty("customers").GetInt32());
        Assert.Equal(1, first.GetProperty("vehicles").GetInt32());
        Assert.Equal(1, first.GetProperty("parts").GetInt32());
        Assert.Equal(1, first.GetProperty("transactions").GetInt32());
        Assert.NotEmpty(first.GetProperty("warnings").EnumerateArray()); // заказы не импортируются

        var second = await Read(await admin.PostAsync("/api/data/import", new StringContent(mockup, Encoding.UTF8, "application/json")));
        Assert.Equal(0, second.GetProperty("customers").GetInt32());
        Assert.Equal(4, second.GetProperty("skipped").GetInt32());

        var vip = _api.Db(db => db.Customers.Single(c => c.FullName == "Импорт Макетов").Status.ToString());
        Assert.Equal("Vip", vip);
    }

    // ---------- Модули: smoke ----------

    [Theory]
    [InlineData("/api/analytics/popular-services")]
    [InlineData("/api/analytics/heatmap")]
    [InlineData("/api/analytics/forecast")]
    [InlineData("/api/ai/predictive")]
    [InlineData("/api/marketing/stats")]
    [InlineData("/api/digital-twin")]
    [InlineData("/api/bi/summary")]
    [InlineData("/api/notifications")]
    [InlineData("/api/warehouse/stats")]
    [InlineData("/api/finance/chart")]
    [InlineData("/api/orders/sla-violations")]
    [InlineData("/api/reports/daily/pdf?date=2026-11-20")]
    public async Task Modules_RespondOk(string url)
    {
        var res = await (await _api.ClientAs("Admin")).GetAsync(url);
        Assert.True(res.IsSuccessStatusCode, $"{url} → {(int)res.StatusCode}: {await res.Content.ReadAsStringAsync()}");
    }
}
