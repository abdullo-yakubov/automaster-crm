import { useState } from 'react';
import { useAuthStore } from '../../store/authStore';
import { portalService } from '../../services/features.service';
import { customersService } from '../../services/customers.service';
import { dateRu, money, useAsync } from '../../lib/useAsync';
import { STATUS_LABELS_RU } from '../../types';
import type { ClientPortal } from '../../types/features';
import { AiPanel, Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';

const STEPS = [
  ['Intake', '📥'], ['Diagnosis', '🔍'], ['Estimate', '🧾'], ['Approved', '✅'],
  ['InProgress', '⚙️'], ['Waiting', '⏳'], ['Ready', '✨'], ['Completed', '🏁'],
] as const;
const NOTICE_BADGE = { success: 'badge-green', warning: 'badge-yellow', info: 'badge-blue' } as const;
const NOTICE_LABEL = { success: 'Бонус', warning: 'Важно', info: 'Статус' } as const;

export function ClientPortalPage() {
  const isClient = useAuthStore((s) => s.user?.role === 'Client');
  return isClient ? <OwnPortal /> : <StaffPreview />;
}

function OwnPortal() {
  const { data, loading, error, reload } = useAsync(() => portalService.me());
  return (
    <div>
      <PageHeader title="МОЙ КАБИНЕТ" sub="Статус ремонта, история и бонусы" />
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading ? <Loading /> : <PortalView p={data!} />}
    </div>
  );
}

function StaffPreview() {
  const customers = useAsync(() => customersService.list({ limit: 100 }).then((r) => r.items));
  const [customerId, setCustomerId] = useState('');
  const portal = useAsync(() => (customerId ? portalService.preview(customerId) : Promise.resolve(null)), [customerId]);

  return (
    <div>
      <PageHeader title="КАБИНЕТ КЛИЕНТА" sub="Предпросмотр личного кабинета — так его видит клиент" />
      <AiPanel title="РЕЖИМ ПРЕДПРОСМОТРА" insights={['Выберите клиента — увидите его личный кабинет.', 'Клиент входит под своей учётной записью (роль Client) и видит только свои данные.']} />
      <div className="form-group" style={{ maxWidth: 360 }}>
        <label className="form-label">Клиент</label>
        <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
          <option value="">— Выберите клиента —</option>
          {customers.data?.map((c) => <option key={c.id} value={c.id}>{c.fullName} · {c.phone}</option>)}
        </select>
      </div>
      {customerId && (portal.error ? <ErrorBox message={portal.error} onRetry={portal.reload} /> : portal.loading || !portal.data ? <Loading /> : <PortalView p={portal.data} />)}
    </div>
  );
}

