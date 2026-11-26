import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { operationsService } from '../../services/operations.service';
import { checklistExtra, equipmentService } from '../../services/extra.service';
import { apiError } from '../../services/features.service';
import { dateRu, useAsync } from '../../lib/useAsync';
import { useAuthStore } from '../../store/authStore';
import { Empty, ErrorBox, Loading, PageHeader, Tabs } from '../../components/UI/States';
import { Modal } from '../../components/UI/Modal';
import { STATUS_LABELS_RU } from '../../types';
import type { ChecklistItem, MysteryAuditScore } from '../../types';

type Tab = 'checklists' | 'iot' | 'sla' | 'mystery' | 'audit';

export function OperationsPage() {
  const isAdmin = useAuthStore((s) => s.user?.role === 'Admin');
  const [tab, setTab] = useState<Tab>('checklists');
  const tabs: { id: Tab; label: string }[] = [
    { id: 'checklists', label: 'Чек-листы и ТО' },
    { id: 'iot', label: 'IoT сенсоры' },
    { id: 'sla', label: 'SLA нарушения' },
    { id: 'mystery', label: 'Аудит качества' },
    ...(isAdmin ? [{ id: 'audit' as Tab, label: 'Аудит-лог' }] : []),
  ];

  return (
    <div>
      <PageHeader title="ОПЕРАЦИОННЫЙ КОНТРОЛЬ" sub="Чек-листы, ТО оборудования, IoT, SLA, аудит качества" />
      <Tabs<Tab> tabs={tabs} active={tab} onChange={setTab} />
      {tab === 'checklists' && <><ChecklistsTab /><EquipmentCard /></>}
      {tab === 'iot' && <IotTab />}
      {tab === 'sla' && <SlaTab />}
      {tab === 'mystery' && <MysteryTab />}
      {tab === 'audit' && isAdmin && <AuditTab />}
    </div>
  );
}

function ChecklistsTab() {
  const open = useAsync(() => operationsService.checklist('open'));
  const close = useAsync(() => operationsService.checklist('close'));

  async function toggle(type: 'open' | 'close', id: string) {
    try { await operationsService.toggleItem(type, id); (type === 'open' ? open : close).reload(); } catch (e) { toast.error(apiError(e)); }
  }
  async function reset(type: 'open' | 'close') {
    try { await checklistExtra.reset(type); (type === 'open' ? open : close).reload(); toast.success('Чек-лист сброшен'); } catch (e) { toast.error(apiError(e)); }
  }
  async function add(type: 'open' | 'close') {
    const title = prompt('Новый пункт чек-листа:')?.trim();
    if (!title) return;
    try { await operationsService.addItem(type, title); (type === 'open' ? open : close).reload(); } catch (e) { toast.error(apiError(e)); }
  }

  return (
    <div className="grid-2">
      <ChecklistCard title="ОТКРЫТИЕ СЕРВИСА" items={open.data} loading={open.loading} onToggle={(id) => toggle('open', id)} onReset={() => reset('open')} onAdd={() => add('open')} />
      <ChecklistCard title="ЗАКРЫТИЕ СЕРВИСА" items={close.data} loading={close.loading} onToggle={(id) => toggle('close', id)} onReset={() => reset('close')} onAdd={() => add('close')} />
    </div>
  );
}

function ChecklistCard({ title, items, loading, onToggle, onReset, onAdd }: {
  title: string; items: ChecklistItem[] | null; loading: boolean; onToggle: (id: string) => void; onReset: () => void; onAdd: () => void;
}) {
  const done = items?.filter((i) => i.isDone).length ?? 0;
  const total = items?.length ?? 0;
  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">{title}</div>
        <div className="flex-gap">
          <span className={`badge ${done === total && total > 0 ? 'badge-green' : 'badge-orange'}`}>{done}/{total}</span>
          <button className="btn btn-sm btn-secondary" onClick={onAdd} title="Добавить пункт">+</button>
          <button className="btn btn-sm btn-secondary" onClick={onReset} title="Сбросить">↺</button>
        </div>
      </div>
      {loading ? <Loading /> : (items ?? []).map((i) => (
        <label key={i.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}>
          <input type="checkbox" checked={i.isDone} onChange={() => onToggle(i.id)} style={{ width: 16, height: 16, accentColor: 'var(--orange)' }} />
          <span style={{ fontSize: 12, color: i.isDone ? 'var(--text3)' : 'var(--text)', textDecoration: i.isDone ? 'line-through' : 'none' }}>{i.title}</span>
        </label>
      ))}
    </div>
  );
}

