import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuthStore } from './authStore';

/** Everything inside needs a signed-in user. Others are sent to the login page and brought back after. */
export function ProtectedRoute(): React.JSX.Element {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();
  if (status === 'signedOut') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}