function PortalView({ p }: { p: ClientPortal }) {
  const activeIndex = p.activeOrder ? STEPS.findIndex(([s]) => s === p.activeOrder!.status) : -1;
  const mainVehicle = p.vehicles[0];

  return (
    <div>
      <div className="card" style={{ background: 'linear-gradient(135deg, var(--orange-dark), var(--bg3))', borderColor: 'var(--border-orange)' }}>
        <div className="flex-gap-lg" style={{ flexWrap: 'wrap' }}>
          <div className="avatar" style={{ width: 60, height: 60, fontSize: 22 }}>{p.fullName[0]}</div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{p.fullName}</div>
            <div style={{ color: 'var(--text2)' }}>{p.phone}</div>
            <span className={`badge ${p.status === 'Vip' ? 'badge-yellow' : 'badge-gray'}`} style={{ marginTop: 6 }}>
              {p.status === 'Vip' ? '⭐ VIP клиент' : p.status === 'Corporate' ? '🏢 Корпоративный' : 'Клиент'}
            </span>
          </div>
          <div className="inline-stats">
            <div className="inline-stat"><div className="inline-stat-val">{p.loyaltyPoints}</div><div className="inline-stat-lbl">Баллов</div></div>
            <div className="inline-stat"><div className="inline-stat-val">{p.visits}</div><div className="inline-stat-lbl">Визитов</div></div>
            <div className="inline-stat"><div className="inline-stat-val">{Math.round(p.totalSpent).toLocaleString('ru-RU')}</div><div className="inline-stat-lbl">TJS всего</div></div>
          </div>
        </div>
      </div>

      <div className="chart-grid-2">
        <div className="card">
          <div className="card-header"><div className="card-title">СТАТУС РЕМОНТА</div></div>
          {!p.activeOrder ? <Empty icon="✅" text="Нет активных ремонтов" /> : (
            <div className="center" style={{ padding: '12px 0' }}>
              <div style={{ fontSize: 40, marginBottom: 8 }}>🔧</div>
              <div className="fw-bold">{p.activeOrder.vehicle} · {p.activeOrder.orderNumber}</div>
              <div className="text-muted" style={{ margin: '6px 0' }}>{p.activeOrder.service}</div>
              <span className="badge badge-orange" style={{ fontSize: 12 }}>{STATUS_LABELS_RU[p.activeOrder.status] ?? p.activeOrder.status}</span>
              <div className="divider" />
              <div className="status-steps">
                {STEPS.map(([s, icon], i) => (
                  <div key={s} className={`status-step${i === activeIndex ? ' current' : i < activeIndex ? ' done' : ''}`}>
                    <div style={{ fontSize: 18 }}>{icon}</div>
                    <div>{STATUS_LABELS_RU[s]}</div>
                  </div>
                ))}
              </div>
              <div className="text-muted text-sm mt-8">Стоимость: {money(p.activeOrder.total)}{p.activeOrder.mechanicName ? ` · Мастер: ${p.activeOrder.mechanicName}` : ''}</div>
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-header"><div className="card-title">{p.vehicles.length > 1 ? 'МОИ АВТОМОБИЛИ' : 'МОЙ АВТОМОБИЛЬ'}</div></div>
          {!mainVehicle ? <Empty icon="🚗" text="Автомобили не добавлены" /> : p.vehicles.map((v) => (
            <div key={v.id} className="mb-16">
              <div className="metric-row"><span className="metric-name">Автомобиль</span><span className="metric-value">{v.title} {v.year}</span></div>
              <div className="metric-row"><span className="metric-name">Гос. номер</span><span className="metric-value"><span className="plate">{v.licensePlate}</span></span></div>
              <div className="metric-row"><span className="metric-name">Пробег</span><span className="metric-value font-mono">{v.mileage.toLocaleString('ru-RU')} км</span></div>
              <div className="metric-row"><span className="metric-name">VIN</span><span className="metric-value font-mono" style={{ fontSize: 10 }}>{v.vin ?? '—'}</span></div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-header"><div className="card-title">ИСТОРИЯ РЕМОНТОВ</div></div>
        {p.history.length === 0 ? <Empty icon="📋" text="Нет истории" /> : (
          <div className="timeline">
            {p.history.slice(0, 30).map((o) => (
              <div className="timeline-item" key={o.id}>
                <div className="timeline-date">{dateRu(o.createdAt)} · {o.orderNumber}</div>
                <div className="timeline-text">
                  <strong>{o.service}</strong> · {o.vehicle}{o.mechanicName ? ` · Мастер: ${o.mechanicName.split(' ')[0]}` : ''} · <span className="fw-bold text-orange">{money(o.total)}</span>
                </div>
                <span className="badge badge-gray" style={{ fontSize: 9, marginTop: 4 }}>{STATUS_LABELS_RU[o.status] ?? o.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header"><div className="card-title">УВЕДОМЛЕНИЯ</div></div>
        {p.notifications.length === 0 ? <Empty icon="🔔" text="Новых уведомлений нет" /> : p.notifications.map((n) => (
          <div className="metric-row" key={n.text}>
            <span style={{ fontSize: 12 }}>{n.text}</span>
            <span className={`badge ${NOTICE_BADGE[n.kind]}`}>{NOTICE_LABEL[n.kind]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
