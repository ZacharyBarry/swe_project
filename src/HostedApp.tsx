import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Brand, WorkspaceShell } from './components/WorkspaceShell';
import { ProjectWorkspace } from './App';
import { ProjectsPage, projectRequest, type Project } from './features/projects/ProjectsPage';
import { api, auth, downloadFile, uploadFile, type HostedProfile, type HostedState } from './hostedApi';
import type { PendingIssue } from './features/drawings/issuePlacement';

let callback: Promise<unknown> | undefined;

export function HostedApp() {
  const [session,setSession]=useState<Session|null>();
  const [profile,setProfile]=useState<HostedProfile>();
  const [projects,setProjects]=useState<Project[]>([]);
  const [selected,setSelected]=useState<Project>();
  const [error,setError]=useState('');
  const [signingIn,setSigningIn]=useState(false);
  const pending=useRef(new Map<string,PendingIssue>());

  useEffect(() => {
    if (!auth) return;
    let active=true;
    const client=auth;
    const {data:{subscription}}=client.auth.onAuthStateChange((_event,next) => {
      if (active) setSession(next);
    });
    async function initialize() {
      if (location.pathname==='/auth/callback') {
        const params=new URLSearchParams(location.search);
        const code=params.get('code');
        if (code) {
          callback ??= client.auth.exchangeCodeForSession(code).then(({error}) => { if (error) throw error; });
          await callback;
        } else if (params.has('error')) {
          throw new Error('Google sign-in was interrupted. Please try again.');
        }
      }
      const {data,error}=await client.auth.getSession();
      if (error) throw error;
      if (active) setSession(data.session);
    }
    void initialize().catch(problem => {
      if (active) { setError(problem.message); setSession(null); }
    }).finally(() => {
      if (active && location.pathname==='/auth/callback') {
        const hash=sessionStorage.getItem('punch-list:signin-route') ?? '#projects';
        history.replaceState(null,'','/'+(hash.startsWith('#') ? hash : '#projects'));
      }
    });
    return () => { active=false; subscription.unsubscribe(); };
  },[]);

  const identity=session?.user.id;
  useEffect(() => {
    setProfile(undefined); setProjects([]); setSelected(undefined); pending.current.clear();
    if (!identity) return;
    let active=true;
    setError('');
    void api<HostedProfile>('/api/me').then(async next => {
      const list:Project[]=await projectRequest();
      if (!active) return;
      setProfile(next); setProjects(list);
      const last=list.find(project => project.id===sessionStorage.getItem('punch-list:project:'+identity));
      if (last) {
        if (!location.hash || location.hash==='#projects') history.replaceState(null,'','#overview');
        setSelected(last);
      }
    }).catch(problem => { if (active) setError(problem.message); });
    return () => { active=false; };
  },[identity]);

  async function login() {
    if (!auth) return;
    setSigningIn(true); setError('');
    sessionStorage.setItem('punch-list:signin-route',location.hash);
    try {
      const {error}=await auth.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/auth/callback'}});
      if (error) throw error;
    } catch(problem) {
      setError(problem instanceof Error ? problem.message : 'Could not start Google sign-in.');
      setSigningIn(false);
    }
  }

  async function logout() {
    if (!auth) return;
    const {error}=await auth.auth.signOut({scope:'local'});
    if (error) setError(error.message);
  }

  function open(project:Project) {
    sessionStorage.setItem('punch-list:project:'+identity,project.id);
    location.hash='overview';
    pending.current.clear();
    setSelected(project);
  }

  const changeAvatar=useCallback(async (image?:string) => {
    if (image) {
      const blob=await (await fetch(image)).blob();
      await uploadFile('avatar',new File([blob],'profile.webp',{type:blob.type}));
    } else await api('/api/me/avatar','DELETE');
    setProfile(await api<HostedProfile>('/api/me'));
  },[]);

  if (!auth || !session || !profile) return <>
    <header className="masthead"><div className="masthead-inner"><Brand /></div></header>
    <main className="login-layout">
      <div className="login-photo"><img src="/brand/library-pond.webp" alt="UMBC Library Pond in autumn" /></div>
      <section className="login-content">
        <h1>{session ? 'Opening your workspace' : 'Sign in'}</h1>
        {(error || !auth) && <p role="alert" className="error">{error || 'Sign-in is unavailable. Configure the Supabase URL and publishable key.'}</p>}
        {auth && session===null && <button className="primary" disabled={signingIn} onClick={login}>Continue with Google</button>}
        {session && error && <div className="actions"><button onClick={() => location.reload()}>Retry</button><button onClick={logout}>Log out</button></div>}
      </section>
    </main>
  </>;

  const user={...profile,role:selected?.role ?? 'contractor' as const};
  if (!selected) return <WorkspaceShell page="projects" projects={projects} onSwitchProject={open} user={user} onLogout={logout} onChangeAvatar={changeAvatar}>
    {error && <p role="alert" className="error">{error}</p>}
    {!projects.length && !profile.canCreate && <p className="notice">Access pending. Ask a project owner to approve {profile.email}.</p>}
    <ProjectsPage projects={projects} setProjects={setProjects} canManage={profile.canCreate} hosted onOpen={open} />
  </WorkspaceShell>;

  return <HostedProject key={identity+':'+selected.id} project={selected} projects={projects} user={user}
    pending={pending.current} logout={logout} open={open} home={() => setSelected(undefined)} changeAvatar={changeAvatar} />;
}

function HostedProject({project,projects,user,pending,logout,open,home,changeAvatar}:{
  project:Project;projects:Project[];user:HostedProfile & {role:NonNullable<Project['role']>};
  pending:Map<string,PendingIssue>;logout:()=>void;open:(project:Project)=>void;home:()=>void;changeAvatar:(image?:string)=>Promise<void>;
}) {
  const [state,setState]=useState<HostedState>();
  const [error,setError]=useState('');
  const path='/api/projects/'+project.id;
  const serial=useRef(0);
  const loadPhoto=useCallback((id:string,filename:string)=>downloadFile(path+'/photos/'+id,filename),[path]);
  async function reload() {
    const sequence=++serial.current;
    const next=await api<HostedState>(path+'/workspace');
    if (sequence===serial.current) { setState(next); setError(''); }
  }
  useEffect(() => {
    void reload().catch(problem=>setError(problem.message));
    return () => { serial.current++; };
  },[path]);

  if (!state) return <WorkspaceShell page="overview" project={project} projects={projects} onSwitchProject={open}
    user={user} onLogout={logout} onChangeAvatar={changeAvatar}>
    {error ? <p role="alert" className="error">{error} <button onClick={() => void reload().catch(problem=>setError(problem.message))}>Retry</button></p> :
      <p role="status">Loading project…</p>}
  </WorkspaceShell>;

  return <ProjectWorkspace project={project} projects={projects} onSwitchProject={open} onHome={home}
    onLogout={logout} accounts={[]} state={state} pending={pending} isCurrent={() => true} update={() => {}}
    hosted={{
      user:{...user,role:state.role}, members:state.members, changeAvatar,
      command:async <T,>(operation:string,data:object) => {
        const result=await api<T>(path+'/actions/'+operation,'POST',data).catch(async problem => {
          if (problem instanceof Error && problem.message.includes('This item changed')) await reload().catch(() => {});
          throw problem;
        });
        try { await reload(); } catch(problem) { setError(problem instanceof Error ? problem.message : 'Reload failed.'); }
        return result;
      },
      loadPhoto,
      refresh:reload, error,
    }} />;
}
