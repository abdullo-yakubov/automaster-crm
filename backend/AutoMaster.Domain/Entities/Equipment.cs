namespace AutoMaster.Domain.Entities;

/// <summary>Оборудование сервиса с плановым ТО (подъёмники, компрессор, стенды).</summary>
public class Equipment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Name { get; set; } = string.Empty;
    public int IntervalDays { get; set; } = 30;
    public DateOnly LastServicedAt { get; set; }
    public string? Notes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateOnly NextServiceAt => LastServicedAt.AddDays(IntervalDays);
}
