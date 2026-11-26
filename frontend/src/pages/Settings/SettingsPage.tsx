import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { settingsService } from '../../services/settings.service';
import { dataService } from '../../services/extra.service';
import { apiError } from '../../services/features.service';
import { useUiStore } from '../../store/uiStore';
import { PageHeader } from '../../components/UI/States';
import type { ImportResult } from '../../types/features';

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

export function SettingsPage() {
  const { i18n } = useTranslation();
  const { theme, toggleTheme, lang, setLang } = useUiStore();
  const [form, setForm] = useState({ serviceName: '', address: '', phone: '', currency: 'TJS' });
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    settingsService.get()
      .then((s) => setForm({ serviceName: s.serviceName, address: s.address, phone: s.phone, currency: s.currency }))
      .catch((e) => toast.error(apiError(e)));
  }, []);

  async function handleSave() {
    try {
      await settingsService.update({ ...form, theme, language: lang });
      toast.success('Настройки сохранены');
    } catch (e) {
      toast.error(apiError(e));
    }
  }

  function handleSetLang(l: 'ru' | 'tj') {
    setLang(l);
    i18n.changeLanguage(l);
  }

  async function handleExport() {
    try {
      const data = await settingsService.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `automaster-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(apiError(e));
    }
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) { toast.error('Файл больше 10 МБ'); return; }
    let json: unknown;
    try {
      json = JSON.parse(await file.text());
    } catch {
      toast.error('Файл не является корректным JSON');
      return;
    }
    try {
      const r = await dataService.import(json);
      setImportResult(r);
      toast.success('Импорт завершён');
    } catch (err) {
      toast.error(apiError(err, 'Импорт не удался'));
    }
  }

  async function handleReset() {
    if (!confirm('Стереть ВСЕ бизнес-данные и загрузить демо? Действие необратимо.')) return;
    if (prompt('Для подтверждения введите СБРОС') !== 'СБРОС') return;
    try {
      await dataService.resetDemo();
      toast.success('Демо-данные загружены');
    } catch (e) {
      toast.error(apiError(e, 'Сброс недоступен'));
    }
  }

  return (
    <div>
      <PageHeader title="НАСТРОЙКИ" sub="Конфигурация системы" />
      <div className="grid-2">
        <div className="card">
          <div className="card-header"><div className="card-title">СЕРВИС</div></div>
          <div className="field"><label>Название сервиса</label><input value={form.serviceName} onChange={(e) => setForm({ ...form, serviceName: e.target.value })} /></div>
          <div className="field"><label>Адрес</label><input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
          <div className="field"><label>Телефон</label><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div className="field"><label>Валюта</label>
            <select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              <option value="TJS">TJS — сомони</option>
              <option value="USD">USD</option>
              <option value="RUB">RUB</option>
            </select>
          </div>
          <button className="btn btn-primary" onClick={handleSave}>💾 Сохранить</button>
        </div>

        <div className="stack">
          <div className="card" style={{ marginBottom: 0 }}>
            <div className="card-header"><div className="card-title">ДАННЫЕ</div></div>
            <div className="flex-gap" style={{ flexWrap: 'wrap' }}>
              <button className="btn btn-secondary" onClick={handleExport}>⬇️ Экспорт (JSON)</button>
              <button className="btn btn-secondary" onClick={() => fileRef.current?.click()}>⬆️ Импорт</button>
              <button className="btn btn-danger" onClick={handleReset}>🗑 Сброс к демо</button>
              <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={handleImport} />
            </div>
            <div className="text-muted text-sm mt-8">
              Импорт объединяет данные: существующие клиенты (по телефону), авто (по номеру), запчасти (по артикулу) не перезаписываются.
              Поддерживается бэкап старой HTML-версии AutoMaster. Сброс к демо доступен только в режиме разработки.
            </div>
            {importResult && (
              <div className="ai-panel mt-8" style={{ marginBottom: 0 }}>
                <div className="ai-insights">
                  <div className="ai-insight">Добавлено: клиентов {importResult.customers}, авто {importResult.vehicles}, мастеров {importResult.mechanics}, запчастей {importResult.parts}, транзакций {importResult.transactions}</div>
                  <div className="ai-insight">Пропущено (дубликаты/некорректные): {importResult.skipped}</div>
                  {importResult.warnings.map((w) => <div className="ai-insight text-yellow" key={w}>{w}</div>)}
                </div>
              </div>
            )}
          </div>

          <div className="card" style={{ marginBottom: 0 }}>
            <div className="card-header"><div className="card-title">ТЕМА & ЯЗЫК</div></div>
            <div className="flex-gap mb-8">
              <button className="btn btn-secondary" onClick={toggleTheme}>{theme === 'dark' ? '🌙 Тёмная' : '☀️ Светлая'} — переключить</button>
            </div>
            <div className="flex-gap">
              <button className={`btn ${lang === 'ru' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => handleSetLang('ru')}>Русский</button>
              <button className={`btn ${lang === 'tj' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => handleSetLang('tj')}>Тоҷикӣ</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
