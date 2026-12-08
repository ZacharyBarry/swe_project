import { useEffect, useRef, useState, type FormEvent } from 'react';
import { localDemoMode, localProjects } from './localDemoProjects';
import { demoSession } from '../demo/demoAuth';
import { createDemoProjectRequest } from '../demo/demoActions';
import { apiFetch } from '../../hostedApi';
import type { DemoRole } from '../demo/demoAuth';
const demoProjectRequest = createDemoProjectRequest(localProjects, demoSession);
export type Project = { id: string; name: string; description?:string;location?:string;role?: DemoRole };
export async function projectRequest(path = '', method = 'GET', name?: string, metadata?:{description:string;location:string}) {
  if (localDemoMode) return demoProjectRequest(path, method, name);
  const response = await apiFetch('/api/projects' + path, {
    method, headers: { 'Content-Type': 'application/json' },
    body: name === undefined ? undefined : JSON.stringify({ name,...metadata }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Could not load projects. Check the backend connection.');
  }
  return response.status === 204 ? null : response.json();
}
export function ProjectsPage({ onOpen, canManage = true, projects, setProjects, hosted = false }: {
  onOpen: (project: Project) => void; canManage?: boolean; hosted?: boolean; projects: Project[]; setProjects: React.Dispatch<React.SetStateAction<Project[]>>;
}) {
  const [editing, setEditing] = useState<Project | null>(null);
  const [name, setName] = useState('');
  const [description,setDescription]=useState('');
  const [location,setLocation]=useState('');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true); setError('');
    try { setProjects(await projectRequest()); }
    catch (error) { setError((error as Error).message); }
    finally { setLoading(false); }
  }
  useEffect(() => { if (hosted) setLoading(false); else void load(); }, [hosted]);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (editing ? (hosted ? editing.role !== 'owner' : !canManage) : !canManage) return;
    if (!name.trim()) { setError('Enter a project name.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const project: Project = await projectRequest(editing ? '/' + editing.id : '', editing ? 'PATCH' : 'POST', name.trim(),hosted ? {description,location} : undefined);
      setProjects(items => editing ? items.map(item => item.id === project.id ? project : item) : [...items, project]);
      setMessage(editing ? 'Project updated.' : 'Project created.'); setEditing(null); setName(''); dialog.current?.close();
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(project: Project) {
    if (hosted ? project.role !== 'owner' : !canManage) return;
    if (!window.confirm('Delete "' + project.name + '"? This cannot be undone. Any temporary punch-list items will be lost.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await projectRequest('/' + project.id, 'DELETE');
      setProjects(items => items.filter(item => item.id !== project.id));
      if (editing?.id === project.id) { setEditing(null); setName(''); }
      setMessage('Project deleted.');
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  function show(project: Project | null) {
    setEditing(project); setName(project?.name ?? ''); setDescription(project?.description ?? ''); setLocation(project?.location ?? ''); setError('');
    dialog.current?.showModal();
  }

  return <section>
    <div className="section-head"><h1>Projects</h1>{canManage && <button type="button" className="primary" onClick={() => show(null)} disabled={loading || busy}>New project</button>}</div>
    {(canManage || hosted) && <dialog ref={dialog} aria-labelledby="project-dialog-title" onCancel={event => {if (busy) event.preventDefault();}}>
      <h2 id="project-dialog-title">{editing ? 'Rename project' : 'New project'}</h2>
      <form className="stack" onSubmit={save}>
        <label>Project name<input id="project-name-input" value={name} onChange={event => setName(event.target.value)} autoFocus maxLength={hosted ? 150 : 100} required disabled={busy} /></label>
        {hosted && <>
          <label>Location<input value={location} maxLength={150} disabled={busy} onChange={event=>setLocation(event.target.value)} /></label>
          <label>Description<textarea value={description} maxLength={2000} disabled={busy} onChange={event=>setDescription(event.target.value)} /></label>
        </>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions"><button className="primary" disabled={busy}>{editing ? 'Save name' : 'Create project'}</button>
        <button type="button" disabled={busy} onClick={() => {dialog.current?.close(); setError('');}}>Cancel</button></div>
      </form>
    </dialog>}
    {error && !dialog.current?.open && <p role="alert" className="error">{error} <button onClick={load} disabled={busy || loading}>Retry</button></p>}
    {message && <p role="status">{message}</p>}
    <section className="panel" aria-label="Project list">
      {loading ? <p role="status">Loading projects…</p> : !error && projects.length === 0 && <p className="muted">{canManage ? 'Create a project to get started.' : 'No projects are available.'}</p>}
      {!canManage && !hosted && <p className="muted">Only Admin/Owner can create, rename or delete projects.</p>}
      <ul className="rows">{projects.map(project => <li className="project-row" key={project.id}>
        <h2>{project.name}</h2>
        <div className="actions"><button disabled={busy} onClick={() => onOpen(project)}>Open project</button>
        {(hosted ? project.role === 'owner' : canManage) && <details className="menu"><summary aria-label={'Actions for ' + project.name}>More</summary>
          <div className="menu-panel">
            <button disabled={busy} onClick={event => {event.currentTarget.closest('details')?.removeAttribute('open'); show(project);}}>Rename</button>
            <button className="danger" disabled={busy} onClick={event => {event.currentTarget.closest('details')?.removeAttribute('open'); void remove(project);}}>Delete</button>
          </div>
        </details>}</div>
      </li>)}</ul>
    </section>
  </section>;
}
