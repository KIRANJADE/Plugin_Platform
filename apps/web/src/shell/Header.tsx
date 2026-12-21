import { useUiStore } from '../shared/state/uiStore';
import { HealthIndicator } from './HealthIndicator';
import styles from './Header.module.scss';

export function Header(): React.JSX.Element {
  const toggle = useUiStore((s) => s.toggleSidebar);
  const open = useUiStore((s) => s.sidebarOpen);
  return (
    <header className={styles['header']}>
      <button
        type="button"
        className={styles['menu']}
        aria-label="Toggle navigation"
        aria-expanded={open}
        onClick={toggle}
      >
        ☰
      </button>
      <div className={styles['right']}>
        <HealthIndicator />
      </div>
    </header>
  );
}
