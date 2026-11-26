using AutoMaster.Application.Interfaces;
using AutoMaster.Domain.Enums;
using AutoMaster.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace AutoMaster.Infrastructure.Services;

public class ReportService : IReportService
{
    private readonly AppDbContext _db;

    static ReportService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public ReportService(AppDbContext db)
    {
        _db = db;
    }

    private static readonly Dictionary<OrderStatus, string> StatusRu = new()
    {
        [OrderStatus.Intake] = "Приём", [OrderStatus.Diagnosis] = "Диагностика", [OrderStatus.Estimate] = "Смета",
        [OrderStatus.Approved] = "Одобрен", [OrderStatus.InProgress] = "В работе", [OrderStatus.Waiting] = "Ожидание",
        [OrderStatus.Ready] = "Готово", [OrderStatus.Completed] = "Выдан",
    };

    /// <summary>Заказ-наряд по одному заказу (макет: generateOrderPDF).</summary>
    public async Task<byte[]> GenerateOrderPdfAsync(Guid orderId)
    {
        var o = await _db.Orders.AsNoTracking()
            .Include(x => x.Customer).Include(x => x.Vehicle).Include(x => x.Mechanic)
            .Include(x => x.Timeline)
            .FirstOrDefaultAsync(x => x.Id == orderId) ?? throw new KeyNotFoundException("Заказ не найден");
        var settings = await _db.AppSettings.AsNoTracking().FirstOrDefaultAsync();
        var local = TimeZoneHelper.ToLocal(o.CreatedAt);

        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Margin(36);
                page.DefaultTextStyle(t => t.FontSize(11));
                page.Header().Row(row =>
                {
                    row.RelativeItem().Column(c =>
                    {
                        c.Item().Text(settings?.ServiceName ?? "AutoMaster").FontSize(20).Bold().FontColor(Colors.Blue.Darken2);
                        c.Item().Text($"{settings?.Address} · {settings?.Phone}").FontSize(9).FontColor(Colors.Grey.Darken1);
                    });
                    row.ConstantItem(180).AlignRight().Column(c =>
                    {
                        c.Item().Text("ЗАКАЗ-НАРЯД").Bold();
                        c.Item().Text(o.OrderNumber).FontSize(14);
                        c.Item().Text($"от {local:dd.MM.yyyy HH:mm}").FontSize(9);
                    });
                });

                page.Content().PaddingTop(16).Column(col =>
                {
                    col.Spacing(10);
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().Column(c =>
                        {
                            c.Item().Text("Клиент").FontSize(9).FontColor(Colors.Grey.Darken1);
                            c.Item().Text(o.Customer?.FullName ?? "—").Bold();
                            c.Item().Text(o.Customer?.Phone ?? "");
                        });
                        row.RelativeItem().Column(c =>
                        {
                            c.Item().Text("Автомобиль").FontSize(9).FontColor(Colors.Grey.Darken1);
                            c.Item().Text($"{o.Vehicle?.Make} {o.Vehicle?.Model} {o.Vehicle?.Year}").Bold();
                            c.Item().Text($"Госномер: {o.Vehicle?.LicensePlate}   VIN: {o.Vehicle?.VIN ?? "—"}   Пробег: {o.Vehicle?.Mileage:N0} км");
                        });
                    });

                    col.Item().LineHorizontal(1).LineColor(Colors.Grey.Lighten2);
                    col.Item().Text("Работы").FontSize(9).FontColor(Colors.Grey.Darken1);
                    col.Item().Text(o.ServiceDescription);
                    col.Item().Text($"Мастер: {o.Mechanic?.FullName ?? "не назначен"}    Статус: {StatusRu.GetValueOrDefault(o.Status, o.Status.ToString())}    Приоритет: {o.Priority}");
                    if (!string.IsNullOrWhiteSpace(o.Note)) col.Item().Text($"Примечание: {o.Note}").Italic();

                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c => { c.RelativeColumn(3); c.RelativeColumn(1); });
                        table.Cell().Text("Стоимость работ");
                        table.Cell().AlignRight().Text($"{o.LaborCost:N2} TJS");
                        table.Cell().Text("Запчасти и материалы");
                        table.Cell().AlignRight().Text($"{o.PartsCost:N2} TJS");
                        table.Cell().BorderTop(1).PaddingTop(4).Text("ИТОГО").Bold();
                        table.Cell().BorderTop(1).PaddingTop(4).AlignRight().Text($"{o.TotalCost:N2} TJS").Bold();
                    });

                    if (o.Timeline.Count > 0)
                    {
                        col.Item().PaddingTop(8).Text("История статусов").FontSize(9).FontColor(Colors.Grey.Darken1);
                        foreach (var t in o.Timeline.OrderBy(t => t.CreatedAt))
                        {
                            var label = Enum.TryParse<OrderStatus>(t.Status, out var st) ? StatusRu[st] : t.Status;
                            col.Item().Text($"{TimeZoneHelper.ToLocal(t.CreatedAt):dd.MM.yyyy HH:mm} — {label}{(string.IsNullOrWhiteSpace(t.Note) ? "" : $" ({t.Note})")}").FontSize(9);
                        }
                    }

                    col.Item().PaddingTop(30).Row(row =>
                    {
                        row.RelativeItem().Text("Мастер: ____________________");
                        row.RelativeItem().AlignRight().Text("Клиент: ____________________");
                    });
                });

                page.Footer().AlignCenter().Text("AutoMaster CRM · гарантия на работы 180 дней с даты выдачи").FontSize(8).FontColor(Colors.Grey.Darken1);
            });
        });

        return document.GeneratePdf();
    }

    public async Task<byte[]> GenerateDailyPdfAsync(DateTime date)
    {
        var from = DateTime.SpecifyKind(date.Date, DateTimeKind.Utc);
        var to = from.AddDays(1);
        var orders = await _db.Orders.Include(o => o.Customer).Include(o => o.Vehicle)
            .Where(o => o.CreatedAt >= from && o.CreatedAt < to).ToListAsync();
        return BuildReport($"Дневной отчёт — {from:dd.MM.yyyy}", orders);
    }

    public async Task<byte[]> GenerateWeeklyPdfAsync(DateTime weekEnd)
    {
        var to = DateTime.SpecifyKind(weekEnd.Date, DateTimeKind.Utc).AddDays(1);
        var from = to.AddDays(-7);
        var orders = await _db.Orders.Include(o => o.Customer).Include(o => o.Vehicle)
            .Where(o => o.CreatedAt >= from && o.CreatedAt < to).ToListAsync();
        return BuildReport($"Недельный отчёт — {from:dd.MM.yyyy}–{to.AddDays(-1):dd.MM.yyyy}", orders);
    }

    private static byte[] BuildReport(string title, List<Domain.Entities.Order> orders)
    {
        var totalRevenue = orders.Where(o => o.Status == OrderStatus.Completed).Sum(o => o.TotalCost);

        var document = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Margin(30);
                page.Header().Text(title).FontSize(18).Bold();

                page.Content().Column(col =>
                {
                    col.Spacing(8);
                    col.Item().Text($"Заказов: {orders.Count}    Выручка: {totalRevenue:N0} TJS");

                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.RelativeColumn(2);
                            c.RelativeColumn(3);
                            c.RelativeColumn(3);
                            c.RelativeColumn(2);
                            c.RelativeColumn(2);
                        });

                        table.Header(header =>
                        {
                            header.Cell().Text("№").Bold();
                            header.Cell().Text("Клиент").Bold();
                            header.Cell().Text("Авто").Bold();
                            header.Cell().Text("Статус").Bold();
                            header.Cell().Text("Сумма").Bold();
                        });

                        foreach (var o in orders)
                        {
                            table.Cell().Text(o.OrderNumber);
                            table.Cell().Text(o.Customer?.FullName ?? "—");
                            table.Cell().Text(o.Vehicle == null ? "—" : $"{o.Vehicle.Make} {o.Vehicle.Model}");
                            table.Cell().Text(o.Status.ToString());
                            table.Cell().Text($"{o.TotalCost:N0} TJS");
                        }
                    });
                });

                page.Footer().AlignCenter().Text(t =>
                {
                    t.Span("AutoMaster CRM · ");
                    t.Span(DateTime.UtcNow.ToString("dd.MM.yyyy HH:mm"));
                });
            });
        });

        return document.GeneratePdf();
    }
}
