import { Button } from '../shared/ui/Button';
import styles from './PluginFailureCard.module.scss';

interface Props {
  pluginName: string;
  message: string;
  onRetry: () => void;
}

export function PluginFailureCard({ pluginName, message, onRetry }: Props): React.JSX.Element {
  return (
    <div role="alert" className={styles.card}>
      <h2>{pluginName} failed</h2>
      <p>{message}</p>
      <p className={styles.hint}>The rest of the app is still working.</p>
      <Button onClick={onRetry}>Retry</Button>
    </div>
  );
}
