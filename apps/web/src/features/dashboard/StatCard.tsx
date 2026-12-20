import type { ReactNode } from 'react';
import { Icon } from '../../shared/ui/Icon';
import type { IconName } from '../../shared/ui/Icon';
import styles from './StatCard.module.scss';

interface Props {
  label: string;
  value: string | number;
  icon: IconName;
  footer: ReactNode;
  /** Colour of the icon tile while the card is hovered. */
  tone: 'blue' | 'green' | 'orange' | 'red';
}

export function StatCard({ label, value, icon, footer, tone }: Props): React.JSX.Element {
  return (
    <article className={`${styles['card']} ${styles[tone]}`}>
      <div className={styles['top']}>
        <div>
          <p className={styles['label']}>{label}</p>
          <p className={styles['value']}>{value}</p>
        </div>
        <span className={styles['icon']}>
          <Icon name={icon} size={22} />
        </span>
      </div>
      <p className={styles['footer']}>{footer}</p>
    </article>
  );
}
