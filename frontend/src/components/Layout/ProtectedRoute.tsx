import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { homeFor } from './navigation';
import type { Role } from '../../types';

/**
 * UX-защита маршрутов. Настоящая проверка прав — на сервере ([Authorize(Roles=...)]),
 * здесь мы лишь не показываем пользователю недоступные страницы.
 */
export function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const location = useLocation();

  if (!accessToken || !user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;

  return <Outlet />;
}
