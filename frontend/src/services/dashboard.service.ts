import { api } from './api';
import type { DashboardStats } from '../types';

export interface RevenuePoint { date: string; revenue: number }
export interface ServiceShare { service: string; count: number }

export const dashboardService = {
  stats: () => api.get<DashboardStats>('/dashboard/stats').then((r) => r.data),
  revenue: (days = 7) => api.get<RevenuePoint[]>('/dashboard/revenue', { params: { days } }).then((r) => r.data),
  servicesDistribution: () => api.get<ServiceShare[]>('/dashboard/services-distribution').then((r) => r.data)
};
