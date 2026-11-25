import { useTranslation } from 'react-i18next';
import { Doughnut, Line } from 'react-chartjs-2';
import { axisOptions, CHART } from '../../lib/charts';
import { money, useAsync } from '../../lib/useAsync';
import { dashboardService } from '../../services/dashboard.service';
import { StatCard } from '../../components/UI/StatCard';
import { ErrorBox, Loading, PageHeader } from '../../components/UI/States';

export function DashboardPage() {
  const { t } = useTranslation();
  const stats = useAsync(() => dashboardService.stats());
  const revenue = useAsync(() => dashboardService.revenue(7));
  const services = useAsync(() => dashboardService.servicesDistribution());

  const s = stats.data;
  const change = s?.ordersTodayChangePercent ?? 0;

  return (
    <div>
      <PageHeader title="ДАШБОРД" sub={new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })} />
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
    </div>
  );
}
