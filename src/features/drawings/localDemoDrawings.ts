import { COORDINATE_SPACE, RequestError, type Stamp, type StampClient } from './stampApi';
import type { ProjectItemScope } from './stampItemLinks';

type DemoSheet = { id: string; filename: string; created_at: string };
type Drawing = { sheet: DemoSheet; projectId: string; file: File; pageCount: number; stamps: Map<string, Stamp>; links: Map<string, string> };
const ISSUE = { id: 'local-demo-issue', name: 'Issue', icon: 'issue' };
const conflict = () => new RequestError('The temporary stamp was changed or removed. Reload stamps before editing it.', 409);

export function createLocalDrawingStore() {
  const drawings = new Map<string, Drawing>();
  return {
    forProject(projectId: string) {
      if (!projectId.startsWith('local-demo-')) throw new Error('Temporary drawings require a local demo project.');
      function drawing(id: string) {
        const entry = drawings.get(id);
        if (!entry || entry.projectId !== projectId) throw new RequestError('Temporary drawing not found in this project.', 404);
        return entry;
      }
      function page(entry: Drawing, number: number) {
        if (!Number.isSafeInteger(number) || number < 1 || number > entry.pageCount) {
          throw new RequestError('The PDF does not contain that page.', 400);
        }
      }
      function coordinate(value: number) {
        if (!Number.isFinite(value) || value < 0 || value > 1) throw new RequestError('Stamp coordinates must be numbers between 0 and 1.', 400);
        return Math.round(value * 1e8) / 1e8;
      }
      const stamps: StampClient = {
        async loadTypes(signal) {
          signal.throwIfAborted();
          return [{ ...ISSUE }];
        },
        async loadStamps(sheetId, number, signal) {
          signal.throwIfAborted();
          const entry = drawing(sheetId);
          page(entry, number);
          return [...entry.stamps.values()].filter(stamp => stamp.page_number === number)
            .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
            .map(stamp => ({ ...stamp }));
        },
        async saveStamp(sheetId, number, draft) {
          const entry = drawing(sheetId);
          page(entry, number);
          if (draft.stamp_type_id !== ISSUE.id) throw new RequestError('Stamp type not found.', 400);
          const position = { x_coordinate: coordinate(draft.x_coordinate), y_coordinate: coordinate(draft.y_coordinate) };
          const existing = entry.stamps.get(draft.id);
          if (draft.original) {
            if (!existing || existing.version !== draft.original.version || existing.page_number !== number) throw conflict();
            const updated = { ...existing, ...position, stamp_type_id: draft.stamp_type_id, version: existing.version + 1, updated_at: new Date().toISOString() };
            entry.stamps.set(draft.id, updated);
            return { ...updated };
          }
          if (existing) {
            if (existing.version === 1 && existing.page_number === number && existing.stamp_type_id === draft.stamp_type_id &&
                existing.x_coordinate === position.x_coordinate && existing.y_coordinate === position.y_coordinate) return { ...existing };
            throw conflict();
          }
          const timestamp = new Date().toISOString();
          const stamp: Stamp = { id: draft.id, sheet_id: sheetId, stamp_type_id: draft.stamp_type_id, page_number: number,
            ...position, coordinate_space: COORDINATE_SPACE, version: 1, created_at: timestamp, updated_at: timestamp };
          entry.stamps.set(stamp.id, stamp);
          return { ...stamp };
        },
        async removeStamp(sheetId, stamp) {
          const entry = drawing(sheetId);
          if (entry.stamps.get(stamp.id)?.version !== stamp.version) throw conflict();
          entry.stamps.delete(stamp.id);
          entry.links.delete(stamp.id);
        },
      };
      return {
        stamps,
        linkedItem(sheetId: string, stampId: string): string | null {
          const entry = drawing(sheetId);
          return entry.stamps.has(stampId) ? entry.links.get(stampId) ?? null : null;
        },
        linkItem(sheetId: string, stampId: string, itemId: string | null, scope: ProjectItemScope) {
          const entry = drawing(sheetId);
          if (!entry.stamps.has(stampId)) throw new RequestError('Temporary stamp no longer exists.', 404);
          if (scope.projectId !== projectId || (itemId !== null && !scope.items.some(item => item.id === itemId))) {
            throw new RequestError('Choose an existing punch-list item from this project.', 400);
          }
          if (itemId === null) entry.links.delete(stampId);
          else entry.links.set(stampId, itemId);
        },
        async list(): Promise<DemoSheet[]> {
          return [...drawings.values()].filter(entry => entry.projectId === projectId)
            .map(entry => ({ ...entry.sheet })).reverse();
        },
        async save(file: File, beforeCommit: () => void = () => {}): Promise<DemoSheet> {
          beforeCommit();
          if (!file.name.toLowerCase().endsWith('.pdf')) throw new Error('Choose a PDF file.');
          if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Choose a nonempty PDF of 10 MB or smaller.');
          let pageCount: number;
          try {
            // Validation only; PDF.js and StampPage remain the rendering path.
            const { PDFDocument } = await import('pdf-lib');
            pageCount = (await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })).getPageCount();
            if (!pageCount) throw new Error('No pages');
          } catch { throw new Error('Choose a readable, unlocked PDF with at least one page.'); }
          const sheet = { id: `local-demo-sheet-${crypto.randomUUID()}`, filename: file.name, created_at: new Date().toISOString() };
          beforeCommit();
          drawings.set(sheet.id, { sheet, projectId, file, pageCount, stamps: new Map(), links: new Map() });
          return { ...sheet };
        },
        async open(sheetId: string): Promise<File> { return drawing(sheetId).file; },
      };
    },
  };
}

// Only selected by DrawingsPage in the existing opt-in local development mode.
// Keeps File objects and normalized stamps through navigation, never refreshes.
export const localDrawingStore = createLocalDrawingStore();
