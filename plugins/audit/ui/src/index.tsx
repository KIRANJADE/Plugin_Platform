import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { HostApi } from '@platform/plugin-sdk';
import { AuditApp } from './AuditApp';

const roots = new WeakMap<HTMLElement, Root>();

export function mount(container: HTMLElement, hostApi: HostApi): void {
  const root = createRoot(container, { onUncaughtError: (error) => hostApi.reportError(error) });
  roots.set(container, root);
  root.render(<AuditApp hostApi={hostApi} />);
}

export function unmount(container: HTMLElement): void {
  roots.get(container)?.unmount();
  roots.delete(container);
}
