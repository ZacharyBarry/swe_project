import type { PunchItem, WorkflowUser } from '../punch-list/punchItems';
import type { DemoUser } from './demoAuth';

export type DemoAction = 'view-project' | 'manage-project' | 'upload-drawing' | 'write-stamp' |
  'create-item' | 'edit-item' | 'assign-item' | 'document-item' | 'approve-item' | 'export-report';
export type DemoAccess = { user: DemoUser; projectId: string; hosted?: boolean };

// All predefined accounts share this tab's demo projects. This is a local policy
// simulation, not authenticated project membership or a backend security check.
export function canDemoAction(user: DemoUser | null, action: DemoAction, projectId?: string, item?: PunchItem): boolean {
  if (!user || (projectId !== undefined && !projectId.startsWith('local-demo-'))) return false;
  const manager = user.role === 'owner' || user.role === 'architect';
  switch (action) {
    case 'view-project': return true;
    case 'manage-project': case 'upload-drawing': return user.role === 'owner';
    case 'write-stamp': case 'create-item': case 'edit-item': case 'assign-item': case 'export-report': return manager;
    case 'document-item': return manager || Boolean(item && projectId && user.contractorKey &&
      item.assignee?.id === `${projectId}:${user.contractorKey}` && item.status !== 'Completed');
    case 'approve-item': return user.role === 'owner' && item?.status === 'Ready for Review';
  }
}

export function requireDemoPermission(user: DemoUser | null, action: DemoAction, projectId?: string, item?: PunchItem): void {
  if (!canDemoAction(user, action, projectId, item)) throw new Error(`Demo permission denied: ${action}.`);
}

// Undefined access means the pre-existing API UI, whose behavior stays unchanged.
export function allowControl(access: DemoAccess | undefined, action: DemoAction, item?: PunchItem): boolean {
  if (access?.hosted) {
    const {user}=access;
    if (action==='view-project') return true;
    if (action==='upload-drawing' || action==='manage-project') return user.role==='owner';
    if (action==='approve-item') return user.role==='owner' && item?.status==='Ready for Review';
    if (action==='document-item') return user.role!=='contractor' || (item?.assignee?.id===user.id && item.status!=='Completed');
    return user.role!=='contractor';
  }
  return !access || canDemoAction(access.user, action, access.projectId, item);
}

export function demoActor(user: DemoUser, projectId: string): WorkflowUser {
  return { id: `${projectId}:${user.contractorKey ?? user.role}`, name: user.name };
}
