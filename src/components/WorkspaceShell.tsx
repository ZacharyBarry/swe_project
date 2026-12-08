import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { demoRoleLabels, type DemoUser } from '../features/demo/demoAuth';
import type { Project } from '../features/projects/ProjectsPage';
import { accountName, Avatar } from './Avatar';
import { ProfilePhoto } from '../features/demo/ProfilePhoto';
import { pages, type Page } from '../navigation';

import { api, auth } from '../hostedApi';

export function Brand({home,onClick}:{home?:string;onClick?:()=>void} = {}) {
  const content=<><img src="/brand/umbc-logo.png" alt="UMBC" /><span>Punch List</span></>;
  return home ? <a className="brand-lockup" href={home} aria-label="Punch List home" onClick={onClick}>{content}</a> :
    <div className="brand-lockup">{content}</div>;
}

export function WorkspaceShell({ page, project, projects, onSwitchProject, user, onLogout, onChangeAvatar, canExport, children, homeProject }: {
  homeProject?:Project; page: Page; project?: Project; projects: Project[]; onSwitchProject: (project: Project) => void;
  user?: DemoUser & {tourVersion?:number}; onLogout: () => void; onChangeAvatar?: (image?:string)=>Promise<void>; canExport?: boolean; children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const [editingPhoto, setEditingPhoto] = useState(false);
  const profile = useRef<HTMLDetailsElement>(null);
  const passwordDialog=useRef<HTMLDialogElement>(null);
  const [passwordMessage,setPasswordMessage]=useState('');
  const [passwordError,setPasswordError]=useState('');
  const [passwordBusy,setPasswordBusy]=useState(false);
  const walkthrough=useRef<HTMLDialogElement>(null);
  const [step,setStep]=useState(-1);
  const tourKey=user ? 'umbc-punch-list:walkthrough-v1:'+user.id : '';
  const steps=user?.role==='owner' ? [
    'Use Dashboard to see issues that need final approval.',
    'Open Users to create or grant access to a worker.',
    'Upload a PDF in Drawings and select Place issue to mark the sheet.',
    'Open a submitted ticket and use Approve completion after review.',
  ] : user?.role==='architect' ? [
    'Open Drawings and choose a saved sheet.',
    'Select Place issue to mark a location and write the ticket.',
    'Open a ticket in Punch List to assign a contractor.',
    'Use Dashboard to find issues for review, or Reports to export the project.',
  ] : [
    'Open Dashboard to find your work in Assigned to me.',
    'Open an issue and select Show on drawing when a pin is linked.',
    'Add a comment or photo to document your work.',
    'Update progress and submit the issue for owner review.',
  ];
  useEffect(()=>{
    if (tourKey && project && !user?.tourVersion && !localStorage.getItem(tourKey)) {
      setStep(-1);walkthrough.current?.showModal();
    }
  },[tourKey,project?.id]);
  function closeWalkthrough() {
    if (tourKey) localStorage.setItem(tourKey,'seen');
    if (onChangeAvatar && auth) void api('/api/me/walkthrough','POST').catch(()=>{});
    walkthrough.current?.close();
    profile.current?.querySelector('summary')?.focus();
  }
  async function changePassword(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!auth || passwordBusy) return;
    const form=event.currentTarget;
    const data=new FormData(form);
    const next=String(data.get('next') ?? '');
    setPasswordError('');
    if (next!==data.get('confirm')) { setPasswordError('New passwords must match.'); return; }
    if (new TextEncoder().encode(next).length>72) { setPasswordError('Use a password of at most 72 bytes.'); return; }
    setPasswordBusy(true);
    try {
      const {error}=await auth.auth.updateUser({current_password:String(data.get('current') ?? ''),password:next});
      if (error) throw error;
      form.reset(); setPasswordMessage('Password updated.');
    } catch(problem) { setPasswordError(problem instanceof Error ? problem.message : 'Could not change password.'); }
    finally { setPasswordBusy(false); }
  }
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
      <Brand home={project || homeProject ? '#overview' : '#projects'} onClick={() => {
        drawer.current?.close();
        if (!project && homeProject) onSwitchProject(homeProject);
      }} />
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
            <button type="button" onClick={()=>{
              profile.current?.removeAttribute('open');setStep(0);walkthrough.current?.showModal();
            }}>Start walkthrough</button>
            {onChangeAvatar && auth && <button type="button" onClick={() => {
              profile.current?.removeAttribute('open');
              setPasswordMessage(''); setPasswordError(''); passwordDialog.current?.showModal();
            }}>Change password</button>}
            <button type="button" onClick={onLogout}>Log out</button>
          </div>
        </details> : <span className="local-label">Local workspace</span>}
      </header>
      {user && editingPhoto && <ProfilePhoto user={user} onChangeAvatar={onChangeAvatar} onClose={() => {
        setEditingPhoto(false);
        profile.current?.querySelector('summary')?.focus();
      }} />}
      <dialog ref={walkthrough} aria-labelledby="walkthrough-title" onCancel={event=>{event.preventDefault();closeWalkthrough();}}>
        <h2 id="walkthrough-title">Project walkthrough</h2>
        <p aria-live="polite">{step<0 ? 'Take a short tour of the tools for your project role.' : steps[step]}</p>
        <div className="actions">
          {step>0 && <button type="button" onClick={()=>setStep(step-1)}>Back</button>}
          <button type="button" className="primary" onClick={()=>step===steps.length-1 ? closeWalkthrough() : setStep(step+1)}>
            {step<0 ? 'Start walkthrough' : step===steps.length-1 ? 'Done' : 'Next'}
          </button>
          <button type="button" onClick={closeWalkthrough}>{step<0 ? 'Skip' : 'Exit'}</button>
        </div>
      </dialog>
      <dialog ref={passwordDialog} aria-labelledby="change-password-title" onClose={()=>{
        passwordDialog.current?.querySelector('form')?.reset();
        profile.current?.querySelector('summary')?.focus();
      }}>
        <h2 id="change-password-title">Change password</h2>
        {passwordMessage ? <p role="status">{passwordMessage}</p> : <form className="stack" onSubmit={changePassword}>
          <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
          <label>New password<input name="next" type="password" autoComplete="new-password" required minLength={12} /></label>
          <label>Confirm new password<input name="confirm" type="password" autoComplete="new-password" required minLength={12} /></label>
          {passwordError && <p role="alert" className="error">{passwordError}</p>}
          <button className="primary" disabled={passwordBusy}>{passwordBusy ? 'Saving…' : 'Save password'}</button>
        </form>}
        <button type="button" disabled={passwordBusy} onClick={()=>passwordDialog.current?.close()}>{passwordMessage ? 'Done' : 'Cancel'}</button>
      </dialog>
      <main className="workspace-main" id="main" tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
