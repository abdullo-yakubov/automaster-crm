import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/Layout/ProtectedRoute';
import { Layout } from './components/Layout/Layout';
import { ALL_NAV_ITEMS, homeFor } from './components/Layout/navigation';
import { authService } from './services/auth.service';
import { useAuthStore } from './store/authStore';
import { LoginPage } from './pages/Login/LoginPage';
import { Loading } from './components/UI/States';

// Ленивая загрузка: каждая страница — отдельный chunk.
const page = (loader: () => Promise<Record<string, ComponentType>>, name: string) =>
  lazy(() => loader().then((m) => ({ default: m[name] })));

const PAGES: Record<string, ComponentType> = {
  '/dashboard': page(() => import('./pages/Dashboard/DashboardPage'), 'DashboardPage'),
  '/orders': page(() => import('./pages/Orders/OrdersPage'), 'OrdersPage'),
  '/kanban': page(() => import('./pages/Kanban/KanbanPage'), 'KanbanPage'),
  '/schedule': page(() => import('./pages/Schedule/SchedulePage'), 'SchedulePage'),
  '/customers': page(() => import('./pages/Customers/CustomersPage'), 'CustomersPage'),
  '/vehicles': page(() => import('./pages/Vehicles/VehiclesPage'), 'VehiclesPage'),
  '/loyalty': page(() => import('./pages/Loyalty/LoyaltyPage'), 'LoyaltyPage'),
  '/mechanics': page(() => import('./pages/Mechanics/MechanicsPage'), 'MechanicsPage'),
  '/warehouse': page(() => import('./pages/Warehouse/WarehousePage'), 'WarehousePage'),
  '/finance': page(() => import('./pages/Finance/FinancePage'), 'FinancePage'),
  '/analytics': page(() => import('./pages/Analytics/AnalyticsPage'), 'AnalyticsPage'),
  '/ai': page(() => import('./pages/AI/AiPage'), 'AiPage'),
  '/digital-twin': page(() => import('./pages/DigitalTwin/DigitalTwinPage'), 'DigitalTwinPage'),
  '/voice': page(() => import('./pages/Voice/VoicePage'), 'VoicePage'),
  '/marketing': page(() => import('./pages/Marketing/MarketingPage'), 'MarketingPage'),
  '/qr': page(() => import('./pages/QR/QrPage'), 'QrPage'),
  '/client-portal': page(() => import('./pages/ClientPortal/ClientPortalPage'), 'ClientPortalPage'),
  '/operations': page(() => import('./pages/Operations/OperationsPage'), 'OperationsPage'),
  '/branches': page(() => import('./pages/Branches/BranchesPage'), 'BranchesPage'),
  '/bi': page(() => import('./pages/BI/BiPage'), 'BiPage'),
  '/reports': page(() => import('./pages/Reports/ReportsPage'), 'ReportsPage'),
  '/settings': page(() => import('./pages/Settings/SettingsPage'), 'SettingsPage'),
};

function HomeRedirect() {
  const role = useAuthStore((s) => s.user?.role);
  return <Navigate to={homeFor(role)} replace />;
}

function App() {
  const [bootstrapped, setBootstrapped] = useState(false);
  const setAuth = useAuthStore((s) => s.setAuth);
  const clearAuth = useAuthStore((s) => s.clearAuth);

  useEffect(() => {
    authService
      .refresh()
      .then((res) => setAuth(res.user, res.accessToken))
      .catch(() => clearAuth())
      .finally(() => setBootstrapped(true));
  }, [setAuth, clearAuth]);

  if (!bootstrapped) return null;

  return (
    <BrowserRouter>
      <Suspense fallback={<div className="content"><Loading /></div>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              {ALL_NAV_ITEMS.map(({ to, roles }) => {
                const Page = PAGES[to];
                return (
                  <Route key={to} element={<ProtectedRoute roles={roles} />}>
                    <Route path={to} element={<Page />} />
                  </Route>
                );
              })}
            </Route>
          </Route>

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
