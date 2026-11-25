import { useEffect, useState } from 'react';
import { Line } from 'react-chartjs-2';
import toast from 'react-hot-toast';
import { axisOptions, CHART } from '../../lib/charts';
import { useAsync } from '../../lib/useAsync';
import { apiError, digitalTwinService } from '../../services/features.service';
import { useAuthStore } from '../../store/authStore';
import { STATUS_LABELS_RU } from '../../types';
import type { ServiceBox } from '../../types/features';
import { AiPanel, Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import { Modal } from '../../components/UI/Modal';

const REFRESH_MS = 30_000;

export function DigitalTwinPage() {
  const role = useAuthStore((s) => s.user?.role);
  const canManage = role === 'Admin' || role === 'Manager';
  const { data, loading, error, reload } = useAsync(() => digitalTwinService.state());
  const [assignBox, setAssignBox] = useState<ServiceBox | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    const t = setInterval(reload, REFRESH_MS);
    return () => clearInterval(t);
  }, [reload]);

  async function release(box: ServiceBox) {
    if (!confirm(`Освободить ${box.name}?`)) return;
    try { await digitalTwinService.release(box.id); toast.success(`${box.name} свободен`); reload(); }
    catch (e) { toast.error(apiError(e)); }
  }

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  const s = data!;

  return (
    <div>
      <PageHeader
        title="DIGITAL TWIN · ЦИФРОВОЙ ДВОЙНИК"
        sub="Загрузка боксов в реальном времени, очередь и прогноз"
        actions={role === 'Admin' ? <button className="btn btn-secondary" onClick={() => setAddOpen(true)}>+ Бокс</button> : undefined}
      />
      <AiPanel title="АНАЛИЗ ЗАГРУЗКИ" insights={s.insights} />

      <div className="card">
        <div className="card-header">
          <div className="card-title">БОКСЫ СЕРВИСА</div>
          <div className="flex-gap">
            <span className="badge badge-green">✅ Свободно: {s.totalBoxes - s.busyBoxes}</span>
            <span className="badge badge-red">🔴 Занято: {s.busyBoxes}</span>
          </div>
        </div>
        {s.boxes.length === 0 ? <Empty icon="🅿️" text="Боксы не настроены" /> : (
          <div className="box-grid">
            {s.boxes.map((b) => {
              const busy = !!b.orderId;
              return (
                <div key={b.id} className={`box-tile${busy ? ' busy' : ''}`}>
                  <div className="text-sm fw-bold" style={{ letterSpacing: 2, color: busy ? 'var(--orange)' : 'var(--text3)' }}>{b.name.toUpperCase()}</div>
                  <div className="text-muted text-sm">{b.specialization}</div>
                  <div style={{ fontSize: 28, margin: '6px 0' }}>{busy ? '🚗' : '🅿️'}</div>
                  {busy ? (
                    <>
                      <div className="fw-bold" style={{ fontSize: 12 }}>{b.customerName}</div>
                      <div className="text-muted text-sm">{b.vehicle}</div>
                      <div className="text-muted text-sm">{b.service} · {b.mechanicName ?? 'мастер не назначен'}</div>
                    </>
                  ) : <div className="text-muted" style={{ fontSize: 11 }}>Свободно</div>}
                  <div style={{ marginTop: 8 }}>
                    <div className="progress-bar">
                      <div className={`progress-fill${busy ? '' : ' green'}`} style={{ width: `${busy ? b.progressPercent : 0}%` }} />
                    </div>
                    <div className="text-sm text-muted" style={{ marginTop: 2 }}>{busy ? `~${b.progressPercent}% (по среднему времени ремонта)` : 'Ждёт авто'}</div>
                  </div>
                  {canManage && (
                    <button className={`btn btn-sm mt-8 w-full ${busy ? 'btn-secondary' : 'btn-primary'}`} onClick={() => (busy ? release(b) : setAssignBox(b))}>
                      {busy ? 'Освободить' : 'Назначить заказ'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="chart-grid-2">
        <div className="card">
          <div className="card-header"><div className="card-title">ПРИЁМ ЗАКАЗОВ ПО ЧАСАМ — СЕГОДНЯ</div></div>
          <div className="chart-container">
            <Line
              data={{
                labels: s.hourlyLoad.map((h) => `${h.hour}:00`),
                datasets: [
                  { label: 'Факт', data: s.hourlyLoad.map((h) => h.actual), borderColor: CHART.primary, backgroundColor: CHART.primaryFill, fill: true, tension: 0.4 },
                  { label: 'Прогноз (средн. за 4 недели)', data: s.hourlyLoad.map((h) => h.forecast), borderColor: CHART.green, borderDash: [4, 3], pointRadius: 0, tension: 0.4 },
                ],
              }}
              options={{ scales: { ...axisOptions, y: { ...axisOptions.y, ticks: { precision: 0 } } } }}
            />
          </div>
        </div>
        <div className="card">
          <div className="card-header"><div className="card-title">ПРОПУСКНАЯ СПОСОБНОСТЬ</div></div>
          <div className="metric-row"><span className="metric-name">Всего боксов</span><span className="metric-value">{s.totalBoxes}</span></div>
          <div className="metric-row"><span className="metric-name">Загрузка сейчас</span><span className="metric-value text-orange">{s.loadPercent}%</span></div>
          <div className="metric-row"><span className="metric-name">Заказов в очереди</span><span className="metric-value">{s.queue.length}</span></div>
          <div className="metric-row"><span className="metric-name">Ср. время ремонта</span><span className="metric-value font-mono">{s.averageRepairHours ? `${s.averageRepairHours} ч` : '—'}</span></div>
          <div className="metric-row"><span className="metric-name">Пропускная / день</span><span className="metric-value text-green">{s.throughputPerDay} авто</span></div>
        </div>
      </div>

      <div className="card">
        <div className="card-header"><div className="card-title">ОЧЕРЕДЬ (одобрены / в работе без бокса)</div></div>
        {s.queue.length === 0 ? <Empty icon="✅" text="Очередь пуста" /> : s.queue.map((o) => (
          <div className="metric-row" key={o.id}>
            <div>
              <div className="fw-bold" style={{ fontSize: 12 }}>{o.orderNumber} · {o.customerName}</div>
              <div className="text-muted text-sm">{o.vehicle} · {o.service}</div>
            </div>
            <div className="flex-gap">
              {o.priority !== 'Normal' && <span className="badge badge-red">{o.priority === 'Urgent' ? '🔥 Срочно' : '⚡ Высокий'}</span>}
              <span className="badge badge-blue">{STATUS_LABELS_RU[o.status] ?? o.status}</span>
            </div>
          </div>
        ))}
      </div>

      {assignBox && (
        <AssignModal
          box={assignBox}
          queue={s.queue}
          onClose={() => setAssignBox(null)}
          onDone={() => { setAssignBox(null); reload(); }}
        />
      )}
      {addOpen && <AddBoxModal onClose={() => setAddOpen(false)} onDone={() => { setAddOpen(false); reload(); }} />}
    </div>
  );
}

function AssignModal({ box, queue, onClose, onDone }: { box: ServiceBox; queue: { id: string; orderNumber: string; customerName: string; service: string }[]; onClose: () => void; onDone: () => void }) {
  const [orderId, setOrderId] = useState(queue[0]?.id ?? '');
  async function save() {
    try { await digitalTwinService.assign(box.id, orderId); toast.success('Заказ назначен'); onDone(); }
    catch (e) { toast.error(apiError(e)); }
  }
  return (
    <Modal
      title={`НАЗНАЧИТЬ В ${box.name.toUpperCase()}`}
      onClose={onClose}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Отмена</button><button className="btn btn-primary" disabled={!orderId} onClick={save}>Назначить</button></>}
    >
      {queue.length === 0 ? <Empty text="Нет заказов в очереди" /> : (
        <div className="form-group">
          <label className="form-label">Заказ</label>
          <select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
            {queue.map((o) => <option key={o.id} value={o.id}>{o.orderNumber} — {o.customerName} ({o.service})</option>)}
          </select>
        </div>
      )}
    </Modal>
  );
}

function AddBoxModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [spec, setSpec] = useState('Универсальный');
  async function save() {
    try { await digitalTwinService.createBox({ name: name.trim(), specialization: spec.trim() }); toast.success('Бокс добавлен'); onDone(); }
    catch (e) { toast.error(apiError(e)); }
  }
  return (
    <Modal title="НОВЫЙ БОКС" onClose={onClose}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Отмена</button><button className="btn btn-primary" disabled={!name.trim()} onClick={save}>Добавить</button></>}>
      <div className="form-group"><label className="form-label">Название</label><input value={name} maxLength={50} onChange={(e) => setName(e.target.value)} placeholder="Бокс 7" /></div>
      <div className="form-group"><label className="form-label">Специализация</label><input value={spec} maxLength={50} onChange={(e) => setSpec(e.target.value)} /></div>
    </Modal>
  );
}
