import { useHealth } from '../features/plugin-admin/hooks';
import styles from './HealthIndicator.module.scss';

export function HealthIndicator(): React.JSX.Element {
  const health = useHealth();
  const level = health.isError
    ? 'down'
    : health.data?.status === 'degraded'
      ? 'degraded'
      : health.data
        ? 'ok'
        : 'unknown';
  const text = {
    ok: 'All systems healthy',
    degraded: 'Degraded: a plugin has a problem',
    down: 'API unreachable',
    unknown: 'Checking health',
  }[level];
  return (
    <span className={`${styles.indicator} ${styles[level]}`} role="status" aria-live="polite">
      <span className={styles.dot} aria-hidden="true" />
      {text}
    </span>
  );
}
