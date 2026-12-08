import { createClient } from '@supabase/supabase-js';
import type { DemoUser } from './features/demo/demoAuth';
import type { ItemLink } from './features/drawings/issuePlacement';
import type { PunchItem } from './features/punch-list/punchItems';

const url = import.meta.env?.VITE_SUPABASE_URL;
const key = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY;
export const hostedMode = Boolean(import.meta.env?.PROD || (url && key));
export const auth = url && key ? createClient(url,key,{auth:{detectSessionInUrl:false}}) : undefined;

export async function apiFetch(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  if (hostedMode && auth) {
    const {data} = await auth.auth.getSession();
    if (data.session) headers.set('Authorization','Bearer '+data.session.access_token);
  }
  return fetch(path,{...options,headers});
}

export class ApiError extends Error {
  constructor(message:string,public status:number) { super(message); }
}

export async function api<T = void>(path: string, method = 'GET', data?: object, signal?:AbortSignal): Promise<T> {
  const response=await apiFetch(path,{method,signal,headers:data ? {'Content-Type':'application/json'} : undefined,
    body:data ? JSON.stringify(data) : undefined});
  if (!response.ok) {
    const result=await response.json().catch(() => null);
    throw new ApiError(result?.error ?? 'Request failed. Try again.',response.status);
  }
  return response.status===204 ? undefined as T : response.json();
}

export async function uploadFile<T = void>(kind: 'drawing' | 'attachment' | 'avatar', file: File, context: {projectId?: string;itemId?: string;version?: number;draftId?:string;requestId?:string} = {}, onStage?: (stage: string) => void): Promise<T> {
  if (!auth) throw new Error('File storage is unavailable.');
  onStage?.('Preparing upload…');
  const upload=await api<{id:string;path:string;token:string;bucket:string;ready?:boolean}>('/api/uploads','POST',{
    kind, filename:file.name, bytes:file.size, mime:file.type || (kind==='drawing' ? 'application/pdf' : ''), ...context,
  });
  if (upload.ready) return {id:upload.id} as T;
  onStage?.('Uploading drawing…');
  const {error}=await auth.storage.from(upload.bucket).uploadToSignedUrl(upload.path,upload.token,file,
    {contentType:file.type || 'application/pdf',upsert:false});
  if (error && (!context.draftId || !/already exists|duplicate/i.test(error.message))) throw new Error(error.message);
  onStage?.('Checking PDF…');
  return api<T>('/api/uploads/'+upload.id+'/finish','POST',{version:context.version});
}

export async function downloadFile(path: string, filename: string) {
  const {url}=await api<{url:string}>(path);
  const response=await fetch(url,{cache:'no-store'});
  if (!response.ok) throw new Error('Could not load '+filename+'.');
  const blob=await response.blob();
  return new File([blob],filename,{type:blob.type});
}

export type ProjectAccess = {email:string;role:DemoUser['role'];pending?:boolean;existing?:boolean;self?:boolean;needsGrant?:boolean;restored?:boolean;token?:string;type?:'invite'|'recovery'};

export type RegisteredAccount = {id:string;email:string;confirmed:boolean;disabled:boolean};

export type HostedProfile = {id:string;email:string;name:string;avatar?:string;canCreate:boolean;tourVersion?:number};
export type HostedMember = Omit<DemoUser,'id'> & {id:string|null};
export type HostedState = {role:DemoUser['role']; members:HostedMember[]; items:PunchItem[]; links:Record<string,ItemLink>};
