using System.Globalization;
using System.Text.Json;
using AutoMaster.Application.DTOs;
using AutoMaster.Application.Interfaces;
using AutoMaster.Domain.Entities;
using AutoMaster.Domain.Enums;
using AutoMaster.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace AutoMaster.Infrastructure.Services;

public class SettingsService : ISettingsService
{
    private readonly AppDbContext _db;

    public SettingsService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<SettingsDto> GetSettingsAsync()
    {
        var settings = await GetOrCreateAsync();
        return ToDto(settings);
    }

    public async Task<SettingsDto> UpdateSettingsAsync(UpdateSettingsRequest request)
    {
        var settings = await GetOrCreateAsync();
        settings.ServiceName = request.ServiceName;
        settings.Address = request.Address;
        settings.Phone = request.Phone;
        settings.Currency = request.Currency;
        settings.Theme = request.Theme;
        settings.Language = request.Language;
        settings.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return ToDto(settings);
    }

    public async Task<DataExportDto> ExportDataAsync()
    {
        // Явные проекции: наружу не уходят служебные поля и навигации.
        return new DataExportDto(
            DateTime.UtcNow,
            await _db.Customers.AsNoTracking().Select(c => new { c.Id, c.FullName, c.Phone, c.Email, c.Birthday, Status = c.Status.ToString(), c.LoyaltyPoints, c.TotalSpent, c.Note, c.CreatedAt }).ToListAsync(),
            await _db.Vehicles.AsNoTracking().Select(v => new { v.Id, v.CustomerId, v.Make, v.Model, v.Year, v.LicensePlate, v.VIN, v.Mileage }).ToListAsync(),
            await _db.Orders.AsNoTracking().Select(o => new { o.Id, o.OrderNumber, o.CustomerId, o.VehicleId, o.MechanicId, o.ServiceDescription, Status = o.Status.ToString(), Priority = o.Priority.ToString(), o.LaborCost, o.PartsCost, o.TotalCost, o.Note, o.CreatedAt, o.CompletedAt }).ToListAsync(),
            await _db.Mechanics.AsNoTracking().Select(m => new { m.Id, m.FullName, m.Phone, Specialization = m.Specialization.ToString(), Level = m.Level.ToString(), m.Salary, m.Rating, m.IsActive }).ToListAsync(),
            await _db.Parts.AsNoTracking().Select(p => new { p.Id, p.Name, p.Sku, Category = p.Category.ToString(), p.Quantity, p.MinQuantity, p.PurchasePrice, p.SalePrice }).ToListAsync(),
            await _db.Transactions.AsNoTracking().Select(t => new { t.Id, Type = t.Type.ToString(), t.Amount, t.Description, t.Category, t.Date }).ToListAsync(),
            ToDto(await GetOrCreateAsync()));
    }

    private const int MaxImportItems = 10_000;

