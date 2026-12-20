import { Button } from './Button';
import styles from './ErrorMessage.module.scss';

interface Props {
  message: string;
  onRetry?: () => void;
}

export function ErrorMessage({ message, onRetry }: Props): React.JSX.Element {
  return (
    <div role="alert" className={styles.error}>
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
