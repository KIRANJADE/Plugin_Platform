import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { HostApi } from '@platform/plugin-sdk';
import { NotesApp } from './NotesApp';
import { NotesWidget } from './NotesWidget';

const roots = new WeakMap<HTMLElement, Root>();

function render(container: HTMLElement, hostApi: HostApi, node: React.JSX.Element): void {
  const root = createRoot(container, { onUncaughtError: (error) => hostApi.reportError(error) });
  roots.set(container, root);
  root.render(node);
}

function remove(container: HTMLElement): void {
  roots.get(container)?.unmount();
  roots.delete(container);
}

export function mount(container: HTMLElement, hostApi: HostApi): void {
  render(container, hostApi, <NotesApp hostApi={hostApi} />);
}

export function unmount(container: HTMLElement): void {
  remove(container);
}

export function mountWidget(container: HTMLElement, hostApi: HostApi): void {
  render(container, hostApi, <NotesWidget hostApi={hostApi} />);
}

export function unmountWidget(container: HTMLElement): void {
  remove(container);
}
