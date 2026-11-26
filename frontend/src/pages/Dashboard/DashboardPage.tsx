import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Doughnut, Line } from 'react-chartjs-2';
import toast from 'react-hot-toast';
import { axisOptions, CHART } from '../../lib/charts';
import { dateRu, money, useAsync } from '../../lib/useAsync';
import { dashboardService } from '../../services/dashboard.service';
import { dashboardExtra } from '../../services/extra.service';
import { analyticsService, apiError } from '../../services/features.service';
import { reportsService } from '../../services/reports.service';
import { useAuthStore } from '../../store/authStore';
import { StatCard } from '../../components/UI/StatCard';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import { StatusBadge } from '../../components/UI/Badge';
import type { Role } from '../../types';

const QUICK_ACTIONS: { icon: string; label: string; to?: string; action?: 'pdf'; roles: Role[] }[] = [
  { icon: '🔩', label: 'Новый заказ', to: '/orders?new=1', roles: ['Admin', 'Manager'] },
  { icon: '👤', label: 'Клиент', to: '/customers', roles: ['Admin', 'Manager'] },
  { icon: '📋', label: 'Kanban', to: '/kanban', roles: ['Admin', 'Manager'] },
  { icon: '📦', label: 'Склад', to: '/warehouse', roles: ['Admin', 'Manager'] },
  { icon: '📄', label: 'Отчёт PDF', action: 'pdf', roles: ['Admin', 'Accountant'] },
  { icon: '🤖', label: 'AI механик', to: '/ai', roles: ['Admin', 'Manager'] },
  { icon: '📈', label: 'Аналитика', to: '/analytics', roles: ['Admin', 'Manager', 'Accountant'] },
];

const RANK = ['gold', 'silver', 'bronze'];

export function DashboardPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const role = useAuthStore((s) => s.user?.role);
  const stats = useAsync(() => dashboardService.stats());
  const revenue = useAsync(() => dashboardService.revenue(7));
  const services = useAsync(() => dashboardService.servicesDistribution());
  const insights = useAsync(() => dashboardExtra.insights());
  const recent = useAsync(() => dashboardExtra.recentOrders(6));
  const mechanics = useAsync(() => analyticsService.mechanics());

  const s = stats.data;
  const change = s?.ordersTodayChangePercent ?? 0;
  const actions = QUICK_ACTIONS.filter((a) => role && a.roles.includes(role));

  async function runAction(a: (typeof QUICK_ACTIONS)[number]) {
    if (a.to) return navigate(a.to);
    try {
      await reportsService.dailyPdf();
    } catch (e) {
      toast.error(apiError(e, 'Не удалось сформировать отчёт'));
    }
  }

  return (
    <div>
      <PageHeader title="ДАШБОРД" sub={new Date().toLocaleDateString('ru-RU', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} />

      <div className="ai-panel">
        <div className="ai-header"><div className="ai-dot" /><div className="ai-title">AI ДИРЕКТОР · АНАЛИЗ ДНЯ</div></div>
        {insights.error ? <div className="text-muted text-sm">{insights.error}</div> : insights.loading ? <Loading /> : (
          <div className="ai-insights">
            {insights.data!.map((i) => (
              <div key={i.text} className={`ai-insight${i.kind === 'danger' ? ' text-red' : ''}`}>{i.icon} {i.text}</div>
            ))}
          </div>
        )}
      </div>

      {actions.length > 0 && (
        <div className="quick-actions">
          {actions.map((a) => (
            <button key={a.label} className="qa-btn" onClick={() => runAction(a)}>
              <span className="qa-icon">{a.icon}</span>
              <span>{a.label}</span>
            </button>
          ))}
        </div>
      )}

      {stats.error ? <ErrorBox message={stats.error} onRetry={stats.reload} /> : !s ? <Loading /> : (
        <div className="stats-grid">
          <StatCard icon="🔩" label={t('ordersToday')} value={s.ordersToday}
            change={change ? { text: `${change > 0 ? '↑' : '↓'} ${Math.abs(Math.round(change))}% ко вчера`, up: change > 0 } : undefined} />
          <StatCard icon="💰" label={t('revenueToday')} value={money(s.revenueToday)} />
          <StatCard icon="⚙️" label={t('activeOrders')} value={s.activeOrders} />
          <StatCard icon="👥" label={t('totalCustomers')} value={s.totalCustomers} />
          <StatCard icon="🧾" label={t('averageTicket')} value={money(s.averageTicket)} />
        </div>
      )}

      <div className="chart-grid">
        <div className="card">
          <div className="card-header"><div className="card-title">ВЫРУЧКА ЗА 7 ДНЕЙ</div></div>
          {revenue.loading ? <Loading /> : (
            <div className="chart-container">
              <Line
                data={{
                  labels: (revenue.data ?? []).map((r) => new Date(r.date).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })),
                  datasets: [{ label: 'TJS', data: (revenue.data ?? []).map((r) => r.revenue), borderColor: CHART.primary, backgroundColor: CHART.primaryFill, fill: true, tension: 0.35 }],
                }}
                options={{ plugins: { legend: { display: false } }, scales: axisOptions }}
              />
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-header"><div className="card-title">УСЛУГИ</div></div>
          {services.loading ? <Loading /> : (
            <div className="chart-container">
              <Doughnut
                data={{
                  labels: (services.data ?? []).map((x) => x.service),
                  datasets: [{ data: (services.data ?? []).map((x) => x.count), backgroundColor: CHART.series, borderWidth: 0 }],
                }}
                options={{ plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } } }, cutout: '65%' }}
              />
            </div>
          )}
        </div>
      </div>

      <div className="chart-grid">
        <div className="card">
          <div className="card-header"><div className="card-title">ПОСЛЕДНИЕ ЗАКАЗЫ</div></div>
          {recent.loading ? <Loading /> : !recent.data?.length ? <Empty text="Заказов пока нет" /> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>№</th><th>Клиент</th><th>Авто</th><th>Услуга</th><th>Статус</th><th>Сумма</th><th>Дата</th></tr></thead>
                <tbody>
                  {recent.data.map((o) => (
                    <tr key={o.id}>
                      <td className="font-mono text-sm">{o.orderNumber}</td>
                      <td>{o.customerName}</td>
                      <td>{o.vehicle} <span className="plate">{o.licensePlate}</span></td>
                      <td style={{ maxWidth: 180 }}>{o.service}</td>
                      <td><StatusBadge status={o.status} /></td>
                      <td className="fw-bold font-mono">{money(o.total)}</td>
                      <td className="text-muted text-sm">{dateRu(o.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-header"><div className="card-title">ТОП МАСТЕРА</div></div>
          {mechanics.loading ? <Loading /> : !mechanics.data?.length ? <Empty icon="👨‍🔧" text="Нет данных" /> :
            mechanics.data.slice(0, 5).map((m, i) => (
              <div className="leaderboard-item" key={m.mechanicId}>
                <div className={`rank ${RANK[i] ?? ''}`}>{i + 1}</div>
                <div className="avatar">{m.fullName[0]}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{m.fullName}</div>
                  <div className="text-sm text-muted">{m.completedOrders} заказов · ⭐ {m.rating}</div>
                </div>
                <div className="fw-bold text-orange" style={{ fontSize: 13 }}>{money(m.revenue)}</div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
