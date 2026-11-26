using AutoMaster.Application.DTOs;
using AutoMaster.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AutoMaster.API.Controllers;

[ApiController]
[Authorize(Roles = "Admin")]
public class SettingsController : ControllerBase
{
    private readonly ISettingsService _settingsService;

    public SettingsController(ISettingsService settingsService)
    {
        _settingsService = settingsService;
    }

    [HttpGet("api/settings")]
    public async Task<IActionResult> Get() => Ok(await _settingsService.GetSettingsAsync());

    [HttpPut("api/settings")]
    public async Task<IActionResult> Update(UpdateSettingsRequest request) => Ok(await _settingsService.UpdateSettingsAsync(request));

    [HttpGet("api/data/export")]
    public async Task<IActionResult> Export() => Ok(await _settingsService.ExportDataAsync());

    /// <summary>Импорт с объединением (формат экспорта AutoMaster или бэкап HTML-макета). Не более 10 МБ.</summary>
    [HttpPost("api/data/import")]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<ActionResult<ImportResultDto>> Import([FromBody] System.Text.Json.JsonElement data) =>
        Ok(await _settingsService.ImportDataAsync(data));
}
