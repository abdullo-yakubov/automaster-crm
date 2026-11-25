import { useCallback, useEffect, useRef, useState } from 'react';
import { apiError } from '../services/features.service';

interface AsyncState<T> {
  key: string;
  data: T | null;
  error: string | null;
}

/**
 * Загрузка данных с loading/error и reload.
 * loading вычисляется (ключ запроса ≠ ключ последнего ответа), поэтому эффект
 * не вызывает setState синхронно, а устаревшие ответы отбрасываются.
 */
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<AsyncState<T>>({ key: '', data: null, error: null });
  const loaderRef = useRef(loader);
  const key = `${JSON.stringify(deps)}#${nonce}`;

  useEffect(() => {
    loaderRef.current = loader;
  });

  useEffect(() => {
    let cancelled = false;
    loaderRef.current()
      .then((data) => { if (!cancelled) setState({ key, data, error: null }); })
      .catch((e) => {
        if (!cancelled) setState((s) => ({ key, data: s.data, error: apiError(e, 'Не удалось загрузить данные') }));
      });
    return () => { cancelled = true; };
  }, [key]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  return {
    data: state.data,
    loading: state.key !== key,
    error: state.key === key ? state.error : null,
    reload,
  };
}

export const money = (v: number) => `${Math.round(v).toLocaleString('ru-RU')} TJS`;
export const dateRu = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('ru-RU') : '—');
export const timeRu = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
