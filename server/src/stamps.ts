import { backendSupabase } from './supabase.js';
import { TEST_PROJECT_ID } from './drawings.js';
import { readPageCount } from './pdfMetadata.js';
import { HttpError } from './httpError.js';

export const COORDINATE_SPACE = 'pdf-page-top-left-v1';
export type StampType = { id: string; name: string; icon: string };
export type StampInput = {
  id: string; stamp_type_id: string; page_number: number;
  x_coordinate: number; y_coordinate: number; coordinate_space: string;
};
export type Stamp = StampInput & {
  sheet_id: string; version: number; created_at: string; updated_at: string;
};
export type StampUpdate = Pick<StampInput, 'stamp_type_id' | 'x_coordinate' | 'y_coordinate'>;
export interface StampStore {
  types(): Promise<StampType[]>;
  pageCount(sheetId: string): Promise<number | null>;
  list(sheetId: string, page: number, offset: number, limit: number): Promise<Stamp[]>;
  create(sheetId: string, input: StampInput): Promise<{ stamp: Stamp; created: boolean }>;
  update(sheetId: string, id: string, version: number, input: StampUpdate): Promise<Stamp | null>;
  remove(sheetId: string, id: string, version: number): Promise<boolean>;
}

export function createStampStore(db = backendSupabase()): StampStore {
  return {
    async types() {
      const { data, error } = await db.from('stamp_types').select('id,name,icon').order('name');
      if (error) throw error;
      return data as StampType[];
    },
    async pageCount(sheetId) {
      // This is the current development access boundary. Real membership/role checks
      // must replace the fixed-project restriction before public deployment.
      const { data: sheet, error } = await db.from('sheets').select('id,page_count,storage_path')
        .eq('id', sheetId).eq('project_id', TEST_PROJECT_ID).maybeSingle();
      if (error) throw error;
      if (!sheet) return null;
      if (sheet.page_count !== null) return sheet.page_count as number;
      const { data: file, error: downloadError } = await db.storage.from('drawings').download(sheet.storage_path);
      if (downloadError) throw downloadError;
      const count = await readPageCount(new Uint8Array(await file.arrayBuffer()));
      const { error: updateError } = await db.from('sheets').update({ page_count: count })
        .eq('id', sheetId).eq('project_id', TEST_PROJECT_ID);
      if (updateError) throw updateError;
      return count;
    },
    async list(sheetId, page, offset, limit) {
      const { data, error } = await db.from('stamps').select('*')
        .eq('sheet_id', sheetId).eq('page_number', page)
        .order('created_at').order('id').range(offset, offset + limit - 1);
      if (error) throw error;
      return data as Stamp[];
    },
    async create(sheetId, input) {
      const { data, error } = await db.from('stamps').insert({ ...input, sheet_id: sheetId }).select().single();
      if (!error) return { stamp: data as Stamp, created: true };
      if (error.code !== '23505') throw error;
      const { data: existing, error: readError } = await db.from('stamps').select('*')
        .eq('id', input.id).eq('sheet_id', sheetId).maybeSingle();
      if (readError) throw readError;
      // The client keeps the same UUID when retrying an uncertain create response.
      if (existing && existing.version === 1 &&
          existing.stamp_type_id === input.stamp_type_id && existing.page_number === input.page_number &&
          existing.coordinate_space === input.coordinate_space &&
          Number(existing.x_coordinate) === input.x_coordinate && Number(existing.y_coordinate) === input.y_coordinate) {
        return { stamp: existing as Stamp, created: false };
      }
      throw new HttpError(409, 'This stamp ID is already in use. Reload the page before trying again.');
    },
    async update(sheetId, id, version, input) {
      const { data, error } = await db.from('stamps').update({ ...input, version: version + 1, updated_at: new Date().toISOString() })
        .eq('id', id).eq('sheet_id', sheetId).eq('version', version).select().maybeSingle();
      if (error) throw error;
      return data as Stamp | null;
    },
    async remove(sheetId, id, version) {
      const { data, error } = await db.from('stamps').delete()
        .eq('id', id).eq('sheet_id', sheetId).eq('version', version).select('id');
      if (error) throw error;
      return data.length === 1;
    },
  };
}
