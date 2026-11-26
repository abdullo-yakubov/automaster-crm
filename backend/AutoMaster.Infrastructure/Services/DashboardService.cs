using AutoMaster.Application.DTOs;
using AutoMaster.Application.Interfaces;
using AutoMaster.Domain.Enums;
using AutoMaster.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace AutoMaster.Infrastructure.Services;

public class DashboardService : IDashboardService
{
    private readonly AppDbContext _db;

    public DashboardService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<DashboardStatsDto> GetStatsAsync()
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var yesterday = today.AddDays(-1);

        var ordersToday = await _db.Orders.CountAsync(o => DateOnly.FromDateTime(o.CreatedAt) == today);
        var ordersYesterday = await _db.Orders.CountAsync(o => DateOnly.FromDateTime(o.CreatedAt) == yesterday);
        var changePercent = ordersYesterday == 0 ? 0 : (ordersToday - ordersYesterday) * 100.0 / ordersYesterday;

        var revenueToday = await _db.Orders
            .Where(o => o.Status == OrderStatus.Completed && o.CompletedAt != null && DateOnly.FromDateTime(o.CompletedAt.Value) == today)
            .SumAsync(o => o.TotalCost);

        var activeOrders = await _db.Orders.CountAsync(o => o.Status != OrderStatus.Completed);
        var totalCustomers = await _db.Customers.CountAsync();

        var completedOrders = await _db.Orders.Where(o => o.Status == OrderStatus.Completed).ToListAsync();
        var avgTicket = completedOrders.Count > 0 ? completedOrders.Average(o => o.TotalCost) : 0;

