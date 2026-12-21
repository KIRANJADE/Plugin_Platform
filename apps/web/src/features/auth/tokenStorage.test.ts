import { beforeEach, describe, expect, it } from 'vitest';
import { clearStoredSession, readStoredSession, STORAGE_KEY, writeStoredSession } from './tokenStorage';
import type { StoredSession } from './tokenStorage';

const saved = (remember: boolean): StoredSession => ({
  accessToken: 'a',
  refreshToken: 'r',
  user: { id: 'u', username: 'Admin', role: 'admin' },
  remember,
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('tokenStorage', () => {
  it('remember me keeps the login in localStorage only', () => {
    writeStoredSession(saved(true));
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(readStoredSession()).toEqual(saved(true));
  });

  it('without remember me the login lives in sessionStorage only', () => {
    writeStoredSession(saved(false));
    expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(readStoredSession()).toEqual(saved(false));
  });

  it('moves the login when the choice changes, never leaving two copies', () => {
    writeStoredSession(saved(true));
    writeStoredSession(saved(false));
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('returns null when nothing is saved', () => {
    expect(readStoredSession()).toBeNull();
  });

  it.each([
    ['not json', '{oops'],
    ['wrong shape', JSON.stringify({ accessToken: 'a' })],
    ['empty token', JSON.stringify({ ...saved(true), accessToken: '' })],
    ['unknown role', JSON.stringify({ ...saved(true), user: { id: 'u', username: 'x', role: 'root' } })],
  ])('treats %s as signed out and deletes it', (_name, raw) => {
    localStorage.setItem(STORAGE_KEY, raw);
    expect(readStoredSession()).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('clear removes both copies', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved(true)));
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved(false)));
    clearStoredSession();
    expect(readStoredSession()).toBeNull();
  });
});
