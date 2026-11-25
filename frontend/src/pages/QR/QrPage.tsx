import { useState } from 'react';
import QRCode from 'qrcode';
import toast from 'react-hot-toast';
import { apiError, marketingService, qrService } from '../../services/features.service';
import { ordersService } from '../../services/orders.service';
import { dateRu, useAsync } from '../../lib/useAsync';
import type { QrVerification, SignedQr } from '../../types/features';
import { STATUS_LABELS_RU } from '../../types';
import { Empty, PageHeader, Tabs } from '../../components/UI/States';

type Tab = 'booking' | 'payment' | 'warranty' | 'promo' | 'verify';

async function toDataUrl(text: string) {
  return QRCode.toDataURL(text, { width: 360, margin: 1, errorCorrectionLevel: 'M' });
}

export function QrPage() {
  const [tab, setTab] = useState<Tab>('booking');
  return (
    <div>
      <PageHeader title="QR СИСТЕМА" sub="QR для записи, оплаты, гарантии и промо. Платёжные, гарантийные и промо-QR подписаны сервером — подделать их нельзя." />
      <Tabs<Tab>
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'booking', label: 'Запись' },
          { id: 'payment', label: 'Оплата' },
          { id: 'warranty', label: 'Гарантия' },
          { id: 'promo', label: 'Промо' },
          { id: 'verify', label: 'Проверка QR' },
        ]}
      />
      {tab === 'booking' && <BookingQr />}
      {tab === 'payment' && <OrderQr kind="payment" />}
      {tab === 'warranty' && <OrderQr kind="warranty" />}
      {tab === 'promo' && <PromoQr />}
      {tab === 'verify' && <VerifyQr />}
    </div>
  );
}

function QrOutput({ image, label, file }: { image: string | null; label?: string; file: string }) {
  function download() {
    if (!image) return;
    const a = document.createElement('a');
    a.href = image;
    a.download = `${file}.png`;
    a.click();
  }
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <div className="qr-box">
        {image ? <img src={image} alt={label ?? 'QR'} /> : <span style={{ color: '#999', fontSize: 12 }}>QR появится здесь</span>}
      </div>
      {label && <div className="text-muted center" style={{ fontSize: 12 }}>{label}</div>}
      <button className="btn btn-secondary btn-sm mt-8" disabled={!image} onClick={download}>⬇️ Скачать PNG</button>
    </div>
  );
}

function BookingQr() {
  const [url, setUrl] = useState('https://automaster.tj/booking');
  const [label, setLabel] = useState('Записаться на ремонт — AutoMaster');
  const [image, setImage] = useState<string | null>(null);

  async function generate() {
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
    } catch {
      toast.error('Укажите корректный адрес http(s)://');
      return;
    }
    setImage(await toDataUrl(url));
  }

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header"><div className="card-title">QR ЗАПИСЬ НА СЕРВИС</div></div>
        <div className="form-group"><label className="form-label">Ссылка на онлайн-запись</label><input value={url} onChange={(e) => setUrl(e.target.value)} /></div>
        <div className="form-group"><label className="form-label">Подпись под QR</label><input value={label} onChange={(e) => setLabel(e.target.value)} /></div>
        <button className="btn btn-primary w-full" onClick={generate}>📱 Сгенерировать QR</button>
      </div>
      <QrOutput image={image} label={label} file="QR_booking" />
    </div>
  );
}

function OrderQr({ kind }: { kind: 'payment' | 'warranty' }) {
  const isWarranty = kind === 'warranty';
  const orders = useAsync(
    () => ordersService.list({ status: isWarranty ? 'Completed' : undefined, limit: 50 })
      .then((p) => (isWarranty ? p.items : p.items.filter((o) => o.status !== 'Completed' && o.totalCost > 0))),
    [kind],
  );
  const [orderId, setOrderId] = useState('');
  const [signed, setSigned] = useState<SignedQr | null>(null);
  const [image, setImage] = useState<string | null>(null);

  async function generate() {
    if (!orderId) { toast.error('Выберите заказ'); return; }
    try {
      const s = isWarranty ? await qrService.warranty(orderId) : await qrService.payment(orderId);
      setSigned(s);
      setImage(await toDataUrl(s.payload));
      toast.success('QR сгенерирован и подписан');
    } catch (e) {
      toast.error(apiError(e));
    }
  }

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header"><div className="card-title">{isWarranty ? 'QR ГАРАНТИЙНЫЙ ТАЛОН' : 'QR ДЛЯ ОПЛАТЫ'}</div></div>
        <div className="form-group">
          <label className="form-label">{isWarranty ? 'Завершённый заказ' : 'Неоплаченный заказ'}</label>
          <select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
            <option value="">— Выберите заказ —</option>
            {orders.data?.map((o) => (
              <option key={o.id} value={o.id}>
                {o.orderNumber} — {o.customerName} · {o.licensePlate} · {o.totalCost} TJS{isWarranty ? '' : ` (${STATUS_LABELS_RU[o.status] ?? o.status})`}
              </option>
            ))}
          </select>
        </div>
        {orders.data?.length === 0 && <div className="text-muted text-sm mb-8">Подходящих заказов нет.</div>}
        <button className="btn btn-primary w-full" onClick={generate}>{isWarranty ? '🛡️ Создать QR гарантии' : '💳 Создать QR оплаты'}</button>
        {signed && <div className="text-muted text-sm mt-8">Действителен до {new Date(signed.expiresAt).toLocaleString('ru-RU')}</div>}
        <div className="text-muted text-sm mt-8">
          {isWarranty ? 'Гарантия — 180 дней с даты завершения.' : 'Сумма берётся из заказа на сервере и не может быть изменена в QR. Срок действия — 24 часа.'}
        </div>
      </div>
      <QrOutput image={image} label={signed?.label} file={`QR_${kind}`} />
    </div>
  );
}

