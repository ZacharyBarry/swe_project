import { useEffect, useState, type FormEvent } from 'react';
import { localDemoMode, localProjects } from './localDemoProjects';
import { demoSession } from '../demo/demoAuth';
import { createDemoProjectRequest } from '../demo/demoActions';
const demoProjectRequest = createDemoProjectRequest(localProjects, demoSession);
export type Project = { id: string; name: string };
export async function projectRequest(path = '', method = 'GET', name?: string) {
  if (localDemoMode) return demoProjectRequest(path, method, name);
  const response = await fetch('/api/projects' + path, {
    method, headers: { 'Content-Type': 'application/json' },
    body: name === undefined ? undefined : JSON.stringify({ name }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Could not load projects. Check the backend connection.');
  }
  return response.status === 204 ? null : response.json();
}
export function ProjectsPage({ onOpen, canManage = true }: { onOpen: (project: Project) => void; canManage?: boolean }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [editing, setEditing] = useState<Project | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  async function load() {
    setLoading(true); setError('');
    try { setProjects(await projectRequest()); }
    catch (error) { setError((error as Error).message); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canManage) { setError('Only the demo Admin/Owner can manage projects.'); return; }
    if (!name.trim()) { setError('Enter a project name.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const project: Project = await projectRequest(editing ? '/' + editing.id : '', editing ? 'PATCH' : 'POST', name.trim());
      setProjects(items => editing ? items.map(item => item.id === project.id ? project : item) : [...items, project]);
      setMessage(editing ? 'Project updated.' : 'Project created.'); setEditing(null); setName('');
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(project: Project) {
    if (!canManage) { setError('Only the demo Admin/Owner can manage projects.'); return; }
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
  return <section className="projects-home">
    {canManage && <form className="project-summary project-form" onSubmit={save}>
      <h2>{editing ? 'Edit project' : 'Add a project'}</h2>
      <label htmlFor="project-name-input">Project name</label>
      <input id="project-name-input" value={name} onChange={event => setName(event.target.value)} maxLength={100} required disabled={busy} />
      <div className="project-actions"><button disabled={busy || loading}>{editing ? 'Save changes' : 'Create project'}</button>
      {editing && <button type="button" disabled={busy} onClick={() => { setEditing(null); setName(''); }}>Cancel</button>}</div>
    </form>}
    {!canManage && <p>Open a shared demo project below. Only Admin/Owner can create, rename or delete projects.</p>}
    {error && <p role="alert">{error} <button onClick={load} disabled={busy || loading}>Retry</button></p>}
    {message && <p role="status">{message}</p>}
    <h2>Your projects</h2>
    {loading ? <p role="status">Loading projects...</p> : !error && projects.length === 0 && <p>No projects yet. Create a project above to get started.</p>}
    {projects.map(project => <article className="tool-row" key={project.id}>
      <h3 className="tool-description">{project.name}</h3>
      <div className="project-actions">
        <button disabled={busy} onClick={() => onOpen(project)}>Open project</button>
        {canManage && <button disabled={busy} onClick={() => { setEditing(project); setName(project.name); document.getElementById('project-name-input')?.focus(); }}>Edit</button>}
        {canManage && <button disabled={busy} onClick={() => remove(project)}>Delete</button>}
      </div>
    </article>)}
  </section>;
}