function EquipmentCard() {
  const isAdmin = useAuthStore((s) => s.user?.role === 'Admin');
  const { data, loading, error, reload } = useAsync(() => equipmentService.list());
  const [addOpen, setAddOpen] = useState(false);

  async function serviced(id: string, name: string) {
    try { await equipmentService.service(id); toast.success(`ТО отмечено: ${name}`); reload(); } catch (e) { toast.error(apiError(e)); }
  }
  async function remove(id: string, name: string) {
    if (!confirm(`Удалить «${name}»?`)) return;
    try { await equipmentService.remove(id); reload(); } catch (e) { toast.error(apiError(e)); }
  }

  return (
    <div className="card">
      <div className="card-header">
        <div className="card-title">ТО ОБОРУДОВАНИЯ</div>
        <button className="btn btn-sm btn-primary" onClick={() => setAddOpen(true)}>+ Оборудование</button>
      </div>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading ? <Loading /> : !data?.length ? <Empty icon="🔧" text="Оборудование не добавлено" /> :
        data.map((e) => (
          <div className="metric-row" key={e.id}>
            <div>
              <div className="fw-bold" style={{ fontSize: 12 }}>{e.name}</div>
              <div className="text-muted text-sm">Последнее ТО: {dateRu(e.lastServicedAt)} · каждые {e.intervalDays} дн.{e.notes ? ` · ${e.notes}` : ''}</div>
            </div>
            <div className="flex-gap">
              <div style={{ textAlign: 'right' }}>
                <span className={`badge ${e.isOverdue ? 'badge-red' : e.daysLeft <= 7 ? 'badge-yellow' : 'badge-green'}`}>
                  {e.isOverdue ? `⚠️ Просрочено на ${-e.daysLeft} дн.` : e.daysLeft <= 7 ? `Через ${e.daysLeft} дн.` : '✅ ОК'}
                </span>
                <div className="text-muted text-sm">Следующее: {dateRu(e.nextServiceAt)}</div>
              </div>
              <button className="btn btn-sm btn-success" onClick={() => serviced(e.id, e.name)}>✓ ТО выполнено</button>
              {isAdmin && <button className="btn btn-sm btn-danger" onClick={() => remove(e.id, e.name)} aria-label="Удалить">🗑</button>}
            </div>
          </div>
        ))}
      {addOpen && <AddEquipmentModal onClose={() => setAddOpen(false)} onDone={() => { setAddOpen(false); reload(); }} />}
    </div>
  );
}

function AddEquipmentModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState(() => ({ name: '', intervalDays: 30, lastServicedAt: new Date().toISOString().slice(0, 10), notes: '' }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await equipmentService.create({ ...f, notes: f.notes || undefined });
      toast.success('Оборудование добавлено');
      onDone();
    } catch (err) {
      toast.error(apiError(err));
    }
  }
  return (
    <Modal title="ОБОРУДОВАНИЕ" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field"><label>Название *</label><input required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Подъёмник #3" /></div>
        <div className="form-grid">
          <div className="field"><label>Интервал ТО, дней</label><input type="number" min={1} max={730} value={f.intervalDays} onChange={(e) => setF({ ...f, intervalDays: +e.target.value })} /></div>
          <div className="field"><label>Последнее ТО</label><input type="date" value={f.lastServicedAt} onChange={(e) => setF({ ...f, lastServicedAt: e.target.value })} /></div>
        </div>
        <div className="field"><label>Заметка</label><input maxLength={500} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <div className="flex-gap" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Отмена</button>
          <button className="btn btn-primary">Добавить</button>
        </div>
      </form>
    </Modal>
  );
}

// Пороговые значения для подсветки (данные датчиков — симуляция, см. ТЗ BE-OPS-03)
const SENSOR_ALERT: Record<string, (v: number) => boolean> = {
  temperature: (v) => v > 25,
  pressure: (v) => v < 4.5,
  humidity: (v) => v > 55,
  oil_level: (v) => v < 50,
};
const SENSOR_ICON: Record<string, string> = { temperature: '🌡️', pressure: '💨', humidity: '💧', oil_level: '🛢️' };

