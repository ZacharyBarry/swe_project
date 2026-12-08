import { normalizePunchItemFields, validatePunchItemFields, type PunchItemFields, type PunchItem } from '../punch-list/punchItems';
import type { Draft, Stamp, StampClient } from './stampApi';

export type DrawingLocation = { sheetId: string; page: number; stampId?: string; placeIssue?: boolean };
export type ItemLink = DrawingLocation & { itemId: string; stampId: string; filename?: string };

export type InitialIssue = {assignee?:string;comment?:string;commentId?:string;photos:string[]};
export type DraftPhoto = {id:string;file:File};
export type PendingIssue = {
  draft: Draft;
  itemId: string;
  fields: PunchItemFields;
  initial?: InitialIssue;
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
    if (atomic) return atomic(pending.draft,sheetId,page,pending.itemId,fields,pending.initial);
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
  atomic?: (draft:Draft,sheetId:string,page:number,itemId:string,fields:PunchItemFields,initial?:InitialIssue)=>Promise<Stamp>;
  contractors?: {id:string;name:string}[];
  stagePhoto?: (itemId:string,photo:DraftPhoto)=>Promise<unknown>;
  discardPhoto?: (photoId:string)=>Promise<unknown>;
  items?: readonly PunchItem[];
  changed?: ()=>Promise<void>;
  links: Readonly<Record<string, ItemLink>>;
  commit: (stamp: Stamp, itemId: string, fields: PunchItemFields) => void;
  canCreate: boolean;
};
