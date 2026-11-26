import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { ordersService, type CreateOrderRequest } from '../../services/orders.service';
import { apiError } from '../../services/features.service';
import { bookingExtra, orderDetailService } from '../../services/extra.service';
import { mechanicsService } from '../../services/mechanics.service';
import { StatusBadge, LicensePlate } from '../../components/UI/Badge';
import { Modal } from '../../components/UI/Modal';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import { dateRu, money, useAsync } from '../../lib/useAsync';
import { useAuthStore } from '../../store/authStore';
import { ORDER_STATUSES, STATUS_LABELS_RU } from '../../types';
import type { Mechanic } from '../../types';

const PRIORITY: Record<string, [string, string]> = {
  Urgent: ['badge-red', '🔥 Срочный'],
  High: ['badge-yellow', '⚡ Высокий'],
  Normal: ['badge-gray', 'Обычный'],
};

export function OrdersPage() {
  const { t } = useTranslation();
  const role = useAuthStore((s) => s.user?.role);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // ?new=1&service=…  — из AI, голоса, топбара; ?booking=<id>&name=&phone=&service= — из расписания
  const showCreate = searchParams.get('new') === '1';
  const prefill = {
    service: searchParams.get('service') ?? '',
    name: searchParams.get('name') ?? '',
    phone: searchParams.get('phone') ?? '',
    bookingId: searchParams.get('booking'),
  };
  const setShowCreate = (open: boolean) => setSearchParams(open ? { new: '1' } : {}, { replace: true });

  const orders = useAsync(
    () => ordersService.list({ status: statusFilter || undefined, search: search || undefined, limit: 100 }),
    [statusFilter, search],
  );
  const mechanics = useAsync(() => mechanicsService.list());

  async function handleExport() {
    try {
      const blob = await ordersService.exportCsv();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'orders.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(apiError(e, 'Экспорт недоступен для вашей роли'));
    }
  }

  async function handleDelete(id: string, number: string) {
    if (!confirm(`Удалить заказ ${number}?`)) return;
    try {
      await ordersService.remove(id);
      toast.success('Заказ удалён');
      orders.reload();
    } catch (e) {
      toast.error(apiError(e));
    }
  }

  return (
    <div>
      <PageHeader
        title={t('orders').toUpperCase()}
        sub="Управление заказами и ремонтами"
        actions={
          <div className="flex-gap">
            <input placeholder={`🔍 ${t('search')}`} value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 220 }} />
            {(role === 'Admin' || role === 'Accountant') && <button className="btn btn-secondary" onClick={handleExport}>⬇️ CSV</button>}
            <button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ {t('newOrder')}</button>
          </div>
        }
      />

      <div className="filter-chips">
        <div className={`chip ${!statusFilter ? 'active' : ''}`} onClick={() => setStatusFilter('')}>{t('all')}</div>
        {ORDER_STATUSES.map((s) => (
          <div key={s} className={`chip ${statusFilter === s ? 'active' : ''}`} onClick={() => setStatusFilter(s)}>{STATUS_LABELS_RU[s]}</div>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        {orders.error ? <ErrorBox message={orders.error} onRetry={orders.reload} /> : orders.loading && !orders.data ? <Loading /> :
          !orders.data?.items.length ? <Empty icon="🔩" text="Заказов не найдено" /> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>№</th><th>Клиент</th><th>Авто</th><th>Услуга</th><th>Мастер</th><th>{t('status')}</th><th>Сумма</th><th>Дата</th><th>{t('actions')}</th></tr>
                </thead>
                <tbody>
                  {orders.data.items.map((o) => (
                    <tr key={o.id}>
                      <td className="font-mono text-sm fw-bold text-orange">{o.orderNumber}</td>
                      <td>{o.customerName}<div className="text-muted text-sm">{o.customerPhone}</div></td>
                      <td>{o.vehicleMakeModel}<div><LicensePlate value={o.licensePlate} /></div></td>
                      <td style={{ maxWidth: 180 }}>{o.serviceDescription}</td>
                      <td>{o.mechanicName || '—'}</td>
                      <td><StatusBadge status={o.status} /></td>
                      <td className="fw-bold font-mono">{money(o.totalCost)}</td>
                      <td className="text-muted text-sm">{dateRu(o.createdAt)}</td>
                      <td>
                        <div className="flex-gap">
                          <button className="btn btn-sm btn-secondary" title="Открыть" onClick={() => setDetailId(o.id)}>👁</button>
                          {role === 'Admin' && <button className="btn btn-sm btn-danger" title="Удалить" onClick={() => handleDelete(o.id, o.orderNumber)}>🗑</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </div>

      {detailId && <OrderDetailModal id={detailId} onClose={() => setDetailId(null)} onChanged={orders.reload} />}

      {showCreate && (
        <CreateOrderModal
          mechanics={mechanics.data ?? []}
          prefill={prefill}
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); orders.reload(); }}
        />
      )}
    </div>
  );
}

function OrderDetailModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const role = useAuthStore((s) => s.user?.role);
  const { data, loading, error, reload } = useAsync(() => orderDetailService.get(id), [id]);
  const [busy, setBusy] = useState(false);

  async function setStatus(status: string) {
    setBusy(true);
    try {
      await ordersService.updateStatus(id, status);
      toast.success(`Статус: ${STATUS_LABELS_RU[status]}`);
      reload();
      onChanged();
    } catch (e) {
      toast.error(apiError(e));
    } finally {
      setBusy(false);
    }
  }

  async function pdf() {
    try { await orderDetailService.pdf(id, data!.order.orderNumber); } catch (e) { toast.error(apiError(e)); }
  }

  const o = data?.order;
  const [pCls, pLabel] = PRIORITY[o?.priority ?? 'Normal'] ?? PRIORITY.Normal;

  return (
    <Modal
      title={o ? `ЗАКАЗ ${o.orderNumber}` : 'ЗАКАЗ'}
      onClose={onClose}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose}>Закрыть</button>
        {role !== 'Mechanic' && <button className="btn btn-primary" onClick={pdf} disabled={!o}>📄 Заказ-наряд PDF</button>}
      </>}
    >
      {error ? <ErrorBox message={error} onRetry={reload} /> : loading || !o ? <Loading /> : (
        <>
          <div className="grid-2 mb-16">
            <div><div className="form-label">КЛИЕНТ</div><div className="fw-bold">{o.customerName}</div><div className="text-muted">{o.customerPhone}</div></div>
            <div><div className="form-label">АВТОМОБИЛЬ</div><div className="fw-bold">{o.vehicleMakeModel}</div><LicensePlate value={o.licensePlate} /></div>
          </div>
          <div className="grid-2 mb-16">
            <div><div className="form-label">УСЛУГА</div><div>{o.serviceDescription}</div></div>
            <div><div className="form-label">МАСТЕР</div><div>{o.mechanicName ?? 'не назначен'}</div></div>
          </div>
          <div className="grid-3 mb-16">
            <div><div className="form-label">СТАТУС</div><StatusBadge status={o.status} /></div>
            <div><div className="form-label">ПРИОРИТЕТ</div><span className={`badge ${pCls}`}>{pLabel}</span></div>
            <div><div className="form-label">ДАТА</div><div className="font-mono text-sm">{new Date(o.createdAt).toLocaleString('ru-RU')}</div></div>
          </div>
          <div className="grid-3">
            <div className="stat-card" style={{ padding: 12 }}><div className="text-muted text-sm">РАБОТА</div><div className="stat-value" style={{ fontSize: 20 }}>{money(o.laborCost)}</div></div>
            <div className="stat-card" style={{ padding: 12 }}><div className="text-muted text-sm">ЗАПЧАСТИ</div><div className="stat-value" style={{ fontSize: 20 }}>{money(o.partsCost)}</div></div>
            <div className="stat-card" style={{ padding: 12, borderColor: 'var(--border-orange)' }}><div className="text-muted text-sm">ИТОГО</div><div className="stat-value" style={{ fontSize: 20, color: 'var(--orange)' }}>{money(o.totalCost)}</div></div>
          </div>
          <div className="divider" />
          <div className="form-label">СМЕНА СТАТУСА</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {ORDER_STATUSES.map((s) => (
              <button key={s} disabled={busy || s === o.status} className={`btn btn-sm ${s === o.status ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setStatus(s)}>
                {STATUS_LABELS_RU[s]}
              </button>
            ))}
          </div>
          {o.note && (<><div className="divider" /><div className="form-label">ЗАМЕТКА</div><div className="text-sm" style={{ color: 'var(--text2)' }}>{o.note}</div></>)}
          <div className="divider" />
          <div className="form-label">ИСТОРИЯ СТАТУСОВ</div>
          {data!.timeline.length === 0 ? <div className="text-muted text-sm">Изменений не было</div> : (
            <div className="timeline">
              {[...data!.timeline].reverse().map((e) => (
                <div className="timeline-item" key={e.id}>
                  <div className="timeline-date">{new Date(e.createdAt).toLocaleString('ru-RU')}{e.userName ? ` · ${e.userName}` : ''}</div>
                  <div className="timeline-text"><strong>{STATUS_LABELS_RU[e.status] ?? e.status}</strong>{e.note ? ` — ${e.note}` : ''}</div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

interface Prefill { service: string; name: string; phone: string; bookingId: string | null }

function CreateOrderModal({ mechanics, prefill, onClose, onCreated }: { mechanics: Mechanic[]; prefill: Prefill; onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    customerName: prefill.name,
    customerPhone: prefill.phone || '+992',
    vehicleMake: '',
    vehicleModel: '',
    licensePlate: '',
    vin: '',
    mileage: 0,
    serviceDescription: prefill.service,
    mechanicId: '',
    priority: 'Normal',
    laborCost: 0,
    partsCost: 0,
    note: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const body: CreateOrderRequest = {
      ...form,
      licensePlate: form.licensePlate.trim().toUpperCase(),
      vin: form.vin.trim() || undefined,
      mechanicId: form.mechanicId || undefined,
      note: form.note.trim() || undefined,
    };
    try {
      if (prefill.bookingId) await bookingExtra.convert(prefill.bookingId, body);
      else await ordersService.create(body);
      toast.success(prefill.bookingId ? 'Запись превращена в заказ' : 'Заказ создан');
      onCreated();
    } catch (err) {
      setError(apiError(err, 'Не удалось создать заказ. Проверьте данные.'));
    } finally {
      setBusy(false);
    }
  }

  const total = form.laborCost + form.partsCost;

  return (
    <Modal title={prefill.bookingId ? 'ЗАКАЗ ИЗ ЗАПИСИ' : t('newOrder').toUpperCase()} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="field"><label>Имя клиента *</label><input required value={form.customerName} onChange={(e) => set('customerName', e.target.value)} placeholder="Алишер Назаров" /></div>
          <div className="field"><label>Телефон *</label><input required value={form.customerPhone} onChange={(e) => set('customerPhone', e.target.value)} placeholder="+992931234567" /></div>
        </div>
        <div className="form-grid">
          <div className="field"><label>Марка *</label><input required value={form.vehicleMake} onChange={(e) => set('vehicleMake', e.target.value)} placeholder="Toyota" /></div>
          <div className="field"><label>Модель *</label><input required value={form.vehicleModel} onChange={(e) => set('vehicleModel', e.target.value)} placeholder="Camry" /></div>
        </div>
        <div className="form-grid">
          <div className="field"><label>Гос. номер *</label><input required value={form.licensePlate} onChange={(e) => set('licensePlate', e.target.value)} style={{ textTransform: 'uppercase' }} placeholder="0123 TJ 01" /></div>
          <div className="field"><label>VIN</label><input value={form.vin} maxLength={17} onChange={(e) => set('vin', e.target.value.toUpperCase())} /></div>
        </div>
        <div className="form-grid">
          <div className="field"><label>Пробег (км)</label><input type="number" min={0} value={form.mileage} onChange={(e) => set('mileage', Number(e.target.value))} /></div>
          <div className="field">
            <label>Приоритет</label>
            <select value={form.priority} onChange={(e) => set('priority', e.target.value)}>
              <option value="Normal">Обычный</option>
              <option value="High">Высокий ⚡</option>
              <option value="Urgent">Срочный 🔥</option>
            </select>
          </div>
        </div>
        <div className="field"><label>Услуга / описание работ *</label><textarea required rows={2} value={form.serviceDescription} onChange={(e) => set('serviceDescription', e.target.value)} /></div>
        <div className="field">
          <label>Мастер</label>
          <select value={form.mechanicId} onChange={(e) => set('mechanicId', e.target.value)}>
            <option value="">Авто-назначение</option>
            {mechanics.filter((m) => m.isActive).map((m) => <option key={m.id} value={m.id}>{m.fullName}</option>)}
          </select>
        </div>
        <div className="form-grid">
          <div className="field"><label>Стоимость работ (TJS)</label><input type="number" min={0} value={form.laborCost} onChange={(e) => set('laborCost', Number(e.target.value))} /></div>
          <div className="field"><label>Стоимость запчастей (TJS)</label><input type="number" min={0} value={form.partsCost} onChange={(e) => set('partsCost', Number(e.target.value))} /></div>
        </div>
        <div className="field"><label>Примечание</label><input value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="Внутренняя заметка…" /></div>
        {total > 0 && (
          <div className="flex-between" style={{ background: 'var(--orange-glow)', border: '1px solid var(--border-orange)', borderRadius: 8, padding: 12 }}>
            <span>Итого:</span>
            <span className="fw-bold text-orange" style={{ fontFamily: 'Bebas Neue', fontSize: 20 }}>{money(total)}</span>
          </div>
        )}
        {error && <div className="error-text">{error}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t('cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  );
}
