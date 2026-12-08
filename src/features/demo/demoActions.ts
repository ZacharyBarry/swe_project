import type { DemoSession } from './demoAuth';
import { demoActor, requireDemoPermission, type DemoAction } from './demoPermissions';
import type { createLocalProjectStore } from '../projects/localDemoProjects';
import type { createLocalDrawingStore } from '../drawings/localDemoDrawings';
import type { Contractor, PunchItem, PunchItemFields, PunchItemStatus } from '../punch-list/punchItems';
import { addPunchItemAttachment, createPunchItem, isSupportedImage, removePunchItemAttachment, updatePunchItemFields } from '../punch-list/punchItems';
import { addPunchComment, assignPunchItem, changePunchItemStatus, demoContractors, simulateCompletionApproval } from '../punch-list/punchWorkflow';

export function createDemoProjectRequest(store: ReturnType<typeof createLocalProjectStore>, session: DemoSession) {
  return async (path = '', method = 'GET', name?: string) => {
    requireDemoPermission(session.requireUser(), method === 'GET' ? 'view-project' : 'manage-project');
    return store.request(path, method, name);
  };
}

export function createDemoItemActions(session: DemoSession, projectId: string, getItems: () => PunchItem[], setItems: (items: PunchItem[]) => void,
  directory: () => readonly Contractor[] = () => demoContractors(projectId)) {
  function authorize(action: DemoAction, itemId?: string) {
    const user = session.requireUser();
    const item = itemId === undefined ? undefined : getItems().find(entry => entry.id === itemId);
    if (itemId !== undefined && !item) throw new Error('Punch-list item no longer exists in this project.');
    requireDemoPermission(user, action, projectId, item);
    return demoActor(user, projectId);
  }
  return {
    add(fields: PunchItemFields) { authorize('create-item'); setItems([...getItems(), createPunchItem(crypto.randomUUID(), fields)]); },
    edit(id: string, fields: PunchItemFields) { authorize('edit-item', id); setItems(updatePunchItemFields(getItems(), id, fields)); },
    attach(id: string, file: File) {
      authorize('document-item', id);
      if (!isSupportedImage(file)) throw new Error('Choose a nonempty JPEG or PNG image.');
      setItems(addPunchItemAttachment(getItems(), id, { id: crypto.randomUUID(), file }));
    },
    removePhoto(id: string, attachmentId: string) { authorize('document-item', id); setItems(removePunchItemAttachment(getItems(), id, attachmentId)); },
    status(id: string, status: PunchItemStatus) { authorize('document-item', id); setItems(changePunchItemStatus(getItems(), id, status)); },
    assign(id: string, contractorId: string | null) { authorize('assign-item', id); setItems(assignPunchItem(getItems(), id, contractorId, directory())); },
    comment(id: string, text: string) {
      const author = authorize('document-item', id);
      setItems(addPunchComment(getItems(), id, text, author.id, [author]));
    },
    approve(id: string) { const actor = authorize('approve-item', id); setItems(simulateCompletionApproval(getItems(), id, actor)); },
  };
}

type DrawingStore = ReturnType<ReturnType<typeof createLocalDrawingStore>['forProject']>;
export function guardDemoDrawings(store: DrawingStore, session: DemoSession, projectId: string): DrawingStore {
  const check = (action: DemoAction) => requireDemoPermission(session.requireUser(), action, projectId);
  return {
    async list() { check('view-project'); return store.list(); },
    async open(id) { check('view-project'); return store.open(id); },
    async save(file) {
      check('upload-drawing');
      const revision = session.getRevision();
      return store.save(file, () => {
        if (session.getRevision() !== revision) throw new Error('Demo account changed. Select the drawing again.');
        check('upload-drawing');
      });
    },
    linkedItem(sheetId, stampId) { check('view-project'); return store.linkedItem(sheetId, stampId); },
    linkItem(sheetId, stampId, itemId, scope) { check('write-stamp'); store.linkItem(sheetId, stampId, itemId, scope); },
    stamps: {
      async loadTypes(signal) { check('view-project'); return store.stamps.loadTypes(signal); },
      async loadStamps(id, page, signal) { check('view-project'); return store.stamps.loadStamps(id, page, signal); },
      async saveStamp(id, page, draft) { check('write-stamp'); return store.stamps.saveStamp(id, page, draft); },
      async removeStamp(id, stamp) { check('write-stamp'); return store.stamps.removeStamp(id, stamp); },
    },
  };
}
