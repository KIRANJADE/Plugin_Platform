import { describe, expect, it } from 'vitest';
import { parsePageQuery, skipOf, toPage } from './pagination.js';

describe('parsePageQuery', () => {
  it('uses defaults when nothing is given', () => {
    expect(parsePageQuery({})).toEqual({ page: 1, pageSize: 10, search: '' });
  });

  it.each(['abc', '0', '-3', 'NaN', ''])('falls back to defaults for %j', (bad) => {
    expect(parsePageQuery({ page: bad, pageSize: bad })).toEqual({ page: 1, pageSize: 10, search: '' });
  });

  it('clamps page size, floors decimals and trims search', () => {
    expect(parsePageQuery({ page: '2.9', pageSize: '500', search: '  hello  ' })).toEqual({
      page: 2,
      pageSize: 50,
      search: 'hello',
    });
  });

  it('limits the search length', () => {
    expect(parsePageQuery({ search: 'a'.repeat(500) }).search).toHaveLength(100);
  });
});

describe('toPage and skipOf', () => {
  it('computes totals and skip', () => {
    expect(skipOf({ page: 3, pageSize: 10 })).toBe(20);
    expect(toPage([1], 25, { page: 1, pageSize: 10 })).toMatchObject({ total: 25, totalPages: 3 });
    expect(toPage([], 0, { page: 1, pageSize: 10 }).totalPages).toBe(1);
  });
});
