import { describe, expect, it } from 'vitest';
import { formatDateTime } from './format.js';

describe('formatDateTime', () => {
  it('formats as DD, MMM YYYY , hh:mm A', () => {
    expect(formatDateTime(new Date(2026, 11, 19, 19, 20).toISOString())).toBe('19, Dec 2026 , 07:20 PM');
    expect(formatDateTime(new Date(2026, 0, 5, 0, 5).toISOString())).toBe('05, Jan 2026 , 12:05 AM');
    expect(formatDateTime(new Date(2026, 5, 1, 12, 0).toISOString())).toBe('01, Jun 2026 , 12:00 PM');
  });

  it('returns an empty string for an invalid date', () => {
    expect(formatDateTime('not a date')).toBe('');
  });
});
