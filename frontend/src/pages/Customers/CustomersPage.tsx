import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { customersService } from '../../services/customers.service';
import { customerDetailService } from '../../services/extra.service';
import { apiError } from '../../services/features.service';
import { dateRu, money, useAsync } from '../../lib/useAsync';
import { useAuthStore } from '../../store/authStore';
import { Modal } from '../../components/UI/Modal';
import { StatusBadge } from '../../components/UI/Badge';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import type { Customer } from '../../types';

const STATUS: Record<string, [string, string]> = { Vip: ['badge-yellow', '⭐ VIP'], Corporate: ['badge-blue', '🏢 Корпоративный'], Regular: ['badge-gray', 'Обычный'] };

export function CustomersPage() {
  const isAdmin = useAuthStore((s) => s.user?.role === 'Admin');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const customers = useAsync(() => customersService.list({ search: search || undefined, limit: 100 }), [search]);

  async function handleDelete(c: Customer) {
    if (!confirm(`Удалить клиента ${c.fullName}?`)) return;
    try { await customersService.remove(c.id); toast.success('Клиент удалён'); customers.reload(); } catch (e) { toast.error(apiError(e)); }
  }

  return (
    <div>
      <PageHeader title="КЛИЕНТЫ" sub="База клиентов, история, лояльность"
        actions={
          <div className="flex-gap">
            <input placeholder="🔍 Имя или телефон" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
            <button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ Клиент</button>
          </div>
        } />

      <div className="card" style={{ padding: 0 }}>
        {customers.error ? <ErrorBox message={customers.error} onRetry={customers.reload} /> : customers.loading && !customers.data ? <Loading /> :
          !customers.data?.items.length ? <Empty icon="👥" text="Клиенты не найдены" /> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Клиент</th><th>Телефон</th><th>Авто</th><th>Последний визит</th><th>Всего оплачено</th><th>Статус</th><th>Баллы</th><th>Действия</th></tr></thead>
                <tbody>
                  {customers.data.items.map((c) => {
                    const [cls, label] = STATUS[c.status] ?? STATUS.Regular;
                    return (
                      <tr key={c.id}>
                        <td><div className="flex-gap"><div className="avatar avatar-sm">{c.fullName[0]}</div><span className="fw-bold">{c.fullName}</span></div></td>
                        <td className="font-mono text-sm">{c.phone}</td>
                        <td>{c.vehicleCount}</td>
                        <td className="text-sm">{dateRu(c.lastVisit)}</td>
                        <td className="fw-bold font-mono">{money(c.totalSpent)}</td>
                        <td><span className={`badge ${cls}`}>{label}</span></td>
                        <td className="text-orange fw-bold">{c.loyaltyPoints}</td>
                        <td>
                          <div className="flex-gap">
                            <button className="btn btn-sm btn-secondary" title="История" onClick={() => setHistoryId(c.id)}>📋</button>
                            {isAdmin && <button className="btn btn-sm btn-danger" title="Удалить" onClick={() => handleDelete(c)}>🗑</button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </div>

      {historyId && <HistoryModal id={historyId} onClose={() => setHistoryId(null)} />}
      {showCreate && <CreateCustomerModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); customers.reload(); }} />}
    </div>
  );
}

function HistoryModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, loading, error, reload } = useAsync(() => customerDetailService.get(id), [id]);
  return (
    <Modal title="ИСТОРИЯ КЛИЕНТА" onClose={onClose}>
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading || !data ? <Loading /> : (
        <>
          <div className="flex-gap-lg mb-16">
            <div className="avatar" style={{ width: 48, height: 48, fontSize: 18 }}>{data.customer.fullName[0]}</div>
            <div style={{ flex: 1 }}>
              <div className="fw-bold">{data.customer.fullName}</div>
              <div className="text-muted text-sm">{data.customer.phone}{data.customer.email ? ` · ${data.customer.email}` : ''}</div>
            </div>
            <div className="inline-stats">
              <div className="inline-stat"><div className="inline-stat-val">{data.orders.length}</div><div className="inline-stat-lbl">Визитов</div></div>
              <div className="inline-stat"><div className="inline-stat-val">{data.customer.loyaltyPoints}</div><div className="inline-stat-lbl">Баллов</div></div>
            </div>
          </div>
          {data.customer.note && <div className="text-sm mb-16" style={{ color: 'var(--text2)' }}>📝 {data.customer.note}</div>}
          <div className="form-label">АВТОМОБИЛИ</div>
          {data.vehicles.length === 0 ? <div className="text-muted text-sm mb-16">Нет</div> : data.vehicles.map((v) => (
            <div className="metric-row" key={v.id}>
              <span>{v.make} {v.model} {v.year} <span className="plate">{v.licensePlate}</span></span>
              <span className="text-muted font-mono text-sm">{v.mileage.toLocaleString('ru-RU')} км</span>
            </div>
          ))}
          <div className="divider" />
          <div className="form-label">ЗАКАЗЫ</div>
          {data.orders.length === 0 ? <div className="text-muted text-sm">Заказов нет</div> : (
            <div className="timeline">
              {data.orders.map((o) => (
                <div className="timeline-item" key={o.id}>
                  <div className="timeline-date">{dateRu(o.createdAt)} · {o.orderNumber}</div>
                  <div className="timeline-text"><strong>{o.serviceDescription}</strong> · {o.vehicleMakeModel} · <span className="text-orange fw-bold">{money(o.totalCost)}</span></div>
                  <div style={{ marginTop: 4 }}><StatusBadge status={o.status} /></div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

function CreateCustomerModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState({ fullName: '', phone: '+992', email: '', birthday: '', status: 'Regular', vehicleMake: '', vehicleModel: '', licensePlate: '', note: '' });
  const [error, setError] = useState('');
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const opt = (v: string) => v.trim() || undefined;
    try {
      await customersService.create({
        fullName: f.fullName.trim(), phone: f.phone.trim(), email: opt(f.email), birthday: opt(f.birthday), status: f.status,
        note: opt(f.note), vehicleMake: opt(f.vehicleMake), vehicleModel: opt(f.vehicleModel), licensePlate: opt(f.licensePlate.toUpperCase()),
      });
      toast.success('Клиент добавлен');
      onCreated();
    } catch (err) {
      setError(apiError(err, 'Не удалось создать клиента'));
    }
  }

  return (
    <Modal title="НОВЫЙ КЛИЕНТ" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="field"><label>Полное имя *</label><input required value={f.fullName} onChange={(e) => set('fullName', e.target.value)} /></div>
          <div className="field"><label>Телефон *</label><input required value={f.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+992XXXXXXXXX" /></div>
        </div>
        <div className="form-grid">
          <div className="field"><label>Email</label><input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></div>
          <div className="field"><label>День рождения</label><input type="date" value={f.birthday} onChange={(e) => set('birthday', e.target.value)} /></div>
        </div>
        <div className="form-grid-3">
          <div className="field"><label>Марка авто</label><input value={f.vehicleMake} onChange={(e) => set('vehicleMake', e.target.value)} /></div>
          <div className="field"><label>Модель</label><input value={f.vehicleModel} onChange={(e) => set('vehicleModel', e.target.value)} /></div>
          <div className="field"><label>Гос. номер</label><input value={f.licensePlate} onChange={(e) => set('licensePlate', e.target.value)} style={{ textTransform: 'uppercase' }} /></div>
        </div>
        <div className="field"><label>Статус</label>
          <select value={f.status} onChange={(e) => set('status', e.target.value)}>
            <option value="Regular">Обычный</option>
            <option value="Vip">VIP ⭐</option>
            <option value="Corporate">Корпоративный 🏢</option>
          </select>
        </div>
        <div className="field"><label>Примечание</label><input value={f.note} onChange={(e) => set('note', e.target.value)} /></div>
        {error && <div className="error-text">{error}</div>}
        <div className="flex-gap" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn btn-primary">Сохранить</button>
        </div>
      </form>
    </Modal>
  );
}
