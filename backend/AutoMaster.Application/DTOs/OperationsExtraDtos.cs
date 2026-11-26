using System.Text.Json;

namespace AutoMaster.Application.DTOs;

// ===== Оборудование =====
public record EquipmentDto(Guid Id, string Name, int IntervalDays, DateOnly LastServicedAt, DateOnly NextServiceAt, int DaysLeft, bool IsOverdue, string? Notes);

public record CreateEquipmentRequest(string Name, int IntervalDays, DateOnly? LastServicedAt, string? Notes);

// ===== Дашборд =====
public record DashboardInsightDto(string Icon, string Text, string Kind);

public record RecentOrderDto(Guid Id, string OrderNumber, string CustomerName, string Vehicle, string LicensePlate, string Service, string Status, decimal Total, DateTime CreatedAt);

// ===== Уведомления =====
public record NotificationDto(string Kind, string Icon, string Text, string Link, int Count);

// ===== Мастера: расчёт зарплаты =====
public record MechanicPayrollDto(Guid MechanicId, string FullName, decimal Salary, decimal Revenue, decimal BonusRate, decimal Bonus, decimal Total, string Period);

// ===== Расписание =====
public record UpdateBookingStatusRequest(string Status);

// ===== Импорт =====
public record ImportResultDto(int Customers, int Vehicles, int Mechanics, int Parts, int Transactions, int Skipped, List<string> Warnings);

/// <summary>Сырые данные импорта: поддерживается формат экспорта AutoMaster и формат старого HTML-макета.</summary>
public record ImportRequest(JsonElement Data);
