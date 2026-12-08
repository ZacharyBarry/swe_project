import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type SetStateAction } from 'react';
import { WorkspaceShell } from './components/WorkspaceShell';
import { ProjectsPage, type Project } from './features/projects/ProjectsPage';
import { localDemoMode } from './features/projects/localDemoProjects';
import { ProjectOverview } from './features/projects/ProjectOverview';
import { DemoLogin } from './features/demo/DemoLogin';
import { demoSession, type DemoUser } from './features/demo/demoAuth';
import { allowControl, demoActor, requireDemoPermission } from './features/demo/demoPermissions';
import { createDemoItemActions } from './features/demo/demoActions';
import { changePunchItemStatus, demoApprover, demoContractors } from './features/punch-list/punchWorkflow';
import { PunchListPage } from './features/punch-list/PunchListPage';
import './features/punch-list/punchList.css';
import { emptyFilters, type ItemFilters } from './features/punch-list/filterPunchItems';
import { addPunchItemAttachment, createPunchItem, removePunchItemAttachment, updatePunchItemFields, type PunchItem } from './features/punch-list/punchItems';
import type { DrawingLocation, ItemLink, PendingIssue, PlacementSession } from './features/drawings/issuePlacement';
import { readPage, type Page } from './navigation';

const DrawingsPage = lazy(() => import('./features/drawings/DrawingsPage').then(module => ({default: module.DrawingsPage})));
const ReportPage = lazy(() => import('./features/punch-list/ReportPage').then(module => ({default: module.ReportPage})));
const emptyProject: ProjectState = {items: [], links: {}};
type ProjectState = {items: PunchItem[]; links: Record<string, ItemLink>};

export function App() {
  const [project, setProject] = useState<Project | null>(null);
  const [projects, setProjects] = useState<Record<string, ProjectState>>({});
  const [signedOut, setSignedOut] = useState(false);
  const user = useSyncExternalStore(demoSession.subscribe, demoSession.getUser, demoSession.getUser);
  const currentProject = useRef<string | null>(null);
  const pendingByAccount = useRef(new Map<string, Map<string, PendingIssue>>());

  function selectProject(next: Project | null) {
    currentProject.current = next?.id ?? null;
    setProject(next);
  }

  function logout() {
    demoSession.logout();
    selectProject(null);
    setSignedOut(true);
    window.location.hash = 'projects';
  }

  if (localDemoMode && !user) return <DemoLogin signedOut={signedOut} />;
  const demoUser = localDemoMode ? user ?? undefined : undefined;
  if (!project) return <WorkspaceShell page="projects" user={demoUser} onLogout={logout}>
    {demoUser && <p className="session-note">Demo workspace · Changes last until this tab refreshes.</p>}
    <ProjectsPage canManage={!demoUser || demoUser.role === 'owner'} onOpen={next => {
      if (demoUser) requireDemoPermission(demoSession.requireUser(), 'view-project', next.id);
      window.location.hash = 'overview';
      selectProject(next);
    }} />
  </WorkspaceShell>;

  const state = projects[project.id] ?? emptyProject;
  const context = (demoUser?.id ?? 'local') + ':' + project.id;
  let pending = pendingByAccount.current.get(context);
  if (!pending) {
    pending = new Map();
    pendingByAccount.current.set(context, pending);
  }
  return <ProjectWorkspace key={context} project={project} demoUser={demoUser} onLogout={logout} onHome={() => selectProject(null)}
    state={state} pending={pending} isCurrent={() => currentProject.current === project.id}
    update={change => setProjects(previous => ({...previous, [project.id]: change(previous[project.id] ?? emptyProject)}))} />;
}