        return new DashboardStatsDto(ordersToday, changePercent, revenueToday, activeOrders, totalCustomers, avgTicket);
    }

    public async Task<List<RevenuePointDto>> GetRevenueAsync(int days)
    {
        var since = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-(days - 1));
        var orders = await _db.Orders
            .Where(o => o.Status == OrderStatus.Completed && o.CompletedAt != null && DateOnly.FromDateTime(o.CompletedAt.Value) >= since)
            .ToListAsync();

        var grouped = orders.GroupBy(o => DateOnly.FromDateTime(o.CompletedAt!.Value))
            .ToDictionary(g => g.Key, g => g.Sum(o => o.TotalCost));

        var result = new List<RevenuePointDto>();
        for (var d = since; d <= DateOnly.FromDateTime(DateTime.UtcNow); d = d.AddDays(1))
            result.Add(new RevenuePointDto(d, grouped.GetValueOrDefault(d)));

        return result;
    }

    public async Task<List<ServiceDistributionDto>> GetServicesDistributionAsync()
    {
        var orders = await _db.Orders.Select(o => o.ServiceDescription).ToListAsync();
        return orders
            .GroupBy(s => s)
            .Select(g => new ServiceDistributionDto(g.Key, g.Count()))
            .OrderByDescending(s => s.Count)
            .Take(10)
            .ToList();
    }

    public async Task<List<DashboardInsightDto>> GetInsightsAsync()
    {
        var insights = new List<DashboardInsightDto>();
        var now = DateTime.UtcNow;

        // 1. Загрузка мастеров: активные заказы / (мастера × 2 одновременных заказа)
        var active = await _db.Orders.CountAsync(o => o.Status != OrderStatus.Completed);
        var mechanics = await _db.Mechanics.CountAsync(m => m.IsActive);
        var load = mechanics > 0 ? Math.Min(100, (int)Math.Round(active * 100.0 / (mechanics * 2))) : 0;
        insights.Add(load switch
        {
            >= 90 => new("🔥", $"Загрузка мастеров {load}% — все заняты, возможны задержки. Предупредите клиентов о сроках.", "danger"),
            < 50 => new("📊", $"Загрузка мастеров {load}% — есть свободные мощности, можно принимать новые заказы.", "info"),
            _ => new("📊", $"Загрузка мастеров {load}% — можно принять ещё 1–2 заказа.", "info"),
        });

        // 2. «Спящие» VIP-клиенты: последний заказ более 7 дней назад
        var weekAgo = now.AddDays(-7);
        var sleepingVip = await _db.Customers
            .Where(c => c.Status == CustomerStatus.Vip && c.Orders.Any() && !c.Orders.Any(o => o.CreatedAt >= weekAgo))
            .OrderByDescending(c => c.TotalSpent)
            .Select(c => c.FullName)
            .Take(3)
            .ToListAsync();
        if (sleepingVip.Count > 0)
            insights.Add(new("⭐", $"VIP-клиент «{sleepingVip[0]}» не приходил больше недели{(sleepingVip.Count > 1 ? $" (и ещё {sleepingVip.Count - 1})" : "")}. Отправьте персональное напоминание.", "warning"));

        // 3. Склад
        var low = await _db.Parts.Where(p => p.Quantity <= p.MinQuantity).OrderBy(p => p.Quantity).Select(p => p.Name).ToListAsync();
        if (low.Count > 0)
            insights.Add(new("📦", $"{low.Count} позиций на складе требуют пополнения: {string.Join(", ", low.Take(2))}{(low.Count > 2 ? " и др." : "")}.", "warning"));

        // 4. Прогноз выручки по активным заказам
        var activeSum = await _db.Orders.Where(o => o.Status != OrderStatus.Completed).SumAsync(o => (decimal?)o.TotalCost) ?? 0;
        if (active > 0)
            insights.Add(new("📈", $"В работе {active} заказ(ов) на сумму ~{activeSum:N0} TJS — это ожидаемая выручка после выдачи.", "info"));

        // 5. Готовые к выдаче
        var ready = await _db.Orders.CountAsync(o => o.Status == OrderStatus.Ready);
        if (ready > 0)
            insights.Add(new("✨", $"{ready} авто готовы к выдаче — позвоните клиентам.", "success"));

        // 6. Лучший мастер месяца по выручке
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var best = await _db.Mechanics
            .Where(m => m.IsActive)
            .Select(m => new
            {
                m.FullName,
                m.Rating,
                Revenue = m.Orders.Where(o => o.Status == OrderStatus.Completed && o.CompletedAt >= monthStart).Sum(o => (decimal?)o.TotalCost) ?? 0,
                Count = m.Orders.Count(o => o.Status == OrderStatus.Completed && o.CompletedAt >= monthStart)
            })
            .OrderByDescending(m => m.Revenue)
            .FirstOrDefaultAsync();
        if (best is not null && best.Revenue > 0)
            insights.Add(new("🏆", $"{best.FullName} — лучший мастер месяца: {best.Count} заказ(ов), {best.Revenue:N0} TJS, рейтинг {best.Rating}⭐. Рассмотрите бонус.", "success"));

        // 7. Записи на сегодня
        var today = DateOnly.FromDateTime(now.AddHours(5));
        var bookings = await _db.Bookings.CountAsync(b => b.Date == today && b.Status != BookingStatus.Cancelled);
        if (bookings > 0)
            insights.Add(new("📅", $"Сегодня {bookings} предварительных записей — подготовьте боксы.", "info"));

        return insights;
    }

    public async Task<List<RecentOrderDto>> GetRecentOrdersAsync(int take)
    {
        take = Math.Clamp(take, 1, 50);
        var rows = await _db.Orders
            .OrderByDescending(o => o.CreatedAt)
            .Take(take)
            .Select(o => new
            {
                o.Id, o.OrderNumber, Customer = o.Customer!.FullName, o.Vehicle!.Make, o.Vehicle.Model,
                o.Vehicle.LicensePlate, o.ServiceDescription, o.Status, o.TotalCost, o.CreatedAt
            })
            .ToListAsync();
        return rows.Select(o => new RecentOrderDto(o.Id, o.OrderNumber, o.Customer, $"{o.Make} {o.Model}", o.LicensePlate,
            o.ServiceDescription, o.Status.ToString(), o.TotalCost, o.CreatedAt)).ToList();
    }
}
