import { useEffect } from 'react';
import { Outlet } from 'react-router';
import { useUiStore } from '../shared/state/uiStore';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { ToastHost } from './ToastHost';
import styles from './AppShell.module.scss';

export function AppShell(): React.JSX.Element {
  const open = useUiStore((s) => s.sidebarOpen);
  const close = useUiStore((s) => s.closeSidebar);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, close]);

  return (
    <div className={styles['shell']}>
      <Sidebar />
      {open && <button type="button" className={styles['backdrop']} aria-label="Close navigation" onClick={close} />}
      <div className={styles['main']}>
        <Header />
        <main className={styles['content']}>
          <Outlet />
        </main>
      </div>
      <ToastHost />
    </div>
  );
}