function IotTab() {
  const { data, loading, reload } = useAsync(() => operationsService.sensors());
  return (
    <div>
      <div className="flex-between mb-16">
        <span className="text-muted text-sm">⚠️ Демо-режим: показания симулируются, реальные датчики не подключены.</span>
        <button className="btn btn-secondary btn-sm" onClick={reload}>🔄 Обновить</button>
      </div>
      {loading ? <Loading /> : (
        <div className="stats-grid">
          {(data ?? []).map((s) => {
            const alert = SENSOR_ALERT[s.type]?.(s.value) ?? false;
            return (
              <div className="stat-card" key={s.name} style={{ borderTopColor: alert ? 'var(--red)' : 'var(--green)' }}>
                <div className="stat-icon">{SENSOR_ICON[s.type] ?? '📟'}</div>
                <div className="stat-value" style={{ fontSize: 26, color: alert ? 'var(--red)' : undefined }}>{s.value} {s.unit}</div>
                <div className="stat-label">{s.name}</div>
                <span className={`stat-change ${alert ? 'down' : 'up'}`}>{alert ? '⚠️ Алерт' : '✅ Норма'}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SlaTab() {
  const { data, loading, error, reload } = useAsync(() => operationsService.slaViolations());
  return (
    <div className="card" style={{ padding: 0 }}>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading ? <Loading /> : !data?.length ? <Empty icon="✅" text="Нарушений SLA нет" /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Заказ</th><th>Клиент</th><th>Статус</th><th>SLA (ч)</th><th>Прошло (ч)</th><th>Превышение</th></tr></thead>
            <tbody>
              {data.map((v) => (
                <tr key={v.orderId}>
                  <td className="fw-bold text-orange font-mono text-sm">{v.orderNumber}</td>
                  <td>{v.customerName}</td>
                  <td>{STATUS_LABELS_RU[v.status] ?? v.status}</td>
                  <td className="font-mono">{v.slaHours}</td>
                  <td className="font-mono text-red">{v.elapsedHours}</td>
                  <td><span className="badge badge-red">⚠️ +{v.overHours} ч</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const CRITERIA: { key: keyof MysteryAuditScore; label: string }[] = [
  { key: 'greeting', label: 'Приветствие клиента' },
  { key: 'speed', label: 'Скорость обслуживания' },
  { key: 'cleanliness', label: 'Чистота боксов' },
  { key: 'politeness', label: 'Вежливость мастера' },
  { key: 'repairQuality', label: 'Качество ремонта' },
  { key: 'billAccuracy', label: 'Правильность счёта' },
  { key: 'handoverTime', label: 'Время выдачи авто' },
];

function MysteryTab() {
  const [scores, setScores] = useState<MysteryAuditScore>({ greeting: 5, speed: 5, cleanliness: 5, politeness: 5, repairQuality: 5, billAccuracy: 5, handoverTime: 5 });
  const history = useAsync(() => operationsService.mysteryAudits());

  async function save() {
    try { await operationsService.saveMysteryAudit(scores); toast.success('Аудит сохранён'); history.reload(); } catch (e) { toast.error(apiError(e)); }
  }

  const total = (Object.values(scores).reduce((a, b) => a + b, 0) / CRITERIA.length).toFixed(2);

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header"><div className="card-title">MYSTERY SHOPPER</div><span className="fw-bold text-orange" style={{ fontFamily: 'Bebas Neue', fontSize: 22 }}>{total}/5</span></div>
        {CRITERIA.map((c) => (
          <div className="metric-row" key={c.key}>
            <span className="metric-name">{c.label}</span>
            <div className="flex-gap">
              {[1, 2, 3, 4, 5].map((v) => (
                <button key={v} type="button" onClick={() => setScores({ ...scores, [c.key]: v })}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, opacity: v <= scores[c.key] ? 1 : 0.25 }}
                  aria-label={`${c.label}: ${v}`}>⭐</button>
              ))}
            </div>
          </div>
        ))}
        <button className="btn btn-primary w-full mt-16" style={{ justifyContent: 'center' }} onClick={save}>💾 Сохранить аудит</button>
      </div>
      <div className="card">
        <div className="card-header"><div className="card-title">ИСТОРИЯ АУДИТОВ</div></div>
        {history.loading ? <Loading /> : !history.data?.length ? <Empty text="Аудитов ещё не было" /> : history.data.map((h) => (
          <div className="metric-row" key={h.id}>
            <div><div className="fw-bold" style={{ fontSize: 12 }}>Mystery Shopper</div><div className="text-muted text-sm">{new Date(h.createdAt).toLocaleString('ru-RU')}</div></div>
            <div className="fw-bold text-orange" style={{ fontFamily: 'Bebas Neue', fontSize: 20 }}>{h.totalScore}/5.0</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AuditTab() {
  const { data, loading, error, reload } = useAsync(() => operationsService.auditLogs());
  return (
    <div className="card" style={{ padding: 0 }}>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading ? <Loading /> : !data?.length ? <Empty icon="📜" text="Журнал пуст" /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Время</th><th>Пользователь</th><th>Действие</th><th>Объект</th><th>Детали</th></tr></thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id}>
                  <td className="font-mono text-sm">{new Date(l.createdAt).toLocaleString('ru-RU')}</td>
                  <td><span className="badge badge-blue">{l.userName}</span></td>
                  <td>{l.action}</td>
                  <td className="text-muted">{l.objectType}{l.objectId ? ` · ${l.objectId.slice(0, 8)}` : ''}</td>
                  <td className="text-muted font-mono text-sm">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
