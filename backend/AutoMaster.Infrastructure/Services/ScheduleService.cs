using AutoMaster.Application.DTOs;
using AutoMaster.Application.Interfaces;
using AutoMaster.Domain.Entities;
using AutoMaster.Domain.Enums;
using AutoMaster.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace AutoMaster.Infrastructure.Services;

public class ScheduleService : IScheduleService
{
    private readonly AppDbContext _db;
    private readonly IOrderService _orders;
    // Слоты 08:00–18:00, как в макете
    private static readonly string[] AllSlots = Enumerable.Range(8, 11).Select(h => $"{h:D2}:00").ToArray();

    public ScheduleService(AppDbContext db, IOrderService orders)
    {
        _db = db;
        _orders = orders;
    }

    public async Task<List<BookingDto>> GetBookingsAsync(DateOnly date)
    {
        var bookings = await _db.Bookings
            .Where(b => b.Date == date && b.Status != BookingStatus.Cancelled)
            .OrderBy(b => b.Time)
            .ToListAsync();
        return bookings.Select(ToDto).ToList();
    }

    public async Task<BookingDto> CreateBookingAsync(CreateBookingRequest request)
    {
        if (!AllSlots.Contains(request.Time))
            throw new InvalidOperationException($"Время должно быть одним из слотов: {AllSlots[0]}–{AllSlots[^1]}");
        var time = TimeOnly.Parse(request.Time);
        var todayLocal = DateOnly.FromDateTime(TimeZoneHelper.ToLocal(DateTime.UtcNow));
        if (request.Date < todayLocal)
            throw new InvalidOperationException("Нельзя записать на прошедшую дату");
        if (await _db.Bookings.AnyAsync(b => b.Date == request.Date && b.Time == time && b.Status != BookingStatus.Cancelled))
            throw new InvalidOperationException($"Слот {request.Time} на {request.Date:dd.MM.yyyy} уже занят");
        var booking = new Booking
        {
            CustomerName = request.CustomerName,
            Phone = request.Phone,
            Date = request.Date,
            Time = time,
            Service = request.Service,
            Status = BookingStatus.Confirmed
        };
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();
        return ToDto(booking);
    }

    public async Task<List<SlotDto>> GetSlotsAsync(DateOnly date)
    {
        var taken = await _db.Bookings
            .Where(b => b.Date == date && b.Status != BookingStatus.Cancelled)
            .Select(b => b.Time)
            .ToListAsync();

        var takenStrings = taken.Select(t => t.ToString("HH:mm")).ToHashSet();
        return AllSlots.Select(s => new SlotDto(s, !takenStrings.Contains(s))).ToList();
    }

    public async Task DeleteBookingAsync(Guid id)
    {
        var booking = await _db.Bookings.FindAsync(id) ?? throw new KeyNotFoundException("Запись не найдена");
        booking.Status = BookingStatus.Cancelled;
        await _db.SaveChangesAsync();
    }

    public async Task<BookingDto> UpdateStatusAsync(Guid id, string status)
    {
        var booking = await _db.Bookings.FindAsync(id) ?? throw new KeyNotFoundException("Запись не найдена");
        if (!Enum.TryParse<BookingStatus>(status, true, out var parsed) || parsed == BookingStatus.Converted)
            throw new InvalidOperationException("Недопустимый статус записи");
        if (booking.Status == BookingStatus.Converted)
            throw new InvalidOperationException("Запись уже превращена в заказ");
        booking.Status = parsed;
        await _db.SaveChangesAsync();
        return ToDto(booking);
    }

    public async Task<OrderDto> ConvertToOrderAsync(Guid id, CreateOrderRequest request, Guid userId)
    {
        var booking = await _db.Bookings.FindAsync(id) ?? throw new KeyNotFoundException("Запись не найдена");
        if (booking.Status is BookingStatus.Converted or BookingStatus.Cancelled)
            throw new InvalidOperationException("Запись уже обработана или отменена");

        await using var tx = await _db.Database.BeginTransactionAsync();
        var order = await _orders.CreateOrderAsync(request, userId);
        booking.Status = BookingStatus.Converted;
        await _db.SaveChangesAsync();
        await tx.CommitAsync();
        return order;
    }

    private static BookingDto ToDto(Booking b) =>
        new(b.Id, b.CustomerName, b.Phone, b.Date, b.Time.ToString("HH:mm"), b.Service, b.Status.ToString());
}
