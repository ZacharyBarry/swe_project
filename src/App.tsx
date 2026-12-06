import { ProjectsPage, type Project } from './features/projects/ProjectsPage';
import { LocalDemoBanner } from './features/projects/LocalDemoBanner';
import { localDemoMode } from './features/projects/localDemoProjects';
import { ReportPage } from './features/punch-list/ReportPage';
import { selectProjectItems } from './features/punch-list/projectReportData';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import { changePunchItemStatus, demoApprover, demoContractors } from './features/punch-list/punchWorkflow';
import { DemoLogin, DemoUserBar } from './features/demo/DemoLogin';
import { demoSession, type DemoUser } from './features/demo/demoAuth';
import { allowControl, demoActor, requireDemoPermission, type DemoAccess } from './features/demo/demoPermissions';
import { createDemoItemActions } from './features/demo/demoActions';
import { ProjectOverview } from './features/projects/ProjectOverview';
import { Sidebar } from './components/Sidebar';
import { pages, readPage, type Page } from './navigation';
import { DrawingsPage } from './features/drawings/DrawingsPage';
import {
  PunchListPage,
} from './features/punch-list/PunchListPage';
import {
  addPunchItemAttachment,
  createPunchItem,
  removePunchItemAttachment,
  updatePunchItemFields,
  type PunchItem,
  type PunchItemFields,
  type PunchItemStatus,
} from './features/punch-list/punchItems';

