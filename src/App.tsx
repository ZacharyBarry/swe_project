import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type SetStateAction } from 'react';
import { WorkspaceShell } from './components/WorkspaceShell';
import { ProjectsPage, projectRequest, type Project } from './features/projects/ProjectsPage';
import { localDemoMode } from './features/projects/localDemoProjects';
import { ProjectOverview, type ListTarget } from './features/projects/ProjectOverview';
import { sampleProject, seedExample } from './features/projects/sampleProject';
import { HostedUsers } from './features/projects/HostedUsers';
import { LoadingStatus } from './components/LoadingStatus';
import { api, downloadFile, uploadFile, type HostedMember, type HostedState, type ProjectAccess } from './hostedApi';
import type { Stamp } from './features/drawings/stampApi';
import { ProjectUsers } from './features/projects/ProjectUsers';
import { DemoLogin } from './features/demo/DemoLogin';
import { demoDirectory, demoSession, type DemoUser } from './features/demo/demoAuth';
import { projectContractors, reconcileDemoAssignments } from './features/demo/demoDirectory';
import { allowControl, demoActor, requireDemoPermission } from './features/demo/demoPermissions';
import { createDemoItemActions } from './features/demo/demoActions';
import { changePunchItemStatus, demoApprover } from './features/punch-list/punchWorkflow';
import { PunchListPage } from './features/punch-list/PunchListPage';
import './features/punch-list/punchList.css';
import './components/workspace.css';
import { emptyFilters, type ItemFilters } from './features/punch-list/filterPunchItems';
import { addPunchItemAttachment, createPunchItem, removePunchItemAttachment, updatePunchItemFields, type PunchItem } from './features/punch-list/punchItems';
import type { DrawingLocation, ItemLink, PendingIssue, PlacementSession } from './features/drawings/issuePlacement';
import { readPage, type Page } from './navigation';

const DrawingsPage = lazy(() => import('./features/drawings/DrawingsPage').then(module => ({default: module.DrawingsPage})));
const ReportPage = lazy(() => import('./features/punch-list/ReportPage').then(module => ({default: module.ReportPage})));
const emptyProject: ProjectState = {items: [], links: {}};
type ProjectState = {items: PunchItem[]; links: Record<string, ItemLink>};

