import { describe, expect, it } from 'vitest';
import { HealthService } from './health.service.js';
import { createHost, makeManifest } from './testing/fakes.js';

describe('HealthService', () => {
  it('reports ok when all plugins are fine', async () => {
    const host = createHost();
    await host.registry.register(makeManifest());
    expect(new HealthService(host.registry).report().status).toBe('ok');
  });

  it('reports degraded with a reason for an incompatible plugin and exposes no error text', async () => {
    const host = createHost();
    await host.registry.register(makeManifest({ apiVersion: '4.x' }));
    const report = new HealthService(host.registry).report();
    expect(report.status).toBe('degraded');
    expect(report.plugins[0]?.reason).toContain('4.x');
    expect(JSON.stringify(report)).not.toContain('lastError"');
  });
});
