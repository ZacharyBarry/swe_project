import { localDemoMode } from '../projects/localDemoProjects';
import { localDrawingStore } from './localDemoDrawings';

import { apiFetch } from '../../hostedApi';

export type Sheet = { id: string; filename: string; created_at: string };

export async function checkResponse(response: Response) {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? 'Request failed. Make sure the backend is running.');
  }
  return response;
}

export async function listProjectSheets(projectId: string, signal: AbortSignal): Promise<Sheet[]> {
  if (localDemoMode) return localDrawingStore.forProject(projectId).list();
  const response = await checkResponse(await apiFetch('/api/sheets?projectId=' + encodeURIComponent(projectId), {signal}));
  return response.json();
}
