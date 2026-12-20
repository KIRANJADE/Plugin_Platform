import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PluginState } from '@platform/plugin-sdk';
import type { PluginRequest } from '@platform/plugin-sdk';
import { createAuditPlugin } from '../../plugins/audit/api/src/index.js';
import { createNotesPlugin } from '../../plugins/notes/api/src/index.js';
import { codeOf, createHost } from '../../apps/api/src/core/testing/fakes.js';
import type { Host } from '../../apps/api/src/core/testing/fakes.js';

const manifest = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../plugins/${name}/manifest.json`, import.meta.url), 'utf8'));

const req = (over: Partial<PluginRequest> = {}): PluginRequest => ({
  params: {},
  query: {},
  body: null,
  requestId: 'r',
  ...over,
});

async function setup(): Promise<Host> {
  const host = createHost();
  host.loader.plugins.set('plugins/notes/api', createNotesPlugin());
  host.loader.plugins.set('plugins/audit/api', createAuditPlugin());
  await host.registry.register(manifest('notes'));
  await host.registry.register(manifest('audit'));
  await host.lifecycle.enable('notes');
  await host.lifecycle.enable('audit');
  return host;
}

const createNote = (host: Host, body: unknown): ReturnType<Host['dispatcher']['dispatch']> =>
  host.dispatcher.dispatch('notes', 'POST', '/notes', req({ body }));
interface PageBody {
  items: { title: string; body: string; type?: string }[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}
const list = async (host: Host, plugin: 'notes' | 'audit', query: Record<string, string> = {}): Promise<PageBody> =>
  (await host.dispatcher.dispatch(plugin, 'GET', plugin === 'notes' ? '/notes' : '/events', req({ query })))
    .body as PageBody;
const events = (host: Host, query: Record<string, string> = {}): Promise<PageBody> => list(host, 'audit', query);

describe('real manifests', () => {
  it('both manifests are valid and compatible', async () => {
    const host = await setup();
    expect(host.registry.require('notes').state).toBe(PluginState.Active);
    expect(host.registry.require('audit').state).toBe(PluginState.Active);
  });
});

describe('Notes -> Audit event flow', () => {
  it('creating a note stores it, publishes note.created and Audit lists it', async () => {
    const host = await setup();
    const res = await createNote(host, { title: ' First ', body: 'hello' });
    expect(res.status).toBe(201);
    expect((await list(host, 'notes')).items.map((n) => n.title)).toEqual(['First']);
    expect((await events(host)).items).toMatchObject([{ type: 'note.created', title: 'First', body: 'hello' }]);
  });

  it('pages events newest first and reports totals', async () => {
    const host = await setup();
    for (let i = 0; i < 25; i += 1) await createNote(host, { title: `n${i}`, body: 'b' });
    const first = await events(host);
    expect(first).toMatchObject({ total: 25, page: 1, pageSize: 10, totalPages: 3 });
    expect(first.items).toHaveLength(10);
    const last = await events(host, { page: '3' });
    expect(last.items).toHaveLength(5);
    const beyond = await events(host, { page: '9' });
    expect(beyond.items).toHaveLength(0);
    expect(beyond.total).toBe(25);
  });

  it('clamps abusive paging values and falls back on bad ones', async () => {
    const host = await setup();
    for (let i = 0; i < 60; i += 1) await createNote(host, { title: `n${i}`, body: 'b' });
    expect((await events(host, { pageSize: '500' })).items).toHaveLength(50);
    expect((await events(host, { pageSize: 'abc', page: '-4' })).items).toHaveLength(10);
    expect((await events(host, { pageSize: '3' })).items).toHaveLength(3);
  });

  it('searches notes and events by title and body, case-insensitively', async () => {
    const host = await setup();
    await createNote(host, { title: 'Groceries', body: 'milk and eggs' });
    await createNote(host, { title: 'Work', body: 'Plan the GROCERY run' });
    await createNote(host, { title: 'Ideas', body: 'something else' });
    expect((await list(host, 'notes', { search: 'grocer' })).items.map((n) => n.title).sort()).toEqual([
      'Groceries',
      'Work',
    ]);
    const found = await events(host, { search: 'EGGS' });
    expect(found.total).toBe(1);
    expect(found.items[0]?.title).toBe('Groceries');
    expect((await list(host, 'notes', { search: 'nothing matches' })).items).toEqual([]);
  });

  it('treats search text as plain text, not as a regex', async () => {
    const host = await setup();
    await createNote(host, { title: 'a.c', body: 'b' });
    await createNote(host, { title: 'abc', body: 'b' });
    expect((await list(host, 'notes', { search: 'a.c' })).total).toBe(1);
    expect((await list(host, 'notes', { search: '.*' })).total).toBe(0);
  });

  it('Audit disabled: the note is still saved, no audit write, no error', async () => {
    const host = await setup();
    await host.lifecycle.disable('audit');
    const res = await createNote(host, { title: 'x', body: 'y' });
    expect(res.status).toBe(201);
    expect(host.storage.collections.get('notes_items')).toHaveLength(1);
    expect(host.storage.collections.get('audit_events')).toBeUndefined();
    expect(await codeOf(host.dispatcher.dispatch('audit', 'GET', '/events', req()))).toBe('PLUGIN_DISABLED');
  });

  it('Audit throws: the note is saved, the error is logged and the failure counted', async () => {
    const host = await setup();
    const original = host.storage.insertOne.bind(host.storage);
    host.storage.insertOne = async (ns, col, doc): Promise<void> => {
      if (ns === 'audit') throw new Error('db down');
      return original(ns, col, doc);
    };
    const res = await createNote(host, { title: 'x', body: 'y' });
    expect(res.status).toBe(201);
    expect(host.storage.collections.get('notes_items')).toHaveLength(1);
    expect(host.registry.require('audit').failureCount).toBe(1);
    expect(host.registry.require('notes').state).toBe(PluginState.Active);
    expect(host.logger.lines.some((l) => l.message === 'event delivery failed')).toBe(true);
  });

  it('keeps Notes working while Audit is failed (circuit open)', async () => {
    const host = await setup();
    host.storage.insertOne = async (ns, col, doc): Promise<void> => {
      if (ns === 'audit') throw new Error('db down');
      host.storage.collections.set(`${ns}_${col}`, [...(host.storage.collections.get(`${ns}_${col}`) ?? []), doc]);
    };
    for (let i = 0; i < 5; i += 1) expect((await createNote(host, { title: `n${i}`, body: 'b' })).status).toBe(201);
    expect(host.registry.require('audit').state).toBe(PluginState.Failed);
    expect(host.storage.collections.get('notes_items')).toHaveLength(5);
  });

  it('Notes without publish permission still saves the note and logs a warning', async () => {
    const host = await setup();
    host.registry
      .require('notes')
      .manifest.permissions.splice(
        host.registry.require('notes').manifest.permissions.indexOf('events:publish:note.created'),
        1,
      );
    const res = await createNote(host, { title: 'x', body: 'y' });
    expect(res.status).toBe(201);
    expect(host.logger.lines.some((l) => l.message === 'permission denied')).toBe(true);
    expect(host.storage.collections.get('audit_events')).toBeUndefined();
  });
});

describe('Notes edit and delete -> Audit', () => {
  const call = (
    host: Host,
    method: 'GET' | 'PUT' | 'DELETE',
    id: string,
    body: unknown = null,
  ): ReturnType<Host['dispatcher']['dispatch']> =>
    host.dispatcher.dispatch('notes', method, `/notes/${id}`, req({ body }));

  it('records an update and a delete with the note title and body', async () => {
    const host = await setup();
    const created = (await createNote(host, { title: 'First', body: 'one' })).body as { id: string };
    const updated = await call(host, 'PUT', created.id, { title: ' Second ', body: 'two' });
    expect(updated.body).toMatchObject({ id: created.id, title: 'Second', body: 'two' });
    await call(host, 'DELETE', created.id);
    const types = (await events(host)).items.map((e) => e.type);
    expect(types).toEqual(['note.deleted', 'note.updated', 'note.created']);
    const [deleted, update] = (await events(host)).items;
    expect(update).toMatchObject({ title: 'Second', body: 'two' });
    expect(deleted).toMatchObject({ title: 'Second', body: 'two' });
    expect((await list(host, 'notes')).total).toBe(0);
  });

  it('keeps createdAt when editing', async () => {
    const host = await setup();
    const created = (await createNote(host, { title: 'a', body: 'b' })).body as { id: string; createdAt: string };
    const updated = (await call(host, 'PUT', created.id, { title: 'c', body: 'd' })).body as { createdAt: string };
    expect(updated.createdAt).toBe(created.createdAt);
  });

  it('returns NOT_FOUND for a missing note and VALIDATION_ERROR for a bad edit, changing nothing', async () => {
    const host = await setup();
    expect(await codeOf(call(host, 'PUT', 'missing', { title: 'a', body: 'b' }))).toBe('NOT_FOUND');
    expect(await codeOf(call(host, 'DELETE', 'missing'))).toBe('NOT_FOUND');
    expect(await codeOf(call(host, 'GET', 'missing'))).toBe('NOT_FOUND');
    const created = (await createNote(host, { title: 'a', body: 'b' })).body as { id: string };
    expect(await codeOf(call(host, 'PUT', created.id, { title: '', body: 'b' }))).toBe('VALIDATION_ERROR');
    expect((await list(host, 'notes')).items[0]?.title).toBe('a');
    expect(host.registry.require('notes').failureCount).toBe(0);
  });

  it('still saves an edit when Audit is disabled', async () => {
    const host = await setup();
    const created = (await createNote(host, { title: 'a', body: 'b' })).body as { id: string };
    await host.lifecycle.disable('audit');
    const res = await call(host, 'PUT', created.id, { title: 'z', body: 'y' });
    expect(res.status ?? 200).toBe(200);
    expect((await list(host, 'notes')).items[0]?.title).toBe('z');
  });
});

describe('Notes API validation', () => {
  it.each([
    ['empty body', {}],
    ['null body', null],
    ['empty title', { title: '   ', body: 'b' }],
    ['missing body', { title: 't' }],
    ['oversized title', { title: 't'.repeat(101), body: 'b' }],
    ['oversized body', { title: 't', body: 'b'.repeat(2001) }],
    ['wrong types', { title: 5, body: [] }],
  ])('rejects %s with VALIDATION_ERROR and saves nothing', async (_name, body) => {
    const host = await setup();
    expect(await codeOf(createNote(host, body))).toBe('VALIDATION_ERROR');
    expect(host.storage.collections.get('notes_items')).toBeUndefined();
    expect(host.registry.require('notes').failureCount).toBe(0);
  });

  it('strips unknown fields', async () => {
    const host = await setup();
    await createNote(host, { title: 't', body: 'b', admin: true });
    expect(host.storage.collections.get('notes_items')?.[0]).not.toHaveProperty('admin');
  });

  it('returns PLUGIN_DISABLED when Notes is disabled and PLUGIN_NOT_FOUND for an unknown plugin', async () => {
    const host = await setup();
    await host.lifecycle.disable('notes');
    expect(await codeOf(createNote(host, { title: 't', body: 'b' }))).toBe('PLUGIN_DISABLED');
    expect(await codeOf(host.dispatcher.dispatch('ghost', 'GET', '/x', req()))).toBe('PLUGIN_NOT_FOUND');
  });
});
