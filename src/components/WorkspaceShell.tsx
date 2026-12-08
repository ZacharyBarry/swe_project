import { useEffect, useRef, useState, type ReactNode } from 'react';
import { demoRoleLabels, type DemoUser } from '../features/demo/demoAuth';
import type { Project } from '../features/projects/ProjectsPage';
import { accountName, Avatar } from './Avatar';
import { ProfilePhoto } from '../features/demo/ProfilePhoto';
import { pages, type Page } from '../navigation';

export function Brand() {
  return <div className="brand-lockup"><img src="/brand/umbc-logo.png" alt="UMBC" /><span>Punch List</span></div>;
}

export function WorkspaceShell({ page, project, projects, onSwitchProject, user, onLogout, onChangeAvatar, canExport, children }: {
  page: Page; project?: Project; projects: Project[]; onSwitchProject: (project: Project) => void;
  user?: DemoUser; onLogout: () => void; onChangeAvatar?: (image?:string)=>Promise<void>; canExport?: boolean; children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const profile = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !profile.current?.contains(event.target)) profile.current?.removeAttribute('open');
    }
    function resize(event: MediaQueryListEvent) { if (event.matches) drawer.current?.close(); }
    const desktop = window.matchMedia('(min-width: 901px)');
    desktop.addEventListener('change', resize);
    document.addEventListener('pointerdown', dismiss);
    return () => {
      desktop.removeEventListener('change', resize);
      document.removeEventListener('pointerdown', dismiss);
    };
  }, []);

  const current = pages.find(entry => entry.id === page)?.title;
  const labels: Record<Page, string> = { projects: 'All projects', overview: 'Dashboard', drawings: 'Drawings', 'punch-list': 'Punch List', reports: 'Reports', users: 'Users' };
  const icons: Record<Page, string> = { projects: '▤', overview: '▦', drawings: '▧', 'punch-list': '☷', reports: '▥', users: '◎' };
  function navigation() {
    const links = pages.filter(entry => entry.id !== 'projects' && (entry.id !== 'reports' || canExport) && (entry.id !== 'users' || user?.role === 'owner'));
    function link(id: Page) {
      return <a key={id} href={'#' + id} aria-current={page === id ? 'page' : undefined} onClick={() => drawer.current?.close()}>
        <span aria-hidden="true">{icons[id]}</span>{labels[id]}</a>;
    }
    return <>
      <Brand />
      <nav aria-label="Workspace">
        {projects.length > 0 && <label className="project-switch">Project
          <select aria-label="Project" value={project?.id ?? ''} onChange={event => {
            const next = projects.find(entry => entry.id === event.target.value);
            if (next) { drawer.current?.close(); onSwitchProject(next); }
          }}><option value="" disabled>Choose a project</option>
          {projects.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>
        </label>}
        {project && links.map(entry => link(entry.id))}
        <div className="workspace-all-projects">{link('projects')}</div>
      </nav>
      {user && !onChangeAvatar && <p className="sidebar-footer">Demo workspace</p>}
    </>;
  }
  return <div className="workspace-layout">
    <a className="skip-link" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <aside className="workspace-sidebar">{navigation()}</aside>
    <dialog className="workspace-sidebar workspace-drawer" ref={drawer} aria-label="Workspace menu">
      <button type="button" className="close-drawer" onClick={() => drawer.current?.close()} autoFocus>Close menu</button>
      {navigation()}
    </dialog>
    <div className="workspace-body">
      <header className="workspace-header">
        <button type="button" className="open-drawer" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}><span aria-hidden="true">☰</span> Menu</button>
        <div className="workspace-location">
          {project && <span title={project.name}>{project.name}</span>}
          <strong>{current}</strong>
        </div>
        {user ? <details className="menu workspace-profile" ref={profile} onKeyDown={event => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.preventDefault();
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }
        }}>
          <summary aria-label={'Account for ' + accountName(user)}><Avatar user={user} /><strong>{accountName(user)}</strong><span aria-hidden="true">⌄</span></summary>
          <div className="menu-panel profile-panel">
            <strong>{accountName(user)}</strong><small>{user.email}</small><small>{demoRoleLabels[user.role]}</small>
            <button type="button" onClick={() => {
              profile.current?.removeAttribute('open');
              setEditingPhoto(true);
            }}>Change profile photo</button>
            <button type="button" onClick={onLogout}>Log out</button>
          </div>
        </details> : <span className="local-label">Local workspace</span>}
      </header>
      {user && editingPhoto && <ProfilePhoto user={user} onChangeAvatar={onChangeAvatar} onClose={() => {
        setEditingPhoto(false);
        profile.current?.querySelector('summary')?.focus();
      }} />}
      <main className="workspace-main" id="main" tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
