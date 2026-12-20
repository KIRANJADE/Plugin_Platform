import { describe, expect, it } from 'vitest';
import { pluginView } from '../../test/fixtures';
import { healthLabel, summarize } from './summarize';

describe('summarize', () => {
  it('counts plugins by state', () => {
    const result = summarize([
      pluginView(),
      pluginView({ id: 'b', state: 'disabled' }),
      pluginView({ id: 'c', state: 'failed' }),
      pluginView({ id: 'd', state: 'incompatible' }),
    ]);
    expect(result).toEqual({ installed: 4, active: 1, disabled: 1, needsAttention: 2 });
  });

  it('handles an empty list', () => {
    expect(summarize([])).toEqual({ installed: 0, active: 0, disabled: 0, needsAttention: 0 });
  });
});

describe('healthLabel', () => {
  it('maps the health report', () => {
    expect(healthLabel(undefined, false)).toBe('…');
    expect(healthLabel(undefined, true)).toBe('Offline');
    expect(healthLabel({ status: 'ok', plugins: [] }, false)).toBe('OK');
    expect(healthLabel({ status: 'degraded', plugins: [] }, false)).toBe('Issues');
  });
});
