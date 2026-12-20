const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const two = (n: number): string => String(n).padStart(2, '0');

/** Formats an ISO date in the viewer's time zone as "DD, MMM YYYY , hh:mm A", for example "19, Dec 2026 , 07:20 PM". */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hours = d.getHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${two(d.getDate())}, ${MONTHS[d.getMonth()]} ${d.getFullYear()} , ${two(hour12)}:${two(d.getMinutes())} ${hours < 12 ? 'AM' : 'PM'}`;
}
