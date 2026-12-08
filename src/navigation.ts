export type Page = 'projects' | 'overview' | 'drawings' | 'punch-list' | 'reports' | 'users';
export const pages: { id: Page; title: string }[] = [
  { id: 'projects', title: 'Projects' },
  { id: 'overview', title: 'Dashboard' },
  { id: 'drawings', title: 'Drawings' },
  { id: 'punch-list', title: 'Punch List' },
  { id: 'reports', title: 'Reports' },
  { id: 'users', title: 'Users' },
];
export function readPage(): Page {
  const hash = window.location.hash.slice(1);
  return pages.find(page => page.id === hash)?.id ?? 'projects';
}