    private static readonly Dictionary<string, MechanicSpecialization> SpecRu = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Двигатель"] = MechanicSpecialization.Engine, ["Подвеска"] = MechanicSpecialization.Suspension,
        ["Электрика"] = MechanicSpecialization.Electrical, ["Кузов"] = MechanicSpecialization.Body,
        ["Универсал"] = MechanicSpecialization.General,
    };

    private static readonly Dictionary<string, PartCategory> CategoryRu = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Фильтры"] = PartCategory.Filters, ["Масла"] = PartCategory.Oils, ["Тормоза"] = PartCategory.Brakes,
        ["Подвеска"] = PartCategory.Suspension, ["Двигатель"] = PartCategory.Engine, ["Электрика"] = PartCategory.Electrical,
        ["Кузов"] = PartCategory.Body, ["Расходники"] = PartCategory.Consumables,
    };

    /// <summary>
    /// Импорт с объединением: существующие записи (по телефону, госномеру, артикулу, имени мастера) не перезаписываются.
    /// Понимает формат экспорта AutoMaster и бэкап старого HTML-макета (exportAllData).
    /// </summary>
    public async Task<ImportResultDto> ImportDataAsync(JsonElement data)
    {
        if (data.ValueKind != JsonValueKind.Object) throw new InvalidOperationException("Ожидается JSON-объект");
        var warnings = new List<string>();
        int customers = 0, vehicles = 0, mechanics = 0, parts = 0, transactions = 0, skipped = 0;

        await using var tx = await _db.Database.BeginTransactionAsync();

        // --- Клиенты ---
        var phones = (await _db.Customers.Select(c => c.Phone).ToListAsync()).ToHashSet();
        foreach (var el in Items(data, "customers"))
        {
            var name = Str(el, "fullName", "name");
            var phone = NormalizePhone(Str(el, "phone"));
            if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(phone) || !phones.Add(phone)) { skipped++; continue; }
            var status = Str(el, "status")?.ToLowerInvariant() switch
            {
                "vip" => CustomerStatus.Vip,
                "corporate" => CustomerStatus.Corporate,
                _ => CustomerStatus.Regular
            };
            var id = Guid.TryParse(Str(el, "id"), out var g) && !await _db.Customers.AnyAsync(c => c.Id == g) ? g : Guid.NewGuid();
            _db.Customers.Add(new Customer
            {
                Id = id, FullName = Trim(name, 200), Phone = phone, Email = Trim(Str(el, "email"), 200),
                Status = status, LoyaltyPoints = Math.Max(0, Int(el, "loyaltyPoints", "points")),
                TotalSpent = Math.Max(0, Dec(el, "totalSpent", "totalPaid")), Note = Trim(Str(el, "note"), 1000)
            });
            customers++;
        }
        await _db.SaveChangesAsync();

        // --- Автомобили (владелец — по customerId или по имени из макета) ---
        var plates = (await _db.Vehicles.Select(v => v.LicensePlate).ToListAsync()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var customerIds = (await _db.Customers.Select(c => c.Id).ToListAsync()).ToHashSet();
        var byName = (await _db.Customers.Select(c => new { c.Id, c.FullName }).ToListAsync())
            .GroupBy(c => c.FullName).ToDictionary(g => g.Key, g => g.First().Id);
        foreach (var el in Items(data, "vehicles"))
        {
            var plate = Str(el, "licensePlate", "plate")?.Trim().ToUpperInvariant();
            if (string.IsNullOrWhiteSpace(plate) || plates.Contains(plate)) { skipped++; continue; }
            Guid? owner = Guid.TryParse(Str(el, "customerId"), out var cid) && customerIds.Contains(cid) ? cid
                : Str(el, "owner") is { } ownerName && byName.TryGetValue(ownerName, out var oid) ? oid : null;
            if (owner is null) { skipped++; warnings.Add($"Авто {plate}: владелец не найден"); continue; }
            plates.Add(plate);
            _db.Vehicles.Add(new Vehicle
            {
                CustomerId = owner.Value, Make = Trim(Str(el, "make"), 50) ?? "—", Model = Trim(Str(el, "model"), 50) ?? "—",
                Year = Int(el, "year") is var y && y is > 1950 and < 2100 ? y : DateTime.UtcNow.Year,
                LicensePlate = plate, VIN = Trim(Str(el, "vin", "VIN"), 32), Mileage = Math.Max(0, Int(el, "mileage"))
            });
            vehicles++;
        }

        // --- Мастера ---
        var mechNames = (await _db.Mechanics.Select(m => m.FullName).ToListAsync()).ToHashSet();
        foreach (var el in Items(data, "mechanics"))
        {
            var name = Str(el, "fullName", "name");
            if (string.IsNullOrWhiteSpace(name) || !mechNames.Add(name)) { skipped++; continue; }
            var specRaw = Str(el, "specialization", "spec") ?? "";
            var spec = Enum.TryParse<MechanicSpecialization>(specRaw, true, out var sp) ? sp : SpecRu.GetValueOrDefault(specRaw, MechanicSpecialization.General);
            var level = Enum.TryParse<MechanicLevel>(Str(el, "level"), true, out var lv) ? lv : MechanicLevel.Middle;
            _db.Mechanics.Add(new Mechanic
            {
                FullName = Trim(name, 200)!, Phone = Trim(Str(el, "phone"), 30), Specialization = spec, Level = level,
                Salary = Math.Max(0, Dec(el, "salary")), Rating = Math.Clamp(Dec(el, "rating"), 0, 5)
            });
            mechanics++;
        }

        // --- Запчасти ---
        var skus = (await _db.Parts.Select(p => p.Sku).ToListAsync()).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var el in Items(data, "parts"))
        {
            var name = Str(el, "name");
            var sku = Str(el, "sku");
            if (string.IsNullOrWhiteSpace(name)) { skipped++; continue; }
            sku = string.IsNullOrWhiteSpace(sku) ? $"IMP-{Guid.NewGuid():N}"[..12].ToUpperInvariant() : sku.Trim();
            if (!skus.Add(sku)) { skipped++; continue; }
            var catRaw = Str(el, "category") ?? "";
            var cat = Enum.TryParse<PartCategory>(catRaw, true, out var pc) ? pc : CategoryRu.GetValueOrDefault(catRaw, PartCategory.Consumables);
            _db.Parts.Add(new Part
            {
                Id = Guid.NewGuid(), Name = Trim(name, 200)!, Sku = Trim(sku, 50)!, Category = cat,
                Quantity = Math.Max(0, Int(el, "quantity", "qty")), MinQuantity = Math.Max(0, Int(el, "minQuantity", "minQty")),
                PurchasePrice = Math.Max(0, Dec(el, "purchasePrice", "cost")), SalePrice = Math.Max(0, Dec(el, "salePrice", "price"))
            });
            parts++;
        }

        // --- Транзакции (дубликаты по дате+сумме+описанию пропускаются) ---
        var existingTx = (await _db.Transactions.Select(t => new { t.Date, t.Amount, t.Description }).ToListAsync())
            .Select(t => $"{t.Date}|{t.Amount:0.00}|{t.Description}").ToHashSet();
        foreach (var el in Items(data, "transactions"))
        {
            var amount = Dec(el, "amount");
            var desc = Trim(Str(el, "description", "desc"), 500) ?? "";
            if (amount <= 0 || !DateOnly.TryParse(Str(el, "date"), out var date)) { skipped++; continue; }
            if (!existingTx.Add($"{date}|{amount:0.00}|{desc}")) { skipped++; continue; }
            var type = Str(el, "type")?.ToLowerInvariant() == "expense" ? TransactionType.Expense : TransactionType.Income;
            _db.Transactions.Add(new Transaction
            {
                Id = Guid.NewGuid(), Type = type, Amount = amount, Description = desc,
                Category = Trim(Str(el, "category"), 100) ?? "Прочее", Date = date
            });
            transactions++;
        }

        if (Items(data, "orders").Any())
            warnings.Add("Заказы не импортируются (связаны с клиентами, авто и мастерами) — перенесите их вручную или через API.");

        await _db.SaveChangesAsync();
        await tx.CommitAsync();
        return new ImportResultDto(customers, vehicles, mechanics, parts, transactions, skipped, warnings.Take(50).ToList());
    }

    // ---------- helpers ----------
    private static IEnumerable<JsonElement> Items(JsonElement root, string name)
    {
        foreach (var p in root.EnumerateObject())
            if (p.Name.Equals(name, StringComparison.OrdinalIgnoreCase) && p.Value.ValueKind == JsonValueKind.Array)
            {
                if (p.Value.GetArrayLength() > MaxImportItems)
                    throw new InvalidOperationException($"Слишком много записей в «{name}» (максимум {MaxImportItems})");
                return p.Value.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object).ToList();
            }
        return Array.Empty<JsonElement>();
    }

    private static JsonElement? Prop(JsonElement el, params string[] names)
    {
        foreach (var p in el.EnumerateObject())
            if (names.Any(n => p.Name.Equals(n, StringComparison.OrdinalIgnoreCase)) && p.Value.ValueKind != JsonValueKind.Null)
                return p.Value;
        return null;
    }

    private static string? Str(JsonElement el, params string[] names) => Prop(el, names) is { } v
        ? (v.ValueKind == JsonValueKind.String ? v.GetString() : v.GetRawText())
        : null;

    private static int Int(JsonElement el, params string[] names) => (int)Math.Clamp(Math.Round(Dec(el, names)), int.MinValue, int.MaxValue);

    private static decimal Dec(JsonElement el, params string[] names) =>
        Prop(el, names) is { } v
            ? v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var d) ? d
              : decimal.TryParse(v.ValueKind == JsonValueKind.String ? v.GetString() : null, NumberStyles.Number, CultureInfo.InvariantCulture, out d) ? d : 0
            : 0;

    private static string? Trim(string? s, int max) => string.IsNullOrWhiteSpace(s) ? null : (s.Trim().Length > max ? s.Trim()[..max] : s.Trim());

    /// <summary>"+992 93 500 1122" → "+992935001122"</summary>
    private static string NormalizePhone(string? phone) =>
        new string((phone ?? "").Where(c => char.IsDigit(c) || c == '+').ToArray());

    private async Task<AppSettings> GetOrCreateAsync()
    {
        var settings = await _db.AppSettings.FirstOrDefaultAsync();
        if (settings == null)
        {
            settings = new AppSettings();
            _db.AppSettings.Add(settings);
            await _db.SaveChangesAsync();
        }
        return settings;
    }

    private static SettingsDto ToDto(AppSettings s) =>
        new(s.Id, s.ServiceName, s.Address, s.Phone, s.Currency, s.Theme, s.Language);
}
