import { NavLink } from 'react-router';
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
  const active = plugins.data?.filter((p) => p.state === 'active') ?? [];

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
    </nav>
  );
}
