import { api } from './api';
import type { CreateOrderRequest } from './orders.service';
import type { Customer, Order, Vehicle } from '../types';
import type {
  AppNotification, DashboardInsight, Equipment, ExpenseCategory, FinanceChartPoint, ImportResult,
  OrderTimelineEntry, Payroll, RecentOrder,
} from '../types/features';

const get = <T,>(url: string, params?: object) => api.get<T>(url, { params }).then((r) => r.data);

/** Скачать бинарный ответ API как файл (авторизация через axios-интерцептор). */
export async function downloadFile(url: string, filename: string) {
  const res = await api.get(url, { responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(href);
}

export const dashboardExtra = {
  insights: () => get<DashboardInsight[]>('/dashboard/insights'),
  recentOrders: (take = 6) => get<RecentOrder[]>('/dashboard/recent-orders', { take }),
};

export const notificationsService = {
  list: () => get<AppNotification[]>('/notifications'),
};

export const orderDetailService = {
  get: (id: string) => get<{ order: Order; timeline: OrderTimelineEntry[] }>(`/orders/${id}`),
  pdf: (id: string, number: string) => downloadFile(`/orders/${id}/pdf`, `${number}.pdf`),
};

export const customerDetailService = {
  get: (id: string) => get<{ customer: Customer; orders: Order[]; vehicles: Vehicle[] }>(`/customers/${id}`),
};

export const equipmentService = {
  list: () => get<Equipment[]>('/equipment'),
  create: (body: { name: string; intervalDays: number; lastServicedAt?: string; notes?: string }) =>
    api.post<Equipment>('/equipment', body).then((r) => r.data),
  service: (id: string) => api.post<Equipment>(`/equipment/${id}/service`).then((r) => r.data),
  remove: (id: string) => api.delete(`/equipment/${id}`),
};

export const checklistExtra = {
  reset: (type: string) => api.post(`/checklists/${type}/reset`).then((r) => r.data),
};

export const payrollService = {
  get: (mechanicId: string) => get<Payroll>(`/mechanics/${mechanicId}/payroll`),
};

export const bookingExtra = {
  convert: (bookingId: string, order: CreateOrderRequest) => api.post<Order>(`/bookings/${bookingId}/convert`, order).then((r) => r.data),
  setStatus: (bookingId: string, status: 'Pending' | 'Confirmed' | 'Cancelled') => api.patch(`/bookings/${bookingId}/status`, { status }),
};

export const financeExtra = {
  chart: (months = 6) => get<FinanceChartPoint[]>('/finance/chart', { months }),
  expenses: () => get<ExpenseCategory[]>('/finance/expenses-structure'),
};

export const dataService = {
  import: (data: unknown) => api.post<ImportResult>('/data/import', data).then((r) => r.data),
  resetDemo: () => api.post('/admin/reset-demo'),
};
