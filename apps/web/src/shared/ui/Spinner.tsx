import styles from './Spinner.module.scss';

export function Spinner({ label = 'Loading' }: { label?: string }): React.JSX.Element {
  return (
    <p role="status" className={styles.spinner}>
      <span className={styles.dot} aria-hidden="true" />
      {label}…
    </p>
  );
}
