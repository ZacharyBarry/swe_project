import type { PunchItem, PunchItemStatus } from './punchItems';

export type PunchItemStatusFilter = 'All' | 'Active' | PunchItemStatus;
export type ItemFilters = { status: PunchItemStatusFilter; search: string; category: string; roomLocation: string; assignee: string };
export const emptyFilters: ItemFilters = {status: 'All', search: '', category: '', roomLocation: '', assignee: ''};
export const unassignedFilter = 'unassigned';

export function filterPunchItems(
  items: PunchItem[],
  status: PunchItemStatusFilter,
  search: string,
  category = '',
  roomLocation = '',
  assignee = '',
): PunchItem[] {
  const query = search.trim().toLocaleLowerCase();
  return items.filter(item =>
    (status === 'All' || (status === 'Active' ? item.status !== 'Completed' : item.status === status)) &&
    (!category || item.category === category) &&
    (!roomLocation || item.roomLocation === roomLocation) &&
    (!assignee || (item.assignee?.id ?? unassignedFilter) === assignee) &&
    (item.title.toLocaleLowerCase().includes(query) || item.description.toLocaleLowerCase().includes(query)),
  );
}

export function filterValues(items: PunchItem[], field: 'category' | 'roomLocation'): string[] {
  return [...new Set(items.map(item => item[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
