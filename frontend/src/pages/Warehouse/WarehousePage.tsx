import { useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { warehouseService } from '../../services/warehouse.service';
import { apiError } from '../../services/features.service';
import { money, useAsync } from '../../lib/useAsync';
import { StatCard } from '../../components/UI/StatCard';
import { Modal } from '../../components/UI/Modal';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import type { Part } from '../../types';

const PART_CATEGORIES: Record<string, string> = {
  Filters: 'Фильтры', Oils: 'Масла', Brakes: 'Тормоза', Suspension: 'Подвеска',
  Engine: 'Двигатель', Electrical: 'Электрика', Body: 'Кузов', Consumables: 'Расходники',
};
const FILTERS = [{ key: 'all', label: 'Все' }, { key: 'low', label: '⚠️ Мало' }, { key: 'ok', label: '✅ ОК' }];

export function WarehousePage() {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [restock, setRestock] = useState<Part | null>(null);

  const parts = useAsync(() => warehouseService.list({ filter: filter === 'all' ? undefined : filter, search: search || undefined }), [filter, search]);
  const stats = useAsync(() => warehouseService.stats());
  const reloadAll = () => { parts.reload(); stats.reload(); };

  async function handleDelete(p: Part) {
    if (!confirm(`Удалить «${p.name}»?`)) return;
    try { await warehouseService.remove(p.id); toast.success('Запчасть удалена'); reloadAll(); } catch (e) { toast.error(apiError(e)); }
  }

  const s = stats.data;
  return (
    <div>
      <PageHeader
        title="СКЛАД"
        sub="Остатки, закупки, контроль минимума"
        actions={
          <div className="flex-gap">
            <input placeholder="🔍 Название или артикул" value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
            <button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ Запчасть</button>
          </div>
        }
      />

      {s && (
        <div className="stats-grid">
          <StatCard icon="📦" label="Позиций" value={s.totalItems} />
          <StatCard icon="⚠️" label="Мало остатков" value={s.lowStockCount} />
          <StatCard icon="💰" label="Стоимость склада" value={money(s.totalValue)} />
          <StatCard icon="🔄" label="Расход запчастей за месяц" value={money(s.monthlyTurnover)} />
        </div>
      )}

      <div className="filter-chips">
        {FILTERS.map((f) => (
          <div key={f.key} className={`chip ${filter === f.key ? 'active' : ''}`} onClick={() => setFilter(f.key)}>{f.label}</div>
        ))}
      </div>

      <div className="card" style={{ padding: 0 }}>
        {parts.error ? <ErrorBox message={parts.error} onRetry={parts.reload} /> : parts.loading && !parts.data ? <Loading /> :
          !parts.data?.length ? <Empty icon="📦" text="Нет позиций" /> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Запчасть</th><th>Артикул</th><th>Категория</th><th>Остаток</th><th>Мин.</th><th>Закупка</th><th>Продажа</th><th>Маржа</th><th>Статус</th><th>Действия</th></tr>
                </thead>
                <tbody>
                  {parts.data.map((p) => {
                    const low = p.quantity <= p.minQuantity;
                    const pct = Math.min(100, Math.round((p.quantity / Math.max(1, p.minQuantity * 3)) * 100));
                    const marginCls = p.marginPercent >= 30 ? 'badge-green' : p.marginPercent >= 15 ? 'badge-yellow' : 'badge-red';
                    return (
                      <tr key={p.id}>
                        <td>
                          <div className="fw-bold" style={{ fontSize: 12 }}>{p.name}</div>
                          <div className="stock-bar" style={{ marginTop: 4 }}><div className="stock-fill" style={{ width: `${pct}%`, background: low ? 'var(--red)' : 'var(--green)' }} /></div>
                        </td>
                        <td className="font-mono text-sm text-muted">{p.sku}</td>
                        <td><span className="badge badge-blue">{PART_CATEGORIES[p.category] ?? p.category}</span></td>
                        <td className="fw-bold font-mono" style={{ color: low ? 'var(--red)' : undefined }}>{p.quantity} шт.</td>
                        <td className="font-mono text-sm text-muted">{p.minQuantity}</td>
                        <td className="font-mono">{money(p.purchasePrice)}</td>
                        <td className="fw-bold font-mono">{money(p.salePrice)}</td>
                        <td><span className={`badge ${marginCls}`}>{p.marginPercent.toFixed(0)}%</span></td>
                        <td><span className={`badge ${low ? 'badge-red' : 'badge-green'}`}>{low ? '⚠️ Мало' : '✅ ОК'}</span></td>
                        <td>
                          <div className="flex-gap">
                            <button className="btn btn-sm btn-success" onClick={() => setRestock(p)}>+ Пополнить</button>
                            <button className="btn btn-sm btn-danger" onClick={() => handleDelete(p)} aria-label="Удалить">🗑</button>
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

      {restock && <RestockModal part={restock} onClose={() => setRestock(null)} onDone={() => { setRestock(null); reloadAll(); }} />}
      {showCreate && <CreatePartModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); reloadAll(); }} />}
    </div>
  );
}

function RestockModal({ part, onClose, onDone }: { part: Part; onClose: () => void; onDone: () => void }) {
  const [qty, setQty] = useState(Math.max(10, part.minQuantity * 2 - part.quantity));
  async function save() {
    if (qty <= 0) return;
    try {
      await warehouseService.updateQuantity(part.id, part.quantity + qty);
      toast.success(`+${qty} шт.: ${part.name}`);
      onDone();
    } catch (e) {
      toast.error(apiError(e));
    }
  }
  return (
    <Modal title="ПОПОЛНЕНИЕ" onClose={onClose}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Отмена</button><button className="btn btn-success" onClick={save} disabled={qty <= 0}>Пополнить</button></>}>
      <div className="fw-bold mb-8">{part.name} <span className="text-muted font-mono text-sm">{part.sku}</span></div>
      <div className="text-muted text-sm mb-16">Сейчас: {part.quantity} шт. · минимум {part.minQuantity}</div>
      <div className="field"><label>Добавить, шт.</label><input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} autoFocus /></div>
      <div className="text-sm">Станет: <strong>{part.quantity + Math.max(0, qty)} шт.</strong></div>
    </Modal>
  );
}

function CreatePartModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState({ name: '', sku: '', category: 'Filters', quantity: 0, minQuantity: 5, purchasePrice: 0, salePrice: 0 });
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await warehouseService.create(f);
      toast.success('Запчасть добавлена');
      onCreated();
    } catch (err) {
      setError(apiError(err, 'Не удалось сохранить'));
    }
  }

  return (
    <Modal title="ДОБАВИТЬ ЗАПЧАСТЬ" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="field"><label>Название *</label><input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="form-grid">
          <div className="field"><label>Артикул</label><input value={f.sku} onChange={(e) => setF({ ...f, sku: e.target.value })} /></div>
          <div className="field"><label>Категория</label>
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {Object.entries(PART_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        </div>
        <div className="form-grid">
          <div className="field"><label>Остаток, шт.</label><input type="number" min={0} value={f.quantity} onChange={(e) => setF({ ...f, quantity: +e.target.value })} /></div>
          <div className="field"><label>Мин. остаток</label><input type="number" min={0} value={f.minQuantity} onChange={(e) => setF({ ...f, minQuantity: +e.target.value })} /></div>
        </div>
        <div className="form-grid">
          <div className="field"><label>Цена закупки (TJS)</label><input type="number" min={0} value={f.purchasePrice} onChange={(e) => setF({ ...f, purchasePrice: +e.target.value })} /></div>
          <div className="field"><label>Цена продажи (TJS)</label><input type="number" min={0} value={f.salePrice} onChange={(e) => setF({ ...f, salePrice: +e.target.value })} /></div>
        </div>
        {error && <div className="error-text">{error}</div>}
        <div className="flex-gap" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Отмена</button>
          <button type="submit" className="btn btn-primary">Сохранить</button>
        </div>
      </form>
    </Modal>
  );
}
