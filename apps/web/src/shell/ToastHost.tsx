import { useEffect } from 'react';
import { useUiStore } from '../shared/state/uiStore';
import type { Toast } from '../shared/state/uiStore';
import styles from './ToastHost.module.scss';

const DISMISS_MS = 4000;

function ToastItem({ toast }: { toast: Toast }): React.JSX.Element {
  const dismiss = useUiStore((s) => s.dismissToast);
  useEffect(() => {
    const timer = setTimeout(() => dismiss(toast.id), DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast.id, dismiss]);
  return (
    <li className={`${styles.toast} ${styles[toast.level]}`} role={toast.level === 'error' ? 'alert' : 'status'}>
      {toast.message}
    </li>
  );
}

export function ToastHost(): React.JSX.Element {
  const toasts = useUiStore((s) => s.toasts);
  return (
    <ul className={styles.host} aria-label="Notifications">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </ul>
  );
}