function ProjectWorkspace({ project, demoUser, onLogout, onHome, state, pending, isCurrent, update }: {
  project: Project; demoUser?: DemoUser; onLogout: () => void; onHome: () => void; state: ProjectState;
  pending: Map<string, PendingIssue>; isCurrent: () => boolean; update: (change: (state: ProjectState) => ProjectState) => void;
}) {
  const [page, setPage] = useState<Page>(readPage);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [filters, setFilters] = useState<ItemFilters>(emptyFilters);
  const [drawingTarget, setDrawingTarget] = useState<DrawingLocation | undefined>();
  const [draftWarning, setDraftWarning] = useState(false);
  const listScroll = useRef(0);
  const {items, links} = state;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const access = demoUser ? {user: demoUser, projectId: project.id} : undefined;
  const contractors = useMemo(() => demoUser ? demoContractors(project.id) : [], [demoUser, project.id]);
  const approver = useMemo(() => demoUser ? demoApprover(project.id) : null, [demoUser, project.id]);
  const canExport = allowControl(access, 'export-report');
  const canCreate = allowControl(access, 'create-item');
  const revision = demoSession.getRevision();

  function setItems(change: SetStateAction<PunchItem[]>) {
    update(previous => ({...previous, items: typeof change === 'function' ? change(previous.items) : change}));
  }

  const actions = createDemoItemActions(demoSession, project.id, () => itemsRef.current, next => {
    itemsRef.current = next;
    setItems(next);
  });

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

  function openList(filter: {status?: ItemFilters['status']; assignee?: string; itemId?: string}) {
    setFilters({...emptyFilters, status: filter.status ?? 'All', assignee: filter.assignee ?? ''});
    setSelectedItemId(filter.itemId ?? null);
    listScroll.current = 0;
    window.location.hash = 'punch-list';
  }

  const placement: PlacementSession = {
    pending, links, canCreate,
    remember(id, link) {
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

  return <WorkspaceShell page={page} name={project.name} user={demoUser} onLogout={() => { if (allowLeave()) onLogout(); }} canExport={canExport}>
    <Suspense fallback={<p role="status">Loading workspace…</p>}>
      {page === 'overview' && <ProjectOverview items={items} contractorId={demoUser?.role === 'contractor' ? demoActor(demoUser, project.id).id : undefined} canReview={Boolean(demoUser) && canExport} onList={openList} />}
      {page === 'drawings' && <DrawingsPage projectId={project.id} demoAccess={access} items={items} placement={placement}
        target={drawingTarget} onDraftChange={setDraftWarning} onViewLinkedItem={id => {
          if (allowLeave() && items.some(item => item.id === id)) openList({itemId: id});
        }} />}
      {page === 'reports' && (canExport
        ? <><h1>Reports</h1><ReportPage project={project} items={items} beforeGenerate={demoUser ? () => requireDemoPermission(demoSession.requireUser(), 'export-report', project.id) : undefined} /></>
        : <section className="panel"><h1>Reports</h1><p>Report export is unavailable for contractors.</p><a href="#punch-list">Back to Punch List</a></section>)}
      {page === 'punch-list' && <PunchListPage selectedItemId={selectedItemId} onSelectItem={setSelectedItemId}
        items={items} filters={filters} onFiltersChange={setFilters} listScroll={listScroll} demoAccess={access} contractors={contractors}
        links={Object.values(links)} onShowDrawing={target => {setDrawingTarget(target); window.location.hash = 'drawings';}}
        workflow={approver && demoUser ? {
          contractors, activeAuthor: demoActor(demoUser, project.id), approver,
          onAssign: actions.assign, onComment: actions.comment, onApprove: actions.approve,
          canAssign: allowControl(access, 'assign-item'),
          canComment: item => allowControl(access, 'document-item', item),
          canApprove: item => allowControl(access, 'approve-item', item),
        } : undefined}
        onAddItem={fields => { if (demoUser) actions.add(fields); else setItems(rows => [...rows, createPunchItem(crypto.randomUUID(), fields)]); }}
        onEditItem={(id, fields) => { if (demoUser) actions.edit(id, fields); else setItems(rows => updatePunchItemFields(rows, id, fields)); }}
        onAttachImage={(id, file) => { if (demoUser) actions.attach(id, file); else setItems(rows => addPunchItemAttachment(rows, id, {id: crypto.randomUUID(), file})); }}
        onRemoveImage={(id, attachment) => { if (demoUser) actions.removePhoto(id, attachment); else setItems(rows => removePunchItemAttachment(rows, id, attachment)); }}
        onStatusChange={(id, status) => { if (demoUser) actions.status(id, status); else setItems(rows => changePunchItemStatus(rows, id, status)); }} />}
    </Suspense>
  </WorkspaceShell>;
}