function PromoQr() {
  const promos = useAsync(() => marketingService.promos().then((l) => l.filter((p) => p.isActive && !p.isExpired)));
  const [code, setCode] = useState('');
  const [signed, setSigned] = useState<SignedQr | null>(null);
  const [image, setImage] = useState<string | null>(null);

  async function generate() {
    if (!code) { toast.error('Выберите промокод'); return; }
    try {
      const s = await qrService.promo(code);
      setSigned(s);
      setImage(await toDataUrl(s.payload));
    } catch (e) {
      toast.error(apiError(e));
    }
  }

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header"><div className="card-title">QR ПРОМОКОД</div></div>
        <div className="form-group">
          <label className="form-label">Активный промокод</label>
          <select value={code} onChange={(e) => setCode(e.target.value)}>
            <option value="">— Выберите —</option>
            {promos.data?.map((p) => <option key={p.id} value={p.code}>{p.code} · −{p.discountPercent}% · до {dateRu(p.expiresAt)}</option>)}
          </select>
        </div>
        {promos.data?.length === 0 && <div className="text-muted text-sm mb-8">Нет активных промокодов — создайте их в разделе «Маркетинг».</div>}
        <button className="btn btn-primary w-full" onClick={generate}>🎟️ Создать QR промо</button>
      </div>
      <QrOutput image={image} label={signed?.label} file="QR_promo" />
    </div>
  );
}

const FIELD_LABELS: Record<string, string> = {
  order: 'Заказ', client: 'Клиент', vehicle: 'Автомобиль', service: 'Работы', completed: 'Выполнено',
  until: 'Гарантия до', amount: 'Сумма', currency: 'Валюта', code: 'Промокод', discount: 'Скидка',
};
const TYPE_LABELS: Record<string, string> = { warranty: 'Гарантийный талон', payment: 'Оплата', promo: 'Промокод' };

function VerifyQr() {
  const [payload, setPayload] = useState('');
  const [result, setResult] = useState<QrVerification | null>(null);

  async function verify() {
    if (!payload.trim()) return;
    try { setResult(await qrService.verify(payload.trim())); } catch (e) { toast.error(apiError(e)); }
  }

  return (
    <div className="grid-2">
      <div className="card">
        <div className="card-header"><div className="card-title">ПРОВЕРКА ПОДЛИННОСТИ QR</div></div>
        <div className="form-group">
          <label className="form-label">Содержимое QR (отсканируйте и вставьте текст)</label>
          <textarea rows={4} value={payload} onChange={(e) => setPayload(e.target.value)} placeholder="AM1.eyJ0Ijoid2Fy..." />
        </div>
        <button className="btn btn-primary w-full" onClick={verify} disabled={!payload.trim()}>🔍 Проверить</button>
      </div>
      <div className="card">
        <div className="card-header"><div className="card-title">РЕЗУЛЬТАТ</div></div>
        {!result ? <Empty icon="🔍" text="Вставьте содержимое QR-кода" /> : (
          <>
            <div className={`badge ${result.isValid ? 'badge-green' : 'badge-red'} mb-16`} style={{ fontSize: 13 }}>
              {result.isValid ? '✅ Подлинный' : `❌ ${result.reason}`}
            </div>
            {result.type && <div className="metric-row"><span className="metric-name">Тип</span><span className="metric-value">{TYPE_LABELS[result.type] ?? result.type}</span></div>}
            {result.data && Object.entries(result.data).map(([k, v]) => (
              <div className="metric-row" key={k}><span className="metric-name">{FIELD_LABELS[k] ?? k}</span><span className="metric-value">{v}</span></div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
