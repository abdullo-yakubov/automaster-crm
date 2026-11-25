import { useEffect, useState, type ReactNode } from 'react';
import { Bar } from 'react-chartjs-2';
import toast from 'react-hot-toast';
import { axisOptions, CHART } from '../../lib/charts';
import { money, useAsync } from '../../lib/useAsync';
import { apiError, biService } from '../../services/features.service';
import type { BiSummary, BiWidgetId } from '../../types/features';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import { Modal } from '../../components/UI/Modal';

const WIDGETS: { id: BiWidgetId; icon: string; title: string }[] = [
  { id: 'revenue_card', icon: '💰', title: 'Выручка за месяц' },
  { id: 'orders_chart', icon: '📊', title: 'Заказы за 7 дней' },
  { id: 'mechanics_kpi_widget', icon: '👨‍🔧', title: 'Топ мастер' },
  { id: 'warehouse_alert', icon: '📦', title: 'Алерты склада' },
  { id: 'top_services', icon: '🔧', title: 'Топ услуги' },
  { id: 'profit_margin', icon: '📈', title: 'Маржа прибыли' },
  { id: 'customer_map', icon: '👥', title: 'Сегменты клиентов' },
  { id: 'sla_monitor', icon: '⏱️', title: 'SLA мониторинг' },
];

export function BiPage() {
  const summary = useAsync(() => biService.summary());
  const [widgets, setWidgets] = useState<BiWidgetId[] | null>(null);
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    biService.widgets().then(setWidgets).catch((e) => toast.error(apiError(e)));
  }, []);

  async function save(next: BiWidgetId[]) {
    const prev = widgets;
    setWidgets(next);
    try {
      setWidgets(await biService.saveWidgets(next));
    } catch (e) {
      setWidgets(prev);
      toast.error(apiError(e));
    }
  }

  const add = (id: BiWidgetId) => { if (widgets && !widgets.includes(id)) save([...widgets, id]); setPickerOpen(false); };
  const remove = (id: BiWidgetId) => widgets && save(widgets.filter((w) => w !== id));
  const move = (id: BiWidgetId, dir: -1 | 1) => {
    if (!widgets) return;
    const i = widgets.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= widgets.length) return;
    const next = [...widgets];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };

  return (
    <div>
      <PageHeader
        title="BI КОНСТРУКТОР"
        sub="Персональный дашборд: набор и порядок виджетов сохраняются в вашем профиле"
        actions={
          <div className="flex-gap">
            <div className="filter-bar" style={{ margin: 0 }}>
              <span className={`filter-chip${view === 'grid' ? ' active' : ''}`} onClick={() => setView('grid')}>Сетка</span>
              <span className={`filter-chip${view === 'list' ? ' active' : ''}`} onClick={() => setView('list')}>Список</span>
            </div>
            <button className="btn btn-primary" onClick={() => setPickerOpen(true)}>+ Добавить виджет</button>
          </div>
        }
      />
      {summary.error ? <ErrorBox message={summary.error} onRetry={summary.reload} /> : summary.loading || !widgets ? <Loading /> :
        widgets.length === 0 ? <Empty icon="📊" text="Дашборд пуст — добавьте виджеты" /> : (
          <div className={`bi-grid${view === 'list' ? ' list' : ''}`}>
            {widgets.map((id, i) => (
              <WidgetFrame
                key={id}
                id={id}
                onRemove={() => remove(id)}
                onLeft={i > 0 ? () => move(id, -1) : undefined}
                onRight={i < widgets.length - 1 ? () => move(id, 1) : undefined}
              >
                <WidgetBody id={id} s={summary.data!} />
              </WidgetFrame>
            ))}
          </div>
        )}

      {pickerOpen && widgets && (
        <Modal title="ДОБАВИТЬ ВИДЖЕТ" onClose={() => setPickerOpen(false)}>
          <div className="grid-2">
            {WIDGETS.map((w) => {
              const used = widgets.includes(w.id);
              return (
                <div key={w.id} className={`card widget-pick${used ? ' disabled' : ''}`} onClick={() => !used && add(w.id)}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>{w.icon}</div>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{w.title}{used ? ' ✓' : ''}</div>
                </div>
              );
            })}
          </div>
        </Modal>
      )}
    </div>
  );
}

