import {
  ErrorCode,
  PlatformError,
  PluginState,
  SUPPORTED_API_MAJORS,
  apiMajor,
  parseManifest,
} from '@platform/plugin-sdk';
import type { PluginManifest } from '@platform/plugin-sdk';
import type { Clock, PluginStatePort } from './ports.js';

export interface PluginRecord {
  readonly manifest: PluginManifest;
  readonly state: PluginState;
  /** Admin intent: should this plugin be active after a restart. */
  readonly enabled: boolean;
  readonly failureCount: number;
  readonly lastError: string | null;
  readonly lastErrorAt: string | null;
  readonly reason: string | null;
}

export function isCompatible(apiVersion: string): boolean {
  const major = apiMajor(apiVersion);
  return major !== null && major >= SUPPORTED_API_MAJORS.min && major <= SUPPORTED_API_MAJORS.max;
}

/** The one place that knows which plugins exist and their state. */
export class PluginRegistry {
  private records = new Map<string, PluginRecord>();

  constructor(
    private readonly store: PluginStatePort,
    private readonly clock: Clock,
  ) {}

  async register(input: unknown): Promise<PluginRecord> {
    const parsed = parseManifest(input);
    if (!parsed.ok) {
      throw new PlatformError(ErrorCode.ValidationError, 'Invalid plugin manifest', { details: parsed.issues });
    }
    const { manifest } = parsed;
    if (this.records.has(manifest.id)) {
      throw new PlatformError(ErrorCode.ValidationError, 'Duplicate plugin id', { pluginId: manifest.id });
    }
    const stored = await this.store.find(manifest.id);
    const compatible = isCompatible(manifest.apiVersion);
    const record: PluginRecord = {
      manifest,
      state: compatible ? PluginState.Installed : PluginState.Incompatible,
      enabled: stored?.enabled ?? false,
      failureCount: 0,
      lastError: stored?.lastError ?? null,
      lastErrorAt: null,
      reason: compatible ? null : `apiVersion ${manifest.apiVersion} is not supported by this host`,
    };
    await this.put(record);
    return record;
  }

  get(id: string): PluginRecord | undefined {
    return this.records.get(id);
  }

  require(id: string): PluginRecord {
    const record = this.records.get(id);
    if (!record) throw new PlatformError(ErrorCode.PluginNotFound, 'Plugin not found', { pluginId: id });
    return record;
  }

  list(): PluginRecord[] {
    return [...this.records.values()];
  }

  permissionsOf(id: string): readonly string[] | null {
    return this.records.get(id)?.manifest.permissions ?? null;
  }

  isActive(id: string): boolean {
    return this.records.get(id)?.state === PluginState.Active;
  }

  async update(id: string, patch: Partial<Omit<PluginRecord, 'manifest'>>): Promise<PluginRecord> {
    const next: PluginRecord = { ...this.require(id), ...patch };
    await this.put(next);
    return next;
  }

  async remove(id: string): Promise<void> {
    this.require(id);
    this.records.delete(id);
    await this.store.remove(id);
  }

  private async put(record: PluginRecord): Promise<void> {
    this.records.set(record.manifest.id, record);
    await this.store.save({
      id: record.manifest.id,
      version: record.manifest.version,
      apiVersion: record.manifest.apiVersion,
      state: record.state,
      enabled: record.enabled,
      failureCount: record.failureCount,
      lastError: record.lastError,
      updatedAt: this.clock().toISOString(),
    });
  }
}
