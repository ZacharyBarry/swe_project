import { randomUUID } from 'node:crypto';
import { backendSupabase } from './supabase.js';

export const TEST_PROJECT_ID = '00000000-0000-4000-8000-000000000001';
export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export type Sheet = { id: string; project_id: string; filename: string; storage_path: string; created_at: string; page_count?: number | null };
export interface DrawingStore {
  list(projectId?: string): Promise<Sheet[]>;
  save(filename: string, bytes: Buffer, pageCount: number, projectId?: string): Promise<Sheet>;
  open(id: string, projectId?: string): Promise<{ filename: string; bytes: ArrayBuffer } | null>;
}

// Backend only. Never put the secret key in frontend code.
export function createDrawingStore(): DrawingStore {
  const supabase = backendSupabase();
  return {
    async list(projectId = TEST_PROJECT_ID) {
      const { data, error } = await supabase.from('sheets').select('*')
        .eq('project_id', projectId).order('created_at', { ascending: false });
      if (error) throw error;
      return data as Sheet[];
    },
    async save(filename, bytes, pageCount, projectId = TEST_PROJECT_ID) {
      const id = randomUUID();
      const storage_path = `${projectId}/${id}.pdf`;
      const { error: uploadError } = await supabase.storage.from('drawings')
        .upload(storage_path, bytes, { contentType: 'application/pdf', upsert: false });
      if (uploadError) throw uploadError;
      // Remove the file if its database record cannot be saved.
      try {
        const { data, error } = await supabase.from('sheets').insert({
          id, project_id: projectId, filename, storage_path, page_count: pageCount,
        }).select().single();
        if (error) throw error;
        return data as Sheet;
      } catch (error) {
        const { error: cleanupError } = await supabase.storage.from('drawings').remove([storage_path]);
        if (cleanupError) console.error('Upload cleanup failed; remove storage object:', storage_path);
        throw error;
      }
    },
    async open(id, projectId = TEST_PROJECT_ID) {
      const { data, error } = await supabase.from('sheets').select('*')
        .eq('id', id).eq('project_id', projectId).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const { data: file, error: fileError } = await supabase.storage.from('drawings').download(data.storage_path);
      if (fileError) throw fileError;
      return { filename: data.filename, bytes: await file.arrayBuffer() };
    },
  };
}
