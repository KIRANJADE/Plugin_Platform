import { Component } from 'react';
import type { ReactNode } from 'react';
import { PluginFailureCard } from './PluginFailureCard';

interface Props {
  pluginName: string;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/** Contains render errors in the host wrapper around one plugin so the shell and other plugins keep working. */
export class PluginErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  private retry = (): void => this.setState({ failed: false });

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <PluginFailureCard pluginName={this.props.pluginName} message="Something went wrong." onRetry={this.retry} />
      );
    }
    return this.props.children;
  }
}
