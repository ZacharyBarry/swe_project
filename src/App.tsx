import { ProjectsPage, type Project } from './features/projects/ProjectsPage';
import { LocalDemoBanner } from './features/projects/LocalDemoBanner';
import { localDemoMode } from './features/projects/localDemoProjects';
import { ReportPage } from './features/punch-list/ReportPage';
import { selectProjectItems } from './features/punch-list/projectReportData';
import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { addPunchComment, assignPunchItem, changePunchItemStatus, demoApprover, demoCommentAuthors, demoContractors, simulateCompletionApproval } from './features/punch-list/punchWorkflow';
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
  if (!project) return <div className="app"><Sidebar currentPage="projects" /><div className="workspace"><main><LocalDemoBanner /><h1>Projects</h1><p>Create a project or open an existing workspace.</p><ProjectsPage onOpen={value => { window.location.hash = 'overview'; setProject(value); }} /></main></div></div>;
  return <ProjectWorkspace key={project.id} project={project} onHome={() => setProject(null)} punchItems={selectProjectItems(project.id, itemsByProject)} setPunchItems={update => setItemsByProject(previous => ({ ...previous, [project.id]: typeof update === 'function' ? update(previous[project.id] || []) : update }))} />;
}
function ProjectWorkspace({ project, onHome, punchItems, setPunchItems }: { project: Project; onHome: () => void; punchItems: PunchItem[]; setPunchItems: Dispatch<SetStateAction<PunchItem[]>> }) {
  const [page, setPage] = useState<Page>(readPage);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const contractors = useMemo(() => localDemoMode ? demoContractors(project.id) : [], [project.id]);
  const commentAuthors = useMemo(() => localDemoMode ? demoCommentAuthors(project.id) : [], [project.id]);
  const approver = useMemo(() => localDemoMode ? demoApprover(project.id) : null, [project.id]);

  function viewLinkedItem(itemId: string) {
    if (!punchItems.some(item => item.id === itemId)) return;
    setSelectedItemId(itemId);
    window.location.hash = 'punch-list';
  }


  function addPunchItem(fields: PunchItemFields) {
    setPunchItems((items) => [
      ...items,
      createPunchItem(crypto.randomUUID(), fields),
    ]);
  }

  function editPunchItem(id: string, fields: PunchItemFields) {
    setPunchItems((items) => updatePunchItemFields(items, id, fields));
  }

  function attachImage(id: string, file: File) {
    setPunchItems((items) =>
      addPunchItemAttachment(items, id, { id: crypto.randomUUID(), file })
    );
  }

  function removeImage(id: string, attachmentId: string) {
    setPunchItems((items) => removePunchItemAttachment(items, id, attachmentId));
  }

  function updatePunchItemStatus(id: string, status: PunchItemStatus) {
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
      <Sidebar currentPage={page} projectName={project.name} />
      <div className="workspace">
        <header className="topbar">
          <span>
            <a href="#projects">Projects</a> <span className="slash">/</span> {project.name}
          </span>
          <span className="prototype-label">Project workspace</span>
        </header>
        <main id="main" tabIndex={-1}>
          <LocalDemoBanner />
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
            <DrawingsPage projectId={project.id} itemScope={localDemoMode ? { projectId: project.id, items: punchItems } : undefined} onViewLinkedItem={viewLinkedItem} />
          ) : page === 'reports' ? (
            <ReportPage project={project} items={punchItems} />
          ) : (
            <PunchListPage
              selectedItemId={selectedItemId}
              onSelectItem={setSelectedItemId}
              workflow={localDemoMode && approver ? {
                contractors,
                onAssign: (id, contractorId) => setPunchItems(assignPunchItem(punchItems, id, contractorId, contractors)),
                commentAuthors,
                onComment: (id, text, authorId) => setPunchItems(addPunchComment(punchItems, id, text, authorId, commentAuthors)),
                approver,
                onApprove: id => setPunchItems(simulateCompletionApproval(punchItems, id, approver)),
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