function WidgetFrame({ id, children, onRemove, onLeft, onRight }: { id: BiWidgetId; children: ReactNode; onRemove: () => void; onLeft?: () => void; onRight?: () => void }) {
  const meta = WIDGETS.find((w) => w.id === id)!;
  return (
    <div className="card" style={{ marginBottom: 0 }}>
      <div className="card-header">
        <div className="card-title">{meta.icon} {meta.title.toUpperCase()}</div>
        <div className="flex-gap">
          <button className="btn btn-sm btn-secondary" disabled={!onLeft} onClick={onLeft} aria-label="Переместить назад">◀</button>
          <button className="btn btn-sm btn-secondary" disabled={!onRight} onClick={onRight} aria-label="Переместить вперёд">▶</button>
          <button className="btn btn-sm btn-danger" onClick={onRemove} aria-label="Убрать виджет">✕</button>
        </div>
      </div>
      {children}
    </div>
  );
}

function WidgetBody({ id, s }: { id: BiWidgetId; s: BiSummary }) {
  switch (id) {
    case 'revenue_card':
      return (
        <div>
          <div className="stat-value" style={{ fontSize: 36, color: 'var(--orange)' }}>{money(s.revenueThisMonth)}</div>
          <span className={`stat-change ${s.revenueChangePercent >= 0 ? 'up' : 'down'}`}>
            {s.revenueChangePercent >= 0 ? '↑' : '↓'} {Math.abs(s.revenueChangePercent)}% к прошлому месяцу ({money(s.revenueLastMonth)})
          </span>
        </div>
      );
    case 'orders_chart':
      return (
        <div className="chart-container">
          <Bar
            data={{ labels: s.weekdayLabels, datasets: [{ label: 'Заказов', data: s.ordersByWeekday, backgroundColor: CHART.primary, borderRadius: 4 }] }}
            options={{ plugins: { legend: { display: false } }, scales: { ...axisOptions, y: { ...axisOptions.y, ticks: { precision: 0 } } } }}
          />
        </div>
      );
    case 'mechanics_kpi_widget':
      return !s.topMechanic ? <Empty text="Нет данных" /> : (
        <div className="center" style={{ padding: 16 }}>
          <div className="avatar" style={{ width: 56, height: 56, fontSize: 20, margin: '0 auto 10px' }}>{s.topMechanic.fullName[0]}</div>
          <div className="fw-bold">{s.topMechanic.fullName}</div>
          <div className="text-orange" style={{ fontFamily: 'Bebas Neue', fontSize: 28 }}>{money(s.topMechanic.revenue)}</div>
          <div className="text-muted text-sm">{s.topMechanic.completedOrders} завершённых · ⭐ {s.topMechanic.rating}</div>
        </div>
      );
    case 'warehouse_alert':
      return s.lowStock.length === 0 ? <Empty icon="✅" text="Остатки в норме" /> : (
        <>{s.lowStock.map((p) => (
          <div className="metric-row" key={p.id}><span className="fw-bold" style={{ fontSize: 11 }}>{p.name}</span><span className="badge badge-red">{p.quantity}/{p.minQuantity}</span></div>
        ))}</>
      );
    case 'top_services':
      return s.topServices.length === 0 ? <Empty text="Нет заказов" /> : (
        <>{s.topServices.map((t) => (
          <div className="metric-row" key={t.service}><span style={{ fontSize: 12 }}>{t.service}</span><span className="fw-bold text-orange">{t.count}</span></div>
        ))}</>
      );
    case 'profit_margin': {
      const color = s.marginPercent > 30 ? 'var(--green)' : s.marginPercent > 15 ? 'var(--yellow)' : 'var(--red)';
      return (
        <div className="center" style={{ padding: 16 }}>
          <div style={{ fontFamily: 'Bebas Neue', fontSize: 56, color }}>{s.marginPercent}%</div>
          <div className="text-muted text-sm">доход {money(s.income)} · расход {money(s.expense)}</div>
        </div>
      );
    }
    case 'customer_map':
      return <>{s.segments.map((g) => (
        <div className="metric-row" key={g.segment}><span className="badge badge-blue">{g.segment}</span><span className="fw-bold">{g.count} клиентов</span></div>
      ))}</>;
    case 'sla_monitor':
      return (
        <>
          <div className="metric-row"><span className="metric-name">Активных заказов</span><span className="metric-value">{s.activeOrders}</span></div>
          <div className="metric-row"><span className="metric-name">Открыты дольше {s.slaHours} ч</span><span className={`metric-value ${s.slaViolations ? 'text-red' : 'text-green'}`}>{s.slaViolations}</span></div>
        </>
      );
  }
}
