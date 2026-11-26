using AutoMaster.Application.DTOs;
using AutoMaster.Application.Interfaces;
using AutoMaster.Domain.Entities;
using AutoMaster.Domain.Enums;
using AutoMaster.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace AutoMaster.Infrastructure.Services;

public class EquipmentService : IEquipmentService
{
    private readonly AppDbContext _db;

    public EquipmentService(AppDbContext db)
    {
        _db = db;
    }

    private static DateOnly Today => DateOnly.FromDateTime(TimeZoneHelper.ToLocal(DateTime.UtcNow));

    public async Task<List<EquipmentDto>> GetAllAsync()
    {
        var list = await _db.Equipment.AsNoTracking().ToListAsync();
        return list.Select(ToDto).OrderBy(e => e.DaysLeft).ToList();
    }

    public async Task<EquipmentDto> CreateAsync(CreateEquipmentRequest request)
    {
        var e = new Equipment
        {
            Name = request.Name.Trim(),
            IntervalDays = request.IntervalDays,
            LastServicedAt = request.LastServicedAt ?? Today,
            Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes.Trim()
        };
        _db.Equipment.Add(e);
        await _db.SaveChangesAsync();
        return ToDto(e);
    }

    public async Task<EquipmentDto> MarkServicedAsync(Guid id)
    {
        var e = await _db.Equipment.FindAsync(id) ?? throw new KeyNotFoundException("Оборудование не найдено");
        e.LastServicedAt = Today;
        await _db.SaveChangesAsync();
        return ToDto(e);
    }

    public async Task DeleteAsync(Guid id)
    {
        var e = await _db.Equipment.FindAsync(id) ?? throw new KeyNotFoundException("Оборудование не найдено");
        _db.Equipment.Remove(e);
        await _db.SaveChangesAsync();
    }

    private static EquipmentDto ToDto(Equipment e)
    {
        var daysLeft = e.NextServiceAt.DayNumber - Today.DayNumber;
        return new EquipmentDto(e.Id, e.Name, e.IntervalDays, e.LastServicedAt, e.NextServiceAt, daysLeft, daysLeft < 0, e.Notes);
    }
}

public class NotificationService : INotificationService
{
    private readonly AppDbContext _db;
    private readonly IOperationsService _operations;

    public NotificationService(AppDbContext db, IOperationsService operations)
    {
        _db = db;
        _operations = operations;
    }

    public async Task<List<NotificationDto>> GetForRoleAsync(string role)
    {
        var result = new List<NotificationDto>();
        var staff = role is "Admin" or "Manager";

        if (staff || role == "Mechanic")
        {
            var ready = await _db.Orders.CountAsync(o => o.Status == OrderStatus.Ready);
            if (ready > 0) result.Add(new("success", "✨", "Авто готовы к выдаче", "/kanban", ready));
        }

        if (staff)
        {
            var sla = (await _operations.GetSlaViolationsAsync()).Count;
            if (sla > 0) result.Add(new("danger", "⏱️", "Нарушения SLA по заказам", "/operations", sla));

            var low = await _db.Parts.CountAsync(p => p.Quantity <= p.MinQuantity);
            if (low > 0) result.Add(new("warning", "📦", "Позиции склада ниже минимума", "/warehouse", low));

            var today = DateOnly.FromDateTime(TimeZoneHelper.ToLocal(DateTime.UtcNow));
            var bookings = await _db.Bookings.CountAsync(b => b.Date == today && b.Status != BookingStatus.Cancelled && b.Status != BookingStatus.Converted);
            if (bookings > 0) result.Add(new("info", "📅", "Записи на сегодня", "/schedule", bookings));

            var equipment = await _db.Equipment.Select(e => new { e.LastServicedAt, e.IntervalDays }).ToListAsync();
            var overdue = equipment.Count(e => e.LastServicedAt.AddDays(e.IntervalDays) < today);
            if (overdue > 0) result.Add(new("warning", "🔧", "Просрочено ТО оборудования", "/operations", overdue));
        }

        return result;
    }
}
