import { normalizePunchItemFields, validatePunchItemFields, type PunchItemFields } from '../punch-list/punchItems';
import type { Draft, Stamp, StampClient } from './stampApi';

export type DrawingLocation = { sheetId: string; page: number; stampId?: string; placeIssue?: boolean };
export type ItemLink = DrawingLocation & { itemId: string; stampId: string };

export type PendingIssue = {
  draft: Draft;
  itemId: string;
  fields: PunchItemFields;
  saved?: Stamp;
  request?: Promise<Stamp>;
};

export async function savePlacedIssue(
  pending: PendingIssue,
  sheetId: string,
  page: number,
  saveStamp: StampClient['saveStamp'],
  commit: (stamp: Stamp, itemId: string, fields: PunchItemFields) => void,
  atomic?: PlacementSession['atomic'],
): Promise<Stamp> {
  const fields = normalizePunchItemFields(pending.fields);
  const validation = validatePunchItemFields(fields);
  if (validation) throw new Error(validation);
  if (pending.request) return pending.request;
  const request = (async () => {
    if (atomic) return atomic(pending.draft,sheetId,page,pending.itemId,fields);
    const stamp = pending.saved ?? await saveStamp(sheetId, page, pending.draft);
    pending.saved = stamp;
    commit(stamp, pending.itemId, fields);
    return stamp;
  })();
  pending.request = request;
  try { return await request; }
  finally { pending.request = undefined; }
}

export type PlacementSession = {
  pending: Map<string, PendingIssue>;
  remember: (id: string, link: ItemLink | null) => void | Promise<void>;
  atomic?: (draft:Draft,sheetId:string,page:number,itemId:string,fields:PunchItemFields)=>Promise<Stamp>;
  changed?: ()=>Promise<void>;
  links: Readonly<Record<string, ItemLink>>;
  commit: (stamp: Stamp, itemId: string, fields: PunchItemFields) => void;
  canCreate: boolean;
};
