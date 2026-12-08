import { apiFetch } from '../../hostedApi';
import type { Position } from './stampCoordinates';
export const COORDINATE_SPACE = 'pdf-page-top-left-v1';
export type StampType = { id: string; name: string; icon: string };
export type Stamp = Position & {
  id: string; sheet_id: string; stamp_type_id: string; page_number: number;
  coordinate_space: string; version: number; created_at: string; updated_at: string;
};
export type Draft = Position & { id: string; stamp_type_id: string; original?: Stamp; attempted?: boolean };
export class RequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await apiFetch(url, options);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new RequestError(data?.error ?? 'The request failed. Check the backend and try again.', response.status);
  }
  return response.status === 204 ? undefined as T : response.json();
}
export async function loadStamps(sheetId: string, page: number, signal: AbortSignal): Promise<Stamp[]> {
  const rows: Stamp[] = [];
  let offset: number | null = 0;
  while (offset !== null) {
    const result: { stamps: Stamp[]; next_offset: number | null } = await request(
      `/api/sheets/${sheetId}/stamps?page_number=${page}&offset=${offset}&limit=100`, { signal });
    if (result.next_offset !== null && (!Number.isSafeInteger(result.next_offset) || result.next_offset <= offset)) throw new Error('Invalid stamp pagination response.');
    rows.push(...result.stamps); offset = result.next_offset;
  }
  return rows;
}
export const loadTypes = (signal: AbortSignal) => request<StampType[]>('/api/stamp-types', { signal });
export function saveStamp(sheetId: string, page: number, draft: Draft): Promise<Stamp> {
  const fields = { stamp_type_id: draft.stamp_type_id, x_coordinate: draft.x_coordinate, y_coordinate: draft.y_coordinate };
  return request(`/api/sheets/${sheetId}/stamps${draft.original ? `/${draft.id}` : ''}`, {
    method: draft.original ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft.original ? { ...fields, version: draft.original.version } : {
      ...fields, id: draft.id, page_number: page, coordinate_space: COORDINATE_SPACE,
    }),
  });
}
export const removeStamp = (sheetId: string, stamp: Stamp) => request<void>(`/api/sheets/${sheetId}/stamps/${stamp.id}`, {
  method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: stamp.version }),
});

// The viewer uses the same controls for API-backed and temporary demo stamps.
export type StampClient = {
  loadStamps: typeof loadStamps;
  loadTypes: typeof loadTypes;
  saveStamp: typeof saveStamp;
  removeStamp: typeof removeStamp;
};
export const apiStampClient: StampClient = { loadStamps, loadTypes, saveStamp, removeStamp };
