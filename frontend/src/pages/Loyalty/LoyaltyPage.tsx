import { useState } from 'react';
import toast from 'react-hot-toast';
import { loyaltyService } from '../../services/loyalty.service';
import { apiError } from '../../services/features.service';
import { money, useAsync } from '../../lib/useAsync';
import { useAuthStore } from '../../store/authStore';
import { StatCard } from '../../components/UI/StatCard';
import { Modal } from '../../components/UI/Modal';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import type { LoyaltyTopCustomer } from '../../types';

const RANK = ['gold', 'silver', 'bronze'];
const STATUS: Record<string, [string, string]> = { Vip: ['badge-yellow', '⭐ VIP'], Corporate: ['badge-blue', '🏢 Корп.'], Regular: ['badge-gray', 'Обычный'] };

export function LoyaltyPage() {
  const stats = useAsync(() => loyaltyService.stats());
  const top = useAsync(() => loyaltyService.top(20));
  const [target, setTarget] = useState<LoyaltyTopCustomer | null>(null);
  const reloadAll = () => { stats.reload(); top.reload(); };

  const s = stats.data;
  return (
    <div>
      <PageHeader title="ЛОЯЛЬНОСТЬ" sub="VIP-статусы, баллы (1 балл за каждые 100 TJS), лидерборд" />
      {s && (
        <div className="stats-grid">
          <StatCard icon="👥" label="Участников" value={s.totalMembers} />
          <StatCard icon="⭐" label="VIP клиентов" value={s.vipCount} />
          <StatCard icon="🎯" label="Начислено баллов" value={s.pointsAwarded.toLocaleString('ru-RU')} />
          <StatCard icon="🎁" label="Списано баллов" value={s.pointsRedeemed.toLocaleString('ru-RU')} />
        </div>
      )}
      <div className="card">
        <div className="card-header"><div className="card-title">ТОП КЛИЕНТЫ</div></div>
        {top.error ? <ErrorBox message={top.error} onRetry={top.reload} /> : top.loading ? <Loading /> : !top.data?.length ? <Empty icon="⭐" text="Нет клиентов" /> :
          top.data.map((c, i) => {
            const [cls, label] = STATUS[c.status] ?? STATUS.Regular;
            return (
              <div className="leaderboard-item" key={c.customerId}>
                <div className={`rank ${RANK[i] ?? ''}`}>{i + 1}</div>
                <div className="avatar">{c.fullName[0]}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{c.fullName}</div>
                  <div className="text-sm text-muted">⭐ {c.loyaltyPoints} баллов</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="fw-bold text-orange" style={{ fontSize: 13 }}>{money(c.totalSpent)}</div>
                  <span className={`badge ${cls}`}>{label}</span>
                </div>
                <button className="btn btn-sm btn-secondary" onClick={() => setTarget(c)}>± Баллы</button>
              </div>
            );
          })}
      </div>
      {target && <PointsModal customer={target} onClose={() => setTarget(null)} onDone={() => { setTarget(null); reloadAll(); }} />}
    </div>
  );
}

function PointsModal({ customer, onClose, onDone }: { customer: LoyaltyTopCustomer; onClose: () => void; onDone: () => void }) {
  const role = useAuthStore((s) => s.user?.role);
  const [points, setPoints] = useState(100);
  const [note, setNote] = useState('');

  async function run(kind: 'award' | 'redeem') {
    if (points <= 0) return;
    if (kind === 'redeem' && points > customer.loyaltyPoints) { toast.error('Недостаточно баллов'); return; }
    try {
      await (kind === 'award' ? loyaltyService.award : loyaltyService.redeem)(customer.customerId, points, note || undefined);
      toast.success(kind === 'award' ? `Начислено ${points}` : `Списано ${points}`);
      onDone();
    } catch (e) {
      toast.error(apiError(e));
    }
  }

  return (
    <Modal title="БАЛЛЫ ЛОЯЛЬНОСТИ" onClose={onClose}
      footer={<>
        <button className="btn btn-secondary" onClick={onClose}>Отмена</button>
        <button className="btn btn-danger" onClick={() => run('redeem')}>− Списать</button>
        {(role === 'Admin' || role === 'Manager') && <button className="btn btn-success" onClick={() => run('award')}>+ Начислить</button>}
      </>}>
      <div className="fw-bold">{customer.fullName}</div>
      <div className="text-muted text-sm mb-16">Баланс: {customer.loyaltyPoints} баллов</div>
      <div className="field"><label>Баллов</label><input type="number" min={1} value={points} onChange={(e) => setPoints(Number(e.target.value))} /></div>
      <div className="field"><label>Комментарий</label><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Акция «Приведи друга»" /></div>
    </Modal>
  );
}
