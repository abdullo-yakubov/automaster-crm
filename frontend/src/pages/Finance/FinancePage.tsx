import { useState, type FormEvent } from 'react';
import { Bar, Doughnut } from 'react-chartjs-2';
import toast from 'react-hot-toast';
import { financeService } from '../../services/finance.service';
import { financeExtra } from '../../services/extra.service';
import { apiError } from '../../services/features.service';
import { axisOptions, CHART } from '../../lib/charts';
import { dateRu, money, useAsync } from '../../lib/useAsync';
import { StatCard } from '../../components/UI/StatCard';
import { Modal } from '../../components/UI/Modal';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';

const CATEGORIES = ['Ремонт', 'Запчасти', 'Аренда', 'Зарплата', 'Маркетинг', 'Оборудование', 'Прочее'];

export function FinancePage() {
  const stats = useAsync(() => financeService.stats());
  const tx = useAsync(() => financeService.transactions());
  const chart = useAsync(() => financeExtra.chart(6));
  const expenses = useAsync(() => financeExtra.expenses());
  const [showCreate, setShowCreate] = useState(false);
  const reloadAll = () => { stats.reload(); tx.reload(); chart.reload(); expenses.reload(); };

  const s = stats.data;
  return (
    <div>
      <PageHeader title="ФИНАНСЫ" sub="P&L, денежный поток, структура расходов"
        actions={<button className="btn btn-primary" onClick={() => setShowCreate(true)}>+ Транзакция</button>} />

      {s && (
        <div className="stats-grid">
          <StatCard icon="📈" label="Доход за месяц" value={money(s.revenueThisMonth)} />
          <StatCard icon="📉" label="Расход за месяц" value={money(s.expensesThisMonth)} />
          <StatCard icon="💵" label="Прибыль" value={money(s.profit)} change={{ text: `${s.marginPercent.toFixed(1)}% маржа`, up: s.profit >= 0 }} />
          <StatCard icon="🧾" label="Транзакций" value={tx.data?.length ?? '—'} />
        </div>
      )}

      <div className="chart-grid">
        <div className="card">
          <div className="card-header"><div className="card-title">ДОХОДЫ / РАСХОДЫ (6 МЕС.)</div></div>
          {chart.loading ? <Loading /> : (
            <div className="chart-container" style={{ height: 260 }}>
              <Bar
                data={{
                  labels: (chart.data ?? []).map((p) => p.month),
                  datasets: [
                    { label: 'Доход', data: (chart.data ?? []).map((p) => p.income), backgroundColor: 'rgba(61,220,132,0.75)', borderRadius: 4 },
                    { label: 'Расход', data: (chart.data ?? []).map((p) => p.expense), backgroundColor: 'rgba(255,69,58,0.75)', borderRadius: 4 },
                  ],
                }}
                options={{ scales: axisOptions }}
              />
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-header"><div className="card-title">СТРУКТУРА РАСХОДОВ</div></div>
          {expenses.loading ? <Loading /> : !expenses.data?.length ? <Empty text="Расходов нет" /> : (
            <div className="chart-container" style={{ height: 260 }}>
              <Doughnut
                data={{ labels: expenses.data.map((e) => e.category), datasets: [{ data: expenses.data.map((e) => e.amount), backgroundColor: CHART.series, borderWidth: 0 }] }}
                options={{ plugins: { legend: { position: 'bottom', labels: { boxWidth: 10 } } }, cutout: '62%' }}
              />
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="card-header" style={{ padding: '16px 20px 0' }}><div className="card-title">ТРАНЗАКЦИИ</div></div>
        {tx.error ? <ErrorBox message={tx.error} onRetry={tx.reload} /> : tx.loading ? <Loading /> : !tx.data?.length ? <Empty icon="🧾" text="Нет транзакций" /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Дата</th><th>Описание</th><th>Тип</th><th>Категория</th><th>Сумма</th></tr></thead>
              <tbody>
                {tx.data.slice(0, 200).map((t) => (
                  <tr key={t.id}>
                    <td className="font-mono text-sm">{dateRu(t.date)}</td>
                    <td>{t.description}</td>
                    <td><span className={`badge ${t.type === 'Income' ? 'badge-green' : 'badge-red'}`}>{t.type === 'Income' ? 'Доход' : 'Расход'}</span></td>
                    <td>{t.category}</td>
                    <td className="fw-bold font-mono" style={{ color: t.type === 'Income' ? 'var(--green)' : 'var(--red)' }}>
                      {t.type === 'Income' ? '+' : '−'}{money(t.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && <CreateTransactionModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); reloadAll(); }} />}
    </div>
  );
}

function CreateTransactionModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState(() => ({ type: 'Income', amount: 0, description: '', category: CATEGORIES[0], date: new Date().toISOString().slice(0, 10) }));
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await financeService.create(f);
      toast.success('Транзакция добавлена');
      onCreated();
    } catch (err) {
      setError(apiError(err, 'Не удалось сохранить'));
    }
  }

  return (
    <Modal title="ТРАНЗАКЦИЯ" onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="field"><label>Тип</label>
            <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <option value="Income">Доход 📈</option>
              <option value="Expense">Расход 📉</option>
            </select>
          </div>
          <div className="field"><label>Сумма (TJS)</label><input type="number" min={1} required value={f.amount} onChange={(e) => setF({ ...f, amount: +e.target.value })} /></div>
        </div>
        <div className="field"><label>Описание</label><input required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
        <div className="form-grid">
          <div className="field"><label>Категория</label>
            <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="field"><label>Дата</label><input type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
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