export function App() {
  const [itemsByProject, setItemsByProject] = useState<Record<string, PunchItem[]>>({});
  const [project, setProject] = useState<Project | null>(null);
  const user = useSyncExternalStore(demoSession.subscribe, demoSession.getUser, demoSession.getUser);
  function logout() {
    demoSession.logout();
    setProject(null);
    window.location.hash = 'projects';
  }
  // The data-owning App stays mounted on logout. Only its workspace/login UI
  // changes, so projects, files, links, and punch items survive account switches.
  if (localDemoMode && !user) return <main><LocalDemoBanner /><DemoLogin /></main>;
  const demoUser = localDemoMode && user ? user : undefined;
  if (!project) return <div className="app"><Sidebar currentPage="projects" /><div className="workspace"><main><LocalDemoBanner />{demoUser && <DemoUserBar user={demoUser} onLogout={logout} />}<h1>Projects</h1><p>Create a project or open an existing workspace.</p><ProjectsPage canManage={!demoUser || demoUser.role === 'owner'} onOpen={value => { if (localDemoMode) requireDemoPermission(demoSession.requireUser(), 'view-project', value.id); window.location.hash = 'overview'; setProject(value); }} /></main></div></div>;
  return <ProjectWorkspace key={`${project.id}:${demoUser?.id ?? 'api'}`} project={project} demoUser={demoUser} onLogout={logout} onHome={() => setProject(null)} punchItems={selectProjectItems(project.id, itemsByProject)} setPunchItems={update => setItemsByProject(previous => ({ ...previous, [project.id]: typeof update === 'function' ? update(previous[project.id] || []) : update }))} />;
}
function ProjectWorkspace({ project, demoUser, onLogout, onHome, punchItems, setPunchItems }: { project: Project; demoUser?: DemoUser; onLogout: () => void; onHome: () => void; punchItems: PunchItem[]; setPunchItems: Dispatch<SetStateAction<PunchItem[]>> }) {
  const [page, setPage] = useState<Page>(readPage);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const contractors = useMemo(() => localDemoMode ? demoContractors(project.id) : [], [project.id]);
  const approver = useMemo(() => localDemoMode ? demoApprover(project.id) : null, [project.id]);
  const demoAccess: DemoAccess | undefined = demoUser ? { user: demoUser, projectId: project.id } : undefined;
  const itemsRef = useRef(punchItems);
  itemsRef.current = punchItems;
  const demoActions = useMemo(() => createDemoItemActions(demoSession, project.id, () => itemsRef.current, next => {
    itemsRef.current = next;
    setPunchItems(next);
  }), [project.id, setPunchItems]);
  const canExport = allowControl(demoAccess, 'export-report');

  function viewLinkedItem(itemId: string) {
    if (!punchItems.some(item => item.id === itemId)) return;
    setSelectedItemId(itemId);
    window.location.hash = 'punch-list';
  }


  function addPunchItem(fields: PunchItemFields) {
    if (localDemoMode) { demoActions.add(fields); return; }
    setPunchItems((items) => [
      ...items,
      createPunchItem(crypto.randomUUID(), fields),
    ]);
  }

  function editPunchItem(id: string, fields: PunchItemFields) {
    if (localDemoMode) { demoActions.edit(id, fields); return; }
    setPunchItems((items) => updatePunchItemFields(items, id, fields));
  }

  function attachImage(id: string, file: File) {
    if (localDemoMode) { demoActions.attach(id, file); return; }
    setPunchItems((items) =>
      addPunchItemAttachment(items, id, { id: crypto.randomUUID(), file })
    );
  }

  function removeImage(id: string, attachmentId: string) {
    if (localDemoMode) { demoActions.removePhoto(id, attachmentId); return; }
    setPunchItems((items) => removePunchItemAttachment(items, id, attachmentId));
  }

  function updatePunchItemStatus(id: string, status: PunchItemStatus) {
    if (localDemoMode) { demoActions.status(id, status); return; }
    setPunchItems(changePunchItemStatus(punchItems, id, status));
  }

  useEffect(() => {
    const update = () => setPage(readPage());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  const selected = pages.find((entry) => entry.id === page)!;
  useEffect(() => { if (page === 'projects') onHome(); }, [page, onHome]);

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Sidebar currentPage={page} projectName={project.name} canExportReports={canExport} />
      <div className="workspace">
        <header className="topbar">
          <span>
            <a href="#projects">Projects</a> <span className="slash">/</span> {project.name}
          </span>
          <span className="prototype-label">Project workspace</span>
        </header>
        <main id="main" tabIndex={-1}>
          <LocalDemoBanner />
          {demoUser && <DemoUserBar user={demoUser} onLogout={onLogout} />}
          <div className="page-heading">
            <div>
              <h1>{selected.title}</h1>
              <p>
                {page === 'overview'
                  ? 'Project information and available tools.'
                  : page === 'drawings'
                    ? 'Open a PDF drawing from your computer.'
                    : page === 'reports'
                      ? 'Generate a downloadable punch-list report for the current project.'
                    : 'Track issues in this browser session.'}
              </p>
            </div>
          </div>
          {page === 'overview' ? (
            <ProjectOverview name={project.name} temporary={localDemoMode} />
          ) : page === 'drawings' ? (
            <DrawingsPage projectId={project.id} demoAccess={demoAccess} itemScope={localDemoMode ? { projectId: project.id, items: punchItems } : undefined} onViewLinkedItem={viewLinkedItem} />
          ) : page === 'reports' ? (
            canExport ? <ReportPage project={project} items={punchItems} beforeGenerate={localDemoMode ? () => requireDemoPermission(demoSession.requireUser(), 'export-report', project.id) : undefined} />
              : <section role="alert"><h2>Report export is unavailable for Contractors</h2><a href="#punch-list">Return to Punch List</a></section>
          ) : (
            <PunchListPage
              selectedItemId={selectedItemId}
              onSelectItem={setSelectedItemId}
              demoAccess={demoAccess}
              workflow={localDemoMode && approver && demoUser ? {
                contractors,
                onAssign: demoActions.assign,
                activeAuthor: demoActor(demoUser, project.id),
                onComment: demoActions.comment,
                approver,
                onApprove: demoActions.approve,
                canAssign: allowControl(demoAccess, 'assign-item'),
                canComment: (item: PunchItem) => allowControl(demoAccess, 'document-item', item),
                canApprove: (item: PunchItem) => allowControl(demoAccess, 'approve-item', item),
              } : undefined}
              items={punchItems}
              onAddItem={addPunchItem}
              onEditItem={editPunchItem}
              onAttachImage={attachImage}
              onRemoveImage={removeImage}
              onStatusChange={updatePunchItemStatus}
            />
          )}
          <footer>
            Architectural Punch List <span>CMSC 447 · Group 5</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
