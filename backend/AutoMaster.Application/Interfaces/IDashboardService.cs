using AutoMaster.Application.DTOs;

namespace AutoMaster.Application.Interfaces;

public interface IDashboardService
{
    Task<DashboardStatsDto> GetStatsAsync();
    Task<List<RevenuePointDto>> GetRevenueAsync(int days);
    Task<List<ServiceDistributionDto>> GetServicesDistributionAsync();
    /// <summary>«AI Директор — анализ дня»: инсайты из реальных данных.</summary>
    Task<List<DashboardInsightDto>> GetInsightsAsync();
    Task<List<RecentOrderDto>> GetRecentOrdersAsync(int take);
}
