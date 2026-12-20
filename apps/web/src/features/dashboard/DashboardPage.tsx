import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { messageOf } from '../../shared/messages';
import { ErrorMessage } from '../../shared/ui/ErrorMessage';
import { Icon } from '../../shared/ui/Icon';
import { Spinner } from '../../shared/ui/Spinner';
import { useHealth, usePlugins } from '../plugin-admin/hooks';
import { PluginWidget } from '../../plugins/PluginWidget';
import type { ModuleLoader } from '../../plugins/loader';
import { HealthPanel } from './HealthPanel';
import { StatCard } from './StatCard';
import { healthLabel, summarize } from './summarize';
import styles from './DashboardPage.module.scss';

export function DashboardPage({ load }: { load?: ModuleLoader }): React.JSX.Element {
  const plugins = usePlugins();
  const health = useHealth();

  return (
    <section>
      <h1>Dashboard</h1>
      <p className={styles['subtitle']}>See which plugins are running and how the platform is doing.</p>
      {plugins.isPending && <Spinner label="Loading plugins" />}
      {plugins.isError && <ErrorMessage message={messageOf(plugins.error)} onRetry={() => void plugins.refetch()} />}
      {plugins.isSuccess && (
        <Content
          plugins={plugins.data}
          healthText={healthLabel(health.data, health.isError)}
          {...(load ? { load } : {})}
        />
      )}
    </section>
  );
}

function Content({
  plugins,
  healthText,
  load,
}: {
  plugins: Parameters<typeof summarize>[0];
  healthText: string;
  load?: ModuleLoader;
}): React.JSX.Element {
  const s = summarize(plugins);
  const [visible, setVisible] = useState<ReadonlySet<string>>(new Set());
  const onVisible = useCallback((id: string, show: boolean): void => {
    setVisible((current) => {
      if (current.has(id) === show) return current;
      const next = new Set(current);
      if (show) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const hasWidgets = visible.size > 0;
  return (
    <>
      <div className={styles['stats']}>
        <StatCard
          label="Plugins installed"
          value={s.installed}
          icon="box"
          tone="blue"
          footer={
            <>
              <strong className={styles['good']}>{s.active}</strong> active right now
            </>
          }
        />
        <StatCard
          label="Active"
          value={s.active}
          icon="check"
          tone="green"
          footer={
            <>
              <strong>{s.disabled}</strong> disabled
            </>
          }
        />
        <StatCard
          label="Needs attention"
          value={s.needsAttention}
          icon="alert"
          tone="orange"
          footer={
            s.needsAttention > 0 ? (
              <strong className={styles['bad']}>Check plugin health</strong>
            ) : (
              <strong className={styles['good']}>Nothing to fix</strong>
            )
          }
        />
        <StatCard
          label="Platform health"
          value={healthText}
          icon="activity"
          tone="red"
          footer={
            <Link to="/plugins" className={styles['manage']}>
              Manage plugins
              <Icon name="chevron" size={16} />
            </Link>
          }
        />
      </div>
      <div className={`${styles['grid']} ${hasWidgets ? '' : styles['single']}`}>
        <div className={styles['widgets']}>
          {plugins
            .filter((p) => p.state === 'active')
            .map((plugin) => (
              <PluginWidget key={plugin.id} plugin={plugin} onVisible={onVisible} {...(load ? { load } : {})} />
            ))}
        </div>
        <HealthPanel plugins={plugins} />
      </div>
    </>
  );
}
