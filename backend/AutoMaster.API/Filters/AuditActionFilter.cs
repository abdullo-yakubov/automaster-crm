using System.Security.Claims;
using AutoMaster.Application.Interfaces;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.Mvc.Filters;

namespace AutoMaster.API.Filters;

/// <summary>
/// Пишет в журнал аудита каждое успешное изменяющее действие (POST/PUT/PATCH/DELETE)
/// аутентифицированного пользователя. Тела запросов не логируются (там могут быть пароли).
/// </summary>
public class AuditActionFilter : IAsyncActionFilter
{
    private static readonly HashSet<string> MutatingMethods = new(StringComparer.OrdinalIgnoreCase) { "POST", "PUT", "PATCH", "DELETE" };

    // Служебные действия, которые не являются изменением бизнес-данных.
    private static readonly HashSet<string> Skipped = new(StringComparer.OrdinalIgnoreCase)
    {
        "Auth.Login", "Auth.Refresh", "Auth.Logout", "Qr.Verify", "Ai.Diagnose", "Voice.Command",
    };

    private static readonly Dictionary<string, string> ObjectNames = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Orders"] = "Заказы", ["Customers"] = "Клиенты", ["Vehicles"] = "Автомобили", ["Mechanics"] = "Мастера",
        ["Warehouse"] = "Склад", ["Finance"] = "Финансы", ["Loyalty"] = "Лояльность", ["Bookings"] = "Расписание",
        ["Branches"] = "Филиалы", ["Settings"] = "Настройки", ["Operations"] = "Операции", ["Audit"] = "Аудит качества",
        ["Admin"] = "Администрирование", ["Marketing"] = "Маркетинг", ["DigitalTwin"] = "Digital Twin",
        ["Qr"] = "QR", ["Bi"] = "BI", ["Equipment"] = "Оборудование",
    };

    private readonly IAuditService _audit;
    private readonly ILogger<AuditActionFilter> _logger;

    public AuditActionFilter(IAuditService audit, ILogger<AuditActionFilter> logger)
    {
        _audit = audit;
        _logger = logger;
    }

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var executed = await next();

        var http = context.HttpContext;
        if (!MutatingMethods.Contains(http.Request.Method)) return;
        if (executed.Exception is not null && !executed.ExceptionHandled) return;
        // Результат ещё не выполнен, поэтому статус берём из него, а не из Response.
        if (executed.Result is IStatusCodeActionResult { StatusCode: >= 400 }) return;
        if (context.ActionDescriptor is not ControllerActionDescriptor action) return;

        var key = $"{action.ControllerName}.{action.ActionName}";
        if (Skipped.Contains(key)) return;
        if (!Guid.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId)) return;

        var verb = http.Request.Method.ToUpperInvariant() switch
        {
            "POST" => "Создание",
            "DELETE" => "Удаление",
            _ => "Изменение",
        };
        var objectId = context.RouteData.Values.TryGetValue("id", out var id) ? id?.ToString() ?? "" : "";
        var objectType = ObjectNames.GetValueOrDefault(action.ControllerName, action.ControllerName);

        try
        {
            await _audit.LogAsync(userId, $"{verb}: {action.ActionName}", objectType, objectId, $"{http.Request.Method} {http.Request.Path}");
        }
        catch (Exception ex)
        {
            // Сбой аудита не должен ломать уже выполненное действие пользователя.
            _logger.LogWarning(ex, "Не удалось записать аудит для {Key}", key);
        }
    }
}
