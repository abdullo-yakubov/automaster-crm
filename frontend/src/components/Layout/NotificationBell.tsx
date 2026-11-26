import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationsService } from '../../services/extra.service';
import { useAsync } from '../../lib/useAsync';

const REFRESH_MS = 60_000;
const KIND_BADGE = { danger: 'badge-red', warning: 'badge-yellow', success: 'badge-green', info: 'badge-blue' } as const;

export function NotificationBell() {
  const navigate = useNavigate();
  const { data, reload } = useAsync(() => notificationsService.list());
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(reload, REFRESH_MS);
    return () => clearInterval(t);
  }, [reload]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const items = data ?? [];
  const total = items.reduce((s, n) => s + n.count, 0);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="topbar-btn" title="Уведомления" aria-label={`Уведомления: ${total}`} onClick={() => setOpen((o) => !o)} style={{ position: 'relative' }}>
        🔔
        {total > 0 && (
          <span className="nav-badge" style={{ position: 'absolute', top: -4, right: -4, marginLeft: 0, background: 'var(--red)' }}>{total > 99 ? '99+' : total}</span>
        )}
      </button>
      {open && (
        <div className="card" style={{ position: 'absolute', right: 0, top: 44, width: 320, zIndex: 200, boxShadow: 'var(--shadow)', marginBottom: 0 }}>
          <div className="card-header"><div className="card-title">УВЕДОМЛЕНИЯ</div></div>
          {items.length === 0 ? <div className="text-muted text-sm">Новых уведомлений нет ✅</div> : items.map((n) => (
            <button
              key={n.text}
              className="metric-row w-full"
              style={{ background: 'none', border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer', color: 'var(--text)', textAlign: 'left' }}
              onClick={() => { setOpen(false); navigate(n.link); }}
            >
              <span style={{ fontSize: 12 }}>{n.icon} {n.text}</span>
              <span className={`badge ${KIND_BADGE[n.kind]}`}>{n.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
