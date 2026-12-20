import { describe, expect, it } from 'vitest';
import { searchFilter } from './mongo-storage.port.js';

describe('searchFilter', () => {
  it('matches nothing special when there is no search', () => {
    expect(searchFilter(undefined)).toEqual({});
    expect(searchFilter({ text: '', fields: ['a'] })).toEqual({});
  });

  it('builds a case-insensitive OR over the fields', () => {
    expect(searchFilter({ text: 'hi', fields: ['title', 'payload.body'] })).toEqual({
      $or: [{ title: { $regex: 'hi', $options: 'i' } }, { 'payload.body': { $regex: 'hi', $options: 'i' } }],
    });
  });

  it('escapes regex characters so the text cannot become a pattern', () => {
    const filter = searchFilter({ text: 'a.*(b)+[c]$', fields: ['t'] }) as { $or: { t: { $regex: string } }[] };
    const pattern = new RegExp(filter.$or[0]?.t.$regex ?? '');
    expect(pattern.test('a.*(b)+[c]$')).toBe(true);
    expect(pattern.test('aXXbbc')).toBe(false);
  });
});
