import { Limits } from './constants.js';

export interface PageQuery {
  page: number;
  pageSize: number;
  search: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function positiveInt(raw: string | undefined, fallback: number, max: number): number {
  const n = Number(raw);
  if (raw === undefined || !Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), max);
}

/** Reads ?page, ?pageSize and ?search. Bad values fall back to defaults; too-large values are clamped. */
export function parsePageQuery(query: Record<string, string>): PageQuery {
  return {
    page: positiveInt(query['page'], 1, Limits.pageMax),
    pageSize: positiveInt(query['pageSize'], Limits.pageSizeDefault, Limits.pageSizeMax),
    search: (query['search'] ?? '').trim().slice(0, Limits.searchMax),
  };
}

export const skipOf = (q: Pick<PageQuery, 'page' | 'pageSize'>): number => (q.page - 1) * q.pageSize;

export function toPage<T>(items: T[], total: number, q: Pick<PageQuery, 'page' | 'pageSize'>): Page<T> {
  return {
    items,
    total,
    page: q.page,
    pageSize: q.pageSize,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
  };
}
