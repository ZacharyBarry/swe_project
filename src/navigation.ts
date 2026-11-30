export type Page = 'projects' | 'overview' | 'drawings' | 'punch-list' | 'reports';
export const pages: { id: Page; title: string }[] = [
  { id: 'projects', title: 'Projects' },
  { id: 'overview', title: 'Overview' },
  { id: 'drawings', title: 'Drawings' },
  { id: 'punch-list', title: 'Punch List' },
  { id: 'reports', title: 'PDF Report Export' },
];
export function readPage(): Page {
  const hash = window.location.hash.slice(1);
  return pages.some((p) => p.id === hash) ? (hash as Page) : 'projects';
}
