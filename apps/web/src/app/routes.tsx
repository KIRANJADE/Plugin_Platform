import { Route, Routes } from 'react-router';
import { LoginPage } from '../features/auth/LoginPage';
import { ProtectedRoute } from '../features/auth/ProtectedRoute';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { PluginAdminPage } from '../features/plugin-admin/PluginAdminPage';
import type { ModuleLoader } from '../plugins/loader';
import { PluginPage } from '../plugins/PluginPage';
import { AppShell } from '../shell/AppShell';
import { EmptyState } from '../shared/ui/EmptyState';

export function AppRoutes({ loadModule }: { loadModule?: ModuleLoader }): React.JSX.Element {
  return (
    <Routes>
      <Route path="login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage {...(loadModule ? { load: loadModule } : {})} />} />
          <Route path="plugin/:pluginId" element={<PluginPage {...(loadModule ? { load: loadModule } : {})} />} />
          <Route path="plugins" element={<PluginAdminPage />} />
          <Route path="*" element={<EmptyState title="Page not found" />} />
        </Route>
      </Route>
    </Routes>
  );
}