export function App() {
  const [available, setAvailable] = useState<Project[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [project, setProject] = useState<Project | null>(null);
  const [projects, setProjects] = useState<Record<string, ProjectState>>({});
  const [signedOut, setSignedOut] = useState(false);
  const user = useSyncExternalStore(demoSession.subscribe, demoSession.getUser, demoSession.getUser);
  const accounts = useSyncExternalStore(demoDirectory.subscribe, demoDirectory.list, demoDirectory.list);
  const currentProject = useRef<string | null>(null);
  const pendingByAccount = useRef(new Map<string, Map<string, PendingIssue>>());

  function selectProject(next: Project | null) {
    currentProject.current = next?.id ?? null;
    setProject(next);
  }

  function openProject(next: Project) {
    if (user) requireDemoPermission(demoSession.requireUser(), 'view-project', next.id);
    try { sessionStorage.setItem('punch-list:project:' + (user?.id ?? 'local'), next.id); } catch { /* Storage can be unavailable. */ }
    window.location.hash = 'overview';
    selectProject(next);
  }

  useEffect(() => {
    if (localDemoMode && !user) return;
    let active = true;
    setLoadingProjects(true);
    async function load() {
      if (localDemoMode) {
        const example = await seedExample().catch(() => null);
        if (active && example) setProjects(previous => previous[sampleProject.id] ? previous : {...previous, [sampleProject.id]: example});
      }
      const rows: Project[] = await projectRequest();
      if (!active) return;
      setAvailable(rows);
      let lastId: string | null = null;
      try { lastId = sessionStorage.getItem('punch-list:project:' + (user?.id ?? 'local')); } catch { /* Storage can be unavailable. */ }
      const last = rows.find(row => row.id === lastId);
      const next = last ?? (user ? rows.find(row => row.id === sampleProject.id) : undefined);
      if (!next) return;
      if (readPage() === 'projects') history.replaceState(null, '', '#overview');
      selectProject(next);
    }
    void load().catch(() => { /* Projects provides its own retry and backend errors. */ })
      .finally(() => { if (active) setLoadingProjects(false); });
    return () => { active = false; };
  }, [user]);

  function logout() {
    demoSession.logout();
    selectProject(null);
    setSignedOut(true);
    window.location.hash = 'projects';
  }

  if (localDemoMode && !user) return <DemoLogin signedOut={signedOut} />;
  const demoUser = localDemoMode ? accounts.find(account => account.id === user?.id) : undefined;
  if (!project) return <WorkspaceShell page="projects" projects={available} onSwitchProject={openProject} user={demoUser} onLogout={logout}>
    {loadingProjects ? <LoadingStatus label="Loading projects…" /> : <>
      {demoUser && <p className="session-note">Demo projects last until refresh. Profile changes are saved in this browser.</p>}
      <ProjectsPage projects={available} setProjects={setAvailable} canManage={!demoUser || demoUser.role === 'owner'} onOpen={openProject} />
    </>}
  </WorkspaceShell>;

  const state = projects[project.id] ?? emptyProject;
  const context = (demoUser?.id ?? 'local') + ':' + project.id;
  let pending = pendingByAccount.current.get(context);
  if (!pending) {
    pending = new Map();
    pendingByAccount.current.set(context, pending);
  }
  return <ProjectWorkspace key={context} project={project} demoUser={demoUser} onLogout={logout} onHome={() => selectProject(null)}
    accounts={accounts} projects={available} onSwitchProject={openProject} state={state} pending={pending} isCurrent={() => currentProject.current === project.id}
    update={change => setProjects(previous => ({...previous, [project.id]: change(previous[project.id] ?? emptyProject)}))} />;
}

type HostedWorkspace = {
  user:DemoUser; members:HostedMember[]; changeAvatar:(image?:string)=>Promise<void>;
  createAccount:(data:object)=>Promise<ProjectAccess>;
  manageAccounts?:boolean;
  restoreAccess?:(userId:string,role:string)=>Promise<ProjectAccess>;
  resetPassword?:(userId:string)=>Promise<{email:string;token:string}>;
  command:<T>(operation:string,data:object)=>Promise<T>; refresh:()=>Promise<void>;
  loadPhoto:(id:string,filename:string)=>Promise<File>; error:string;
};

export function ProjectWorkspace({ project, accounts, projects, onSwitchProject, demoUser, onLogout, onHome, state, pending, isCurrent, update, hosted }: {
  project: Project; accounts: readonly DemoUser[]; projects: Project[]; onSwitchProject: (project: Project) => void; demoUser?: DemoUser; onLogout: () => void; onHome: () => void; state: ProjectState;
  hosted?: HostedWorkspace;
  pending: Map<string, PendingIssue>; isCurrent: () => boolean; update: (change: (state: ProjectState) => ProjectState) => void;
}) {
  const [page, setPage] = useState<Page>(readPage);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [filters, setFilters] = useState<ItemFilters>(emptyFilters);
  const [drawingTarget, setDrawingTarget] = useState<DrawingLocation | undefined>();
  const [draftWarning, setDraftWarning] = useState(false);
  const listScroll = useRef(0);
  const {links} = state;
  const items = useMemo(() => demoUser ? reconcileDemoAssignments(state.items, project.id, accounts) : state.items,
    [state.items, project.id, accounts, demoUser]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const user = hosted?.user ?? demoUser;
  const access = user ? {user, projectId: project.id, hosted:Boolean(hosted)} : undefined;
  const contractors = hosted ? hosted.members.flatMap(person => person.id && person.role==='contractor' ? [{id:person.id,name:person.name}] : []) :
    demoUser ? projectContractors(project.id,accounts) : [];
  const approver = hosted ? {id:hosted.user.id,name:'the project owner'} : demoUser ? demoApprover(project.id) : null;
  const canExport = allowControl(access, 'export-report');
  const canCreate = allowControl(access, 'create-item');
  const revision = demoSession.getRevision();

  function setItems(change: SetStateAction<PunchItem[]>) {
    update(previous => ({...previous, items: typeof change === 'function' ? change(previous.items) : change}));
  }

  const actions = createDemoItemActions(demoSession, project.id, () => itemsRef.current, next => {
    itemsRef.current = next;
    setItems(next);
  }, () => projectContractors(project.id, demoDirectory.list()));

  function version(itemId:string) {
    return items.find(item=>item.id===itemId)?.version;
  }
  function hostedChange(action:string,itemId:string,fields:object = {}) {
    return hosted?.command<void>(action,{itemId,version:version(itemId),...fields});
  }

  function allowLeave() {
    return !draftWarning || window.confirm('Leave this drawing? Unsaved issue details will be discarded.');
  }

  useEffect(() => {
    const handleHashChange = () => {
      const next = readPage();
      if (next === page) return;
      if (!allowLeave()) {
        history.replaceState(null, '', '#' + page);
        return;
      }
      setDraftWarning(false);
      if (next === 'projects') onHome();
      else setPage(next);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (draftWarning) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  });

  function openList(filter: ListTarget) {
    setFilters({...emptyFilters, status: filter.status ?? 'All', assignee: filter.assignee ?? ''});
    setSelectedItemId(filter.itemId ?? null);
    listScroll.current = 0;
    window.location.hash = 'punch-list';
  }

  const placement: PlacementSession = {
    pending, links, canCreate,items,contractors,
    stagePhoto:hosted ? (draftId,photo)=>uploadFile('attachment',photo.file,{projectId:project.id,draftId,requestId:photo.id}) : undefined,
    discardPhoto:hosted ? photoId=>api('/api/uploads/'+photoId+'/draft','DELETE') : undefined,
    atomic: hosted ? (draft, sheetId, page, itemId, fields, initial) => hosted.command<Stamp>('place',{
      ...fields, itemId, sheetId, page, initial, stampId:draft.id, typeId:draft.stamp_type_id, x:draft.x_coordinate, y:draft.y_coordinate,
    }) : undefined,
    changed: hosted?.refresh,
    remember(id, link) {
      if (hosted) return hosted.command<void>('link',{stampId:id,itemId:link?.itemId ?? null});
      if (demoUser) requireDemoPermission(demoSession.requireUser(), 'write-stamp', project.id);
      update(previous => {
        const links = {...previous.links};
        if (link) links[id] = link;
        else delete links[id];
        return {...previous, links};
      });
    },
    commit(stamp, itemId, fields) {
      if (!isCurrent() || demoSession.getRevision() !== revision) throw new Error('Workspace changed. Reopen this drawing to finish saving the issue.');
      if (demoUser) {
        const account = demoSession.requireUser();
        requireDemoPermission(account, 'write-stamp', project.id);
        requireDemoPermission(account, 'create-item', project.id);
      }
      update(previous => ({
        items: previous.items.some(item => item.id === itemId) ? previous.items : [...previous.items, createPunchItem(itemId, fields)],
        links: {...previous.links, [stamp.id]: {itemId, sheetId: stamp.sheet_id, page: stamp.page_number, stampId: stamp.id}},
      }));
    },
  };

  return <WorkspaceShell page={page} project={project} projects={projects} onSwitchProject={next => { if (allowLeave()) onSwitchProject(next); }} user={user} onChangeAvatar={hosted?.changeAvatar} onLogout={() => { if (allowLeave()) onLogout(); }} canExport={canExport}>
    {hosted?.error && <p className="error" role="alert">{hosted.error} <button onClick={() => void hosted.refresh().catch(() => {})}>Retry</button></p>}
    <Suspense fallback={<LoadingStatus label="Loading workspace…" />}>
      {page === 'overview' && <ProjectOverview project={project} items={items} role={user?.role}
        contractorId={user?.role === 'contractor' ? (hosted ? user.id : demoActor(user, project.id).id) : undefined}
        canUpload={allowControl(access, 'upload-drawing')} onList={openList} onDrawing={(sheet, placeIssue) => {
          setDrawingTarget(sheet ? {sheetId: sheet.id, page: 1, placeIssue} : undefined);
          window.location.hash = 'drawings';
        }} />}
      {page === 'users' && (hosted && user?.role==='owner' ? <HostedUsers projectName={project.name} members={hosted.members} items={items} command={hosted.command} createAccount={hosted.createAccount} resetPassword={hosted.resetPassword} activeUser={user.id} manageAccounts={hosted.manageAccounts} restoreAccess={hosted.restoreAccess} /> : demoUser?.role === 'owner' ? <ProjectUsers projectId={project.id} items={items} accounts={accounts} onAssign={actions.assign}
        onAssigned={assignee => openList({assignee})} /> : <section className="panel"><h1>Users</h1><p>Access requires a demo owner account.</p><a href="#overview">Back to dashboard</a></section>)}
      {page === 'drawings' && <DrawingsPage projectId={project.id} demoAccess={access} items={items} placement={placement}
        target={drawingTarget} onDraftChange={setDraftWarning} onViewLinkedItem={id => {
          if (allowLeave() && items.some(item => item.id === id)) openList({itemId: id});
        }} />}
      {page === 'reports' && (canExport
        ? <><h1>Reports</h1><ReportPage project={project} items={items} loadItems={hosted ? async () => {
          const snapshot = await api<HostedState>('/api/projects/'+project.id+'/workspace?report=1');
          return snapshot.items.map(item => ({
            ...item,
            drawingReferences:[...new Map(Object.values(snapshot.links)
              .filter(link=>link.itemId===item.id)
              .map(link=>[link.sheetId+':'+link.page,{filename:link.filename ?? 'Saved drawing',page:link.page}])).values()],
            attachments:item.attachments.map(file => ({...file,
              load: () => downloadFile('/api/projects/'+project.id+'/photos/'+file.id,file.filename ?? 'Photo'),
            })),
          }));
        } : undefined} beforeGenerate={demoUser ? () => requireDemoPermission(demoSession.requireUser(), 'export-report', project.id) : undefined} /></>
        : <section className="panel"><h1>Reports</h1><p>Report export is unavailable for contractors.</p><a href="#punch-list">Back to Punch List</a></section>)}
      {page === 'punch-list' && <PunchListPage selectedItemId={selectedItemId} onSelectItem={setSelectedItemId}
        items={items} filters={filters} onFiltersChange={setFilters} listScroll={listScroll} demoAccess={access} contractors={contractors}
        loadPhoto={hosted?.loadPhoto} links={Object.values(links)} onShowDrawing={target => {setDrawingTarget(target); window.location.hash = 'drawings';}}
        workflow={approver && user ? {
          contractors, activeAuthor: hosted ? user : demoActor(user, project.id), approver,
          onAssign: hosted ? (id, assignee) => hostedChange('assign',id,{assignee}) : actions.assign,
          onComment: hosted ? (id,text,commentId,parentId) => hostedChange('comment',id,{text,commentId,parentId}) : actions.comment,
          changeComment:hosted ? (id,comment,text,reason)=>hostedChange(text===null ? 'remove-comment' : 'edit-comment',id,
            {commentId:comment.id,commentVersion:comment.version,text,reason}) : undefined,
          moderation:Boolean(hosted && user.role==='owner'),
          loadActivity:hosted ? id=>api('/api/projects/'+project.id+'/items/'+id+'/activity') : undefined,
          loadHistory:hosted && user.role==='owner' ? (id,commentId)=>api('/api/projects/'+project.id+'/items/'+id+'/comments/'+commentId+'/history') : undefined,
          onApprove: hosted ? id => hostedChange('approve',id) : actions.approve,
          simulated: !hosted,
          canAssign: allowControl(access, 'assign-item'),
          canComment: item => allowControl(access, 'document-item', item),
          canApprove: item => allowControl(access, 'approve-item', item),
        } : undefined}
        onAddItem={fields => { if (hosted) return hostedChange('create',crypto.randomUUID(),fields); if (demoUser) actions.add(fields); else setItems(rows => [...rows, createPunchItem(crypto.randomUUID(), fields)]); }}
        onEditItem={(id, fields) => { if (hosted) return hostedChange('edit',id,fields); if (demoUser) actions.edit(id, fields); else setItems(rows => updatePunchItemFields(rows, id, fields)); }}
        onAttachImage={async (id, file) => { if (hosted) { await uploadFile('attachment',file,{projectId:project.id,itemId:id,version:version(id)}); await hosted.refresh(); return; } if (demoUser) actions.attach(id, file); else setItems(rows => addPunchItemAttachment(rows, id, {id: crypto.randomUUID(), file})); }}
        onRemoveImage={(id, attachment) => { if (hosted) return hostedChange('remove-file',id,{uploadId:attachment}); if (demoUser) actions.removePhoto(id, attachment); else setItems(rows => removePunchItemAttachment(rows, id, attachment)); }}
        onStatusChange={(id, status) => { if (hosted) return hostedChange('status',id,{status}); if (demoUser) actions.status(id, status); else setItems(rows => changePunchItemStatus(rows, id, status)); }} />}
    </Suspense>
  </WorkspaceShell>;
}
