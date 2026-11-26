import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { scheduleService } from '../../services/schedule.service';
import { apiError } from '../../services/features.service';
import { useAsync } from '../../lib/useAsync';
import { Modal } from '../../components/UI/Modal';
import { Empty, ErrorBox, Loading, PageHeader } from '../../components/UI/States';
import type { Booking } from '../../types';

/** Локальная дата YYYY-MM-DD (toISOString дал бы UTC и «вчера» ночью по Душанбе). */
function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const STATUS: Record<string, [string, string]> = {
  Pending: ['badge-yellow', 'Ожидает'],
  Confirmed: ['badge-blue', 'Подтверждена'],
  Converted: ['badge-green', '→ Заказ'],
  Cancelled: ['badge-gray', 'Отменена'],
};

export function SchedulePage() {
  const navigate = useNavigate();
  const [date, setDate] = useState(localToday);
  const [create, setCreate] = useState<string | null>(null);
  const bookings = useAsync(() => scheduleService.bookings(date), [date]);
  const slots = useAsync(() => scheduleService.slots(date), [date]);
  const reloadAll = () => { bookings.reload(); slots.reload(); };

  async function handleCancel(b: Booking) {
    if (!confirm(`Отменить запись ${b.customerName} на ${b.time}?`)) return;
    try { await scheduleService.remove(b.id); toast.success('Запись отменена'); reloadAll(); } catch (e) { toast.error(apiError(e)); }
  }

  function toOrder(b: Booking) {
    const q = new URLSearchParams({ new: '1', booking: b.id, name: b.customerName, phone: b.phone, service: b.service });
    navigate(`/orders?${q}`);
  }

  return (
    <div>
      <PageHeader title="РАСПИСАНИЕ" sub="Онлайн-запись клиентов и слоты (08:00–18:00)"
        actions={
          <div className="flex-gap">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 170 }} />
            <button className="btn btn-primary" onClick={() => setCreate('08:00')}>+ Записать</button>
          </div>
        } />

      <div className="chart-grid">
        <div className="card">
          <div className="card-header"><div className="card-title">ЗАПИСЬ НА {new Date(date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }).toUpperCase()}</div></div>
          {bookings.error ? <ErrorBox message={bookings.error} onRetry={bookings.reload} /> : bookings.loading ? <Loading /> :
            !bookings.data?.length ? <Empty icon="📅" text="Записей на этот день нет" /> :
              bookings.data.map((b) => {
                const [cls, label] = STATUS[b.status] ?? ['badge-gray', b.status];
                const open = b.status === 'Pending' || b.status === 'Confirmed';
                return (
                  <div className="vehicle-card" key={b.id}>
                    <div className="avatar">{b.customerName[0]}</div>
                    <div className="vehicle-info">
                      <div className="vehicle-name">{b.customerName} <span className={`badge ${cls}`}>{label}</span></div>
                      <div className="vehicle-meta">{b.phone} · {b.service}</div>
                    </div>
                    <div className="fw-bold text-orange" style={{ fontFamily: 'Bebas Neue', fontSize: 22 }}>{b.time}</div>
                    {open && (
                      <div className="flex-gap">
                        <button className="btn btn-sm btn-success" onClick={() => toOrder(b)}>→ Заказ</button>
                        <button className="btn btn-sm btn-secondary" onClick={() => handleCancel(b)} aria-label="Отменить">✕</button>
                      </div>
                    )}
                  </div>
                );
              })}
        </div>

        <div className="card">
          <div className="card-header"><div className="card-title">СЛОТЫ</div></div>
          {slots.loading ? <Loading /> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {(slots.data ?? []).map((s) => (
                <button
                  key={s.time}
                  disabled={!s.isFree}
                  onClick={() => setCreate(s.time)}
                  title={s.isFree ? 'Записать на это время' : 'Занято'}
                  style={{
                    padding: 10, textAlign: 'center', borderRadius: 8, fontWeight: 700, border: '1px solid var(--border)',
                    background: s.isFree ? 'rgba(61,220,132,0.12)' : 'rgba(255,69,58,0.12)',
                    color: s.isFree ? 'var(--green)' : 'var(--red)', cursor: s.isFree ? 'pointer' : 'not-allowed', fontFamily: 'JetBrains Mono',
                  }}
                >
                  {s.time}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {create && (
        <CreateBookingModal
          date={date}
          time={create}
          freeTimes={(slots.data ?? []).filter((s) => s.isFree).map((s) => s.time)}
          onClose={() => setCreate(null)}
          onCreated={() => { setCreate(null); reloadAll(); }}
        />
      )}
    </div>
  );
}

function CreateBookingModal({ date, time: initialTime, freeTimes, onClose, onCreated }: { date: string; time: string; freeTimes: string[]; onClose: () => void; onCreated: () => void }) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('+992');
  const [time, setTime] = useState(freeTimes.includes(initialTime) ? initialTime : freeTimes[0] ?? '');
  const [service, setService] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await scheduleService.create({ customerName, phone, date, time, service });
      toast.success('Запись создана');
      onCreated();
    } catch (err) {
      setError(apiError(err, 'Не удалось создать запись'));
    }
  }

  return (
    <Modal title="ОНЛАЙН ЗАПИСЬ" onClose={onClose}>
      {freeTimes.length === 0 ? <Empty icon="⛔" text="Свободных слотов на эту дату нет" /> : (
        <form onSubmit={handleSubmit}>
          <div className="form-grid">
            <div className="field"><label>Клиент *</label><input required value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></div>
            <div className="field"><label>Телефон *</label><input required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+992XXXXXXXXX" /></div>
          </div>
          <div className="form-grid">
            <div className="field"><label>Дата</label><input value={new Date(date).toLocaleDateString('ru-RU')} disabled /></div>
            <div className="field"><label>Время</label>
              <select value={time} onChange={(e) => setTime(e.target.value)}>
                {freeTimes.map((tm) => <option key={tm}>{tm}</option>)}
              </select>
            </div>
          </div>
          <div className="field"><label>Услуга *</label><input required value={service} onChange={(e) => setService(e.target.value)} placeholder="Замена масла" /></div>
          {error && <div className="error-text">{error}</div>}
          <div className="flex-gap" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>Отмена</button>
            <button type="submit" className="btn btn-primary">✅ Записать</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
