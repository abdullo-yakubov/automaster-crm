import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { mechanicsService } from '../../services/mechanics.service';
import { payrollService } from '../../services/extra.service';
import { apiError } from '../../services/features.service';
import { money, useAsync } from '../../lib/useAsync';
import { useAuthStore } from '../../store/authStore';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import { Modal } from '../../components/UI/Modal';
import type { Mechanic } from '../../types';
import type { Payroll } from '../../types/features';

const SPEC: Record<string, string> = { Engine: 'Двигатель', Suspension: 'Подвеска', Electrical: 'Электрика', Body: 'Кузов', General: 'Универсал' };
const LEVELS = ['Junior', 'Middle', 'Senior', 'Expert'];

export function MechanicsPage() {
  const role = useAuthStore((s) => s.user?.role);
  const isAdmin = role === 'Admin';
  const canPayroll = role === 'Admin' || role === 'Accountant';
  const { data, loading, error, reload } = useAsync(() => mechanicsService.list());
  const [createOpen, setCreateOpen] = useState(false);
  const [payroll, setPayroll] = useState<Payroll | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  async function remove(m: Mechanic) {
    if (!confirm(`Удалить мастера ${m.fullName}? Если у него есть заказы — он будет деактивирован.`)) return;
    try { await mechanicsService.remove(m.id); toast.success('Готово'); reload(); } catch (e) { toast.error(apiError(e)); }
  }

  async function openPayroll(m: Mechanic) {
    try { setPayroll(await payrollService.get(m.id)); } catch (e) { toast.error(apiError(e)); }
  }

  const list = (data ?? []).filter((m) => showInactive || m.isActive);

  return (
    <div>
      <PageHeader
        title="МАСТЕРА"
        sub="Рейтинги, зарплата, загрузка"
        actions={
          <div className="flex-gap">
            <label className="text-sm text-muted flex-gap" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> неактивные
            </label>
            {isAdmin && <button className="btn btn-primary" onClick={() => setCreateOpen(true)}>+ Мастер</button>}
          </div>
        }
      />
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading ? <Loading /> : list.length === 0 ? <Empty icon="👨‍🔧" text="Мастеров нет" /> : (
        <div className="grid-3">
          {list.map((m) => (
            <div className="card" key={m.id} style={{ opacity: m.isActive ? 1 : 0.55 }}>
              <div className="flex-gap-lg mb-16">
                <div className="avatar" style={{ width: 52, height: 52, fontSize: 18 }}>{m.fullName[0]}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="fw-bold">{m.fullName}{!m.isActive && <span className="badge badge-gray" style={{ marginLeft: 6 }}>неактивен</span>}</div>
                  <div className="text-muted">{SPEC[m.specialization] ?? m.specialization} · {m.level}</div>
                  <div style={{ marginTop: 4 }}>{'⭐'.repeat(Math.round(m.rating))} <span className="fw-bold text-sm">{m.rating}</span></div>
                </div>
                {isAdmin && m.isActive && <button className="btn btn-sm btn-secondary" onClick={() => remove(m)} aria-label="Удалить">🗑</button>}
              </div>
              <div className="divider" />
              <div className="metric-row"><span className="metric-name">📞 Телефон</span><span className="metric-value font-mono text-sm">{m.phone || '—'}</span></div>
              <div className="metric-row"><span className="metric-name">📦 Завершено заказов</span><span className="metric-value text-orange">{m.completedOrders}</span></div>
              <div className="metric-row"><span className="metric-name">💰 Выручка</span><span className="metric-value">{money(m.revenue)}</span></div>
              <div className="metric-row"><span className="metric-name">💼 Оклад</span><span className="metric-value">{money(m.salary)}</span></div>
              <div className="mt-8">
                <div className="flex-between text-sm text-muted" style={{ marginBottom: 4 }}><span>Загрузка</span><span>{Math.round(m.workloadPercent)}%</span></div>
                <div className="progress-bar"><div className={`progress-fill${m.workloadPercent >= 90 ? ' red' : ''}`} style={{ width: `${m.workloadPercent}%` }} /></div>
              </div>
              {canPayroll && <button className="btn btn-primary w-full mt-16" style={{ justifyContent: 'center' }} onClick={() => openPayroll(m)}>💰 Расчёт зарплаты</button>}
            </div>
          ))}
        </div>
      )}

      {payroll && (
        <Modal title={`ЗАРПЛАТА · ${payroll.period}`} onClose={() => setPayroll(null)}>
          <div className="fw-bold mb-8">{payroll.fullName}</div>
          <div className="metric-row"><span className="metric-name">Оклад</span><span className="metric-value">{money(payroll.salary)}</span></div>
          <div className="metric-row"><span className="metric-name">Выручка за месяц (завершённые заказы)</span><span className="metric-value">{money(payroll.revenue)}</span></div>
          <div className="metric-row"><span className="metric-name">Бонус {Math.round(payroll.bonusRate * 100)}%</span><span className="metric-value text-green">+{money(payroll.bonus)}</span></div>
          <div className="metric-row"><span className="metric-name fw-bold">К выплате</span><span className="metric-value text-orange" style={{ fontSize: 18 }}>{money(payroll.total)}</span></div>
        </Modal>
      )}

      {createOpen && <CreateMechanicModal onClose={() => setCreateOpen(false)} onCreated={() => { setCreateOpen(false); reload(); }} />}
    </div>
  );
}

function CreateMechanicModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ fullName: '', phone: '', specialization: 'Engine', level: 'Middle', salary: 3000 });
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await mechanicsService.create({ ...form, phone: form.phone || undefined });
      toast.success('Мастер добавлен');
      onCreated();
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="НОВЫЙ МАСТЕР" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="field"><label>Имя *</label><input required maxLength={200} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></div>
        <div className="field"><label>Телефон</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+992…" /></div>
        <div className="form-grid">
          <div className="field">
            <label>Специализация</label>
            <select value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })}>
              {Object.entries(SPEC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Уровень</label>
            <select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
              {LEVELS.map((l) => <option key={l}>{l}</option>)}
            </select>
          </div>
        </div>
        <div className="field"><label>Оклад (TJS/мес)</label><input type="number" min={0} value={form.salary} onChange={(e) => setForm({ ...form, salary: Number(e.target.value) })} /></div>
        <div className="flex-gap" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Отмена</button>
          <button className="btn btn-primary" disabled={busy}>Добавить</button>
        </div>
      </form>
    </Modal>
  );
}
