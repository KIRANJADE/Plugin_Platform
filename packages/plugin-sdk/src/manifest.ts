import { z } from 'zod';
import { Permission } from './constants.js';

const ID = /^[a-z][a-z0-9-]{1,31}$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const API_VERSION = /^\d+\.x$/;
const EVENT = /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/;
const PERMISSION = /^(?:storage:own|http:routes|events:(?:publish|subscribe):[a-z][a-z0-9.]*)$/;

const eventName = z.string().regex(EVENT, 'invalid event name');

export const manifestSchema = z
  .object({
    id: z.string().regex(ID, 'invalid plugin id'),
    name: z.string().min(1).max(60),
    version: z.string().regex(SEMVER, 'version must be semver'),
    apiVersion: z.string().regex(API_VERSION, 'apiVersion must look like "1.x"'),
    description: z.string().max(200).optional(),
    ui: z.object({ entry: z.string().startsWith('/plugins/').max(200) }).strict(),
    backend: z.object({ entry: z.string().min(1).max(200) }).strict(),
    permissions: z.array(z.string().regex(PERMISSION, 'unknown permission')).max(32),
    publishedEvents: z.array(eventName).max(32),
    subscribedEvents: z.array(eventName).max(32),
  })
  .strict()
  .superRefine((m, ctx) => {
    for (const e of m.publishedEvents) {
      if (!m.permissions.includes(Permission.publish(e))) {
        ctx.addIssue({ code: 'custom', message: `missing permission ${Permission.publish(e)}`, path: ['permissions'] });
      }
    }
    for (const e of m.subscribedEvents) {
      if (!m.permissions.includes(Permission.subscribe(e))) {
        ctx.addIssue({
          code: 'custom',
          message: `missing permission ${Permission.subscribe(e)}`,
          path: ['permissions'],
        });
      }
    }
  });

export type PluginManifest = z.infer<typeof manifestSchema>;

export type ManifestResult = { ok: true; manifest: PluginManifest } | { ok: false; issues: string[] };

/** Validate unknown data. Never throws; returns readable issues without echoing input values. */
export function parseManifest(input: unknown): ManifestResult {
  const result = manifestSchema.safeParse(input);
  if (result.success) return { ok: true, manifest: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

/** Returns the major from "1.x", or null when it cannot be read. */
export function apiMajor(apiVersion: string): number | null {
  const m = /^(\d+)\.x$/.exec(apiVersion);
  return m?.[1] === undefined ? null : Number(m[1]);
}
