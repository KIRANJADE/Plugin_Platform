import type { Page } from '@platform/plugin-sdk';

const SIZES = [10, 20, 50] as const;

interface Props {
  page: Pick<Page<unknown>, 'page' | 'pageSize' | 'total' | 'totalPages'>;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}

export function Pager({ page, onPage, onPageSize }: Props): React.JSX.Element {
  const from = page.total === 0 ? 0 : (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);
  return (
    <nav className="pager" aria-label="Pagination">
      <span className="pager-info">
        {from}–{to} of {page.total}
      </span>
      <label className="pager-size">
        Rows
        <select value={page.pageSize} onChange={(event) => onPageSize(Number(event.target.value))}>
          {SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="secondary" disabled={page.page <= 1} onClick={() => onPage(page.page - 1)}>
        Previous
      </button>
      <span aria-current="page">
        Page {page.page} of {page.totalPages}
      </span>
      <button
        type="button"
        className="secondary"
        disabled={page.page >= page.totalPages}
        onClick={() => onPage(page.page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
