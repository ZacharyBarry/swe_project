import { punchItemStatuses, type Contractor, type PunchItem, type PunchItemStatus, type WorkflowUser } from './punchItems';

export const MAX_COMMENT_LENGTH = 5000;

// Replace this directory with a project-scoped backend result later. These IDs
// are deliberately project-specific and these names are explicitly samples.
export function demoContractors(projectId: string): readonly Contractor[] {
  if (!projectId.startsWith('local-demo-')) return [];
  return [
    { id: `${projectId}:doors`, name: 'Sample Doors Contractor (demo)' },
    { id: `${projectId}:electrical`, name: 'Sample Electrical Contractor (demo)' },
    { id: `${projectId}:finishes`, name: 'Sample Finishes Contractor (demo)' },
  ];
}

export function assignPunchItem(items: PunchItem[], itemId: string, contractorId: string | null, directory: readonly Contractor[]): PunchItem[] {
  if (!items.some(item => item.id === itemId)) throw new Error('Punch-list item no longer exists in this project.');
  const contractor = directory.find(entry => entry.id === contractorId);
  if (contractorId !== null && !contractor) throw new Error('Choose a contractor from this project.');
  return items.map(item => item.id === itemId ? { ...item, assignee: contractor ? { ...contractor } : null } : item);
}

export function demoCommentAuthors(projectId: string): readonly WorkflowUser[] {
  if (!projectId.startsWith('local-demo-')) return [];
  return [...demoContractors(projectId), { id: `${projectId}:reviewer`, name: 'Sample Project Reviewer (demo)' }];
}

export function addPunchComment(items: PunchItem[], itemId: string, text: string, authorId: string, authors: readonly WorkflowUser[], when = new Date(), commentId: string = crypto.randomUUID()): PunchItem[] {
  if (!items.some(item => item.id === itemId)) throw new Error('Punch-list item no longer exists in this project.');
  const normalized = text.trim();
  if (!normalized || normalized.length > MAX_COMMENT_LENGTH) throw new Error(`Enter a comment of 1 to ${MAX_COMMENT_LENGTH} characters.`);
  const author = authors.find(entry => entry.id === authorId);
  if (!author) throw new Error('Choose a demo author from this project.');
  if (!Number.isFinite(when.getTime())) throw new Error('Invalid comment timestamp.');
  const comment = { id: commentId, text: normalized, author: { ...author }, createdAt: when.toISOString(), simulated: true };
  return items.map(item => item.id === itemId ? { ...item, comments: [...(item.comments ?? []), comment] } : item);
}

export function demoApprover(projectId: string): WorkflowUser | null {
  return projectId.startsWith('local-demo-') ? { id: `${projectId}:owner`, name: 'Sample Admin/Owner (demo)' } : null;
}

export function changePunchItemStatus(items: PunchItem[], itemId: string, status: PunchItemStatus): PunchItem[] {
  if (!(punchItemStatuses as readonly string[]).includes(status)) throw new Error('Use final approval to mark an item Completed.');
  return items.map(item => item.id === itemId ? { ...item, status, ...(item.approval ? { approval: null } : {}) } : item);
}

// Demonstration only. A future backend must authenticate/authorize the approver.
export function simulateCompletionApproval(items: PunchItem[], itemId: string, approver: WorkflowUser, when = new Date()): PunchItem[] {
  const item = items.find(entry => entry.id === itemId);
  if (!item) throw new Error('Punch-list item no longer exists in this project.');
  if (item.status !== 'Ready for Review') throw new Error('Only items that are Ready for Review can be approved.');
  if (!Number.isFinite(when.getTime())) throw new Error('Invalid approval timestamp.');
  return items.map(entry => entry.id === itemId ? {
    ...entry, status: 'Completed', approval: { approvedBy: { ...approver }, approvedAt: when.toISOString(), simulated: true },
  } : entry);
}
