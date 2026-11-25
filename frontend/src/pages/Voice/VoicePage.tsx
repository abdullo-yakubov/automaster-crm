import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { apiError, voiceService } from '../../services/features.service';
import { timeRu, useAsync } from '../../lib/useAsync';
import type { VoiceResult } from '../../types/features';
import { Empty, PageHeader } from '../../components/UI/States';

// Минимальные типы Web Speech API (нет в стандартной lib.dom)
interface SpeechResultEvent { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }
interface SpeechRecognitionLike {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void; stop: () => void;
}
type SpeechCtor = new () => SpeechRecognitionLike;

function getRecognition(): SpeechCtor | null {
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const COMMANDS = [
  ['добавить замену масла', 'Новый заказ с услугой «Замена масла»'],
  ['диагностика', 'Новый заказ с услугой «Диагностика»'],
  ['новый заказ', 'Открывает форму заказа'],
  ['статистика', 'Показывает дашборд'],
  ['список клиентов', 'Переходит в CRM'],
  ['склад', 'Открывает склад'],
  ['финансы', 'Открывает финансы'],
  ['канбан', 'Открывает Kanban-доску'],
];

export function VoicePage() {
  const navigate = useNavigate();
  const Recognition = getRecognition();
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [typed, setTyped] = useState('');
  const [result, setResult] = useState<VoiceResult | null>(null);
  const history = useAsync(() => voiceService.history());

  useEffect(() => () => recRef.current?.stop(), []);

  async function process(text: string) {
    if (!text.trim()) return;
    try {
      const r = await voiceService.command(text.trim());
      setResult(r);
      history.reload();
      if (r.recognized && r.route) {
        const url = r.prefillService ? `${r.route}&service=${encodeURIComponent(r.prefillService)}` : r.route;
        setTimeout(() => navigate(url), 900);
      }
    } catch (e) {
      toast.error(apiError(e));
    }
  }

  function start() {
    if (!Recognition) return;
    const rec = new Recognition();
    rec.lang = 'ru-RU';
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (e) => {
      const text = Array.from(e.results).map((r) => r[0].transcript).join('');
      setTranscript(text);
      if (e.results[0]?.isFinal) process(text);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed') toast.error('Доступ к микрофону запрещён');
      else if (e.error !== 'no-speech' && e.error !== 'aborted') toast.error(`Ошибка распознавания: ${e.error}`);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setTranscript('');
    setResult(null);
    setListening(true);
    rec.start();
  }

  function stop() {
    recRef.current?.stop();
    setListening(false);
  }

  function submitTyped(e: FormEvent) {
    e.preventDefault();
    setTranscript(typed);
    process(typed);
    setTyped('');
  }

  return (
    <div>
      <PageHeader title="ГОЛОСОВОЙ АССИСТЕНТ" sub="Голосовые команды для мастеров и управления" />
      <div className="grid-2">
        <div className="card center">
          <div className={`voice-icon${listening ? ' listening' : ''}`}>{listening ? '🔴' : '🎤'}</div>
          {Recognition ? (
            <>
              <div className="text-muted mb-16">{listening ? 'Слушаю…' : 'Нажмите кнопку и произнесите команду'}</div>
              <button className="btn btn-primary" style={{ padding: '14px 40px', fontSize: 15 }} onClick={listening ? stop : start}>
                {listening ? '⏹️ Остановить' : '🎙️ Начать запись'}
              </button>
            </>
          ) : (
            <div className="text-muted mb-16">Браузер не поддерживает распознавание речи (используйте Chrome или Edge). Можно ввести команду текстом:</div>
          )}
          <form onSubmit={submitTyped} className="flex-gap mt-16">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Например: новый заказ" maxLength={500} />
            <button className="btn btn-secondary" disabled={!typed.trim()}>▶</button>
          </form>
          <div className="divider" />
          <div style={{ minHeight: 60, padding: 12, background: 'var(--bg3)', borderRadius: 8, fontSize: 13, color: 'var(--text2)', textAlign: 'left' }}>
            {transcript || <span className="text-muted">Распознанный текст появится здесь</span>}
          </div>
          {result && (
            <div className="ai-panel mt-8" style={{ textAlign: 'left' }}>
              <div className="ai-insight">{result.recognized ? '✅' : '❓'} {result.message}</div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header"><div className="card-title">КОМАНДЫ</div></div>
          {COMMANDS.map(([cmd, desc]) => (
            <div className="metric-row" key={cmd}>
              <span className="fw-bold text-orange font-mono" style={{ fontSize: 12 }}>«{cmd}»</span>
              <span className="text-muted text-sm">{desc}</span>
            </div>
          ))}
          <div className="divider" />
          <div className="card-title mb-8">ИСТОРИЯ КОМАНД</div>
          {!history.data || history.data.length === 0 ? <Empty text="История пуста" /> : history.data.slice(0, 10).map((h) => (
            <div className="metric-row" key={h.id}>
              <div>
                <div className="fw-bold" style={{ fontSize: 11 }}>«{h.transcript}»</div>
                <div className="text-muted text-sm">{h.result}</div>
              </div>
              <span className="font-mono text-muted text-sm">{timeRu(h.createdAt)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
