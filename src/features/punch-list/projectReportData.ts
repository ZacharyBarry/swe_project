import type { PunchItem } from './punchItems';

export type ReportProject = { id: string; name: string };
export type ProjectReportData = {
  project: ReportProject;
  items: readonly PunchItem[];
};

// The only session-state selection boundary. Replace this with a project-scoped
// API result when persistent punch items are available; do not pass filtered rows.
export function selectProjectItems(
  projectId: string,
  itemsByProject: Readonly<Record<string, PunchItem[]>>,
): PunchItem[] {
  return Object.hasOwn(itemsByProject, projectId) ? itemsByProject[projectId] : [];
}
