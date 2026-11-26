using AutoMaster.Application.DTOs;

namespace AutoMaster.Application.Interfaces;

public interface IScheduleService
{
    Task<List<BookingDto>> GetBookingsAsync(DateOnly date);
    Task<BookingDto> CreateBookingAsync(CreateBookingRequest request);
    Task<List<SlotDto>> GetSlotsAsync(DateOnly date);
    Task DeleteBookingAsync(Guid id);
    Task<BookingDto> UpdateStatusAsync(Guid id, string status);
    /// <summary>Создаёт заказ из записи и помечает запись как конвертированную (атомарно).</summary>
    Task<OrderDto> ConvertToOrderAsync(Guid id, CreateOrderRequest request, Guid userId);
}
