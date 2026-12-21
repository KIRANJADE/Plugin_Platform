import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import PersonOutlineOutlinedIcon from '@mui/icons-material/PersonOutlineOutlined';
import { useQueryClient } from '@tanstack/react-query';
import { NavLink, useNavigate } from 'react-router';
import { useAuthStore } from '../features/auth/authStore';
import { useSession } from '../features/auth/SessionContext';
import { usePlugins } from '../features/plugin-admin/hooks';
import { useUiStore } from '../shared/state/uiStore';
import { Icon, pluginIconName } from '../shared/ui/Icon';
import type { IconName } from '../shared/ui/Icon';
import styles from './Sidebar.module.scss';

const linkClass = ({ isActive }: { isActive: boolean }): string =>
  [styles['link'], isActive ? styles['current'] : undefined].filter(Boolean).join(' ');

function Item({
  to,
  icon,
  label,
  end,
}: {
  to: string;
  icon: IconName;
  label: string;
  end?: boolean;
}): React.JSX.Element {
  const close = useUiStore((s) => s.closeSidebar);
  return (
    <NavLink to={to} end={end ?? false} className={linkClass} onClick={close}>
      <Icon name={icon} size={18} />
      <span>{label}</span>
    </NavLink>
  );
}

export function Sidebar(): React.JSX.Element {
  const plugins = usePlugins();
  const open = useUiStore((s) => s.sidebarOpen);
  const user = useAuthStore((s) => s.user);
  const session = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const closeSidebar = useUiStore((s) => s.closeSidebar);
  const active = plugins.data?.filter((p) => p.state === 'active') ?? [];

  const signOut = async (): Promise<void> => {
    await session.logout();
    queryClient.clear(); // nothing from this user stays in memory
    closeSidebar();
    navigate('/login', { replace: true });
  };

  return (
    <nav className={`${styles['sidebar']} ${open ? styles['open'] : ''}`} aria-label="Main">
      <div className={styles['brand']}>
        <Icon name="logo" size={26} />
        <span>Plugin Platform</span>
      </div>
      <Item to="/" end icon="grid" label="Dashboard" />
      {active.length > 0 && <p className={styles['section']}>Active plugins</p>}
      {active.map((plugin) => (
        <Item key={plugin.id} to={`/plugin/${plugin.id}`} icon={pluginIconName(plugin.id)} label={plugin.name} />
      ))}
      <p className={styles['section']}>Platform</p>
      <Item to="/plugins" icon="activity" label="Plugins" />
      <div className={styles['account']}>
        {user && (
          <p className={styles['user']}>
            <PersonOutlineOutlinedIcon fontSize="small" />
            <span>{user.username}</span>
          </p>
        )}
        <button type="button" className={styles['signOut']} onClick={() => void signOut()}>
          <LogoutOutlinedIcon fontSize="small" />
          <span>Sign out</span>
        </button>
      </div>
    </nav>
  );
}
