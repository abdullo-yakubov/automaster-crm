import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { authService } from '../../services/auth.service';
import { useAuthStore } from '../../store/authStore';
import { ALL_NAV_ITEMS, homeFor } from '../../components/Layout/navigation';

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await authService.login(email.trim(), password);
      setAuth(res.user, res.accessToken);
      toast.success(`Добро пожаловать, ${res.user.fullName.split(' ')[0]}!`);
      // Возвращаем на запрошенную страницу, только если она доступна роли.
      const from = (location.state as { from?: string } | null)?.from;
      const allowed = from && ALL_NAV_ITEMS.some((i) => i.to === from && i.roles.includes(res.user.role));
      navigate(allowed ? from! : homeFor(res.user.role), { replace: true });
    } catch (err) {
      const r = (err as { response?: { status?: number; data?: { error?: string } } }).response;
      if (r?.status === 429) setError('Слишком много попыток входа. Подождите минуту.');
      else setError(r?.data?.error ?? 'Не удалось войти. Проверьте подключение к серверу.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <form className="card login-card" onSubmit={handleSubmit}>
        <div className="logo-area" style={{ borderBottom: 'none', justifyContent: 'center', padding: '0 0 20px' }}>
          <div className="logo-icon">🔧</div>
          <div className="logo-text">
            <div className="logo-title">AutoMaster</div>
            <div className="logo-sub">CRM v3 · ДУШАНБЕ</div>
          </div>
        </div>
        <div className="field">
          <label htmlFor="email">{t('email')}</label>
          <input id="email" value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="username" required autoFocus />
        </div>
        <div className="field">
          <label htmlFor="password">{t('password')}</label>
          <input id="password" value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" required />
        </div>
        {error && <div className="error-text" role="alert">{error}</div>}
        <button className="btn btn-primary w-full" type="submit" disabled={loading} style={{ marginTop: 8, justifyContent: 'center' }}>
          {loading ? '…' : t('login')}
        </button>
      </form>
    </div>
  );
}
