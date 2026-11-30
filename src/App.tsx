import { ProjectsPage, type Project } from './features/projects/ProjectsPage';
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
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
  if (!project) return <div className="app"><Sidebar currentPage="projects" /><div className="workspace"><main><h1>Projects</h1><p>Create a project or open an existing workspace.</p><ProjectsPage onOpen={value => { window.location.hash = 'overview'; setProject(value); }} /></main></div></div>;
  return <ProjectWorkspace key={project.id} project={project} onHome={() => setProject(null)} punchItems={itemsByProject[project.id] || []} setPunchItems={update => setItemsByProject(previous => ({ ...previous, [project.id]: typeof update === 'function' ? update(previous[project.id] || []) : update }))} />;
}
function ProjectWorkspace({ project, onHome, punchItems, setPunchItems }: { project: Project; onHome: () => void; punchItems: PunchItem[]; setPunchItems: Dispatch<SetStateAction<PunchItem[]>> }) {
  const [page, setPage] = useState<Page>(readPage);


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
    setPunchItems((items) =>
      items.map((item) => (item.id === id ? { ...item, status } : item))
    );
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
          <div className="page-heading">
            <div>
              <h1>{selected.title}</h1>
              <p>
                {page === 'overview'
                  ? 'Project information and available tools.'
                  : page === 'drawings'
                    ? 'Open a PDF drawing from your computer.'
                    : 'Track issues in this browser session.'}
              </p>
            </div>
          </div>
          {page === 'overview' ? (
            <ProjectOverview name={project.name} />
          ) : page === 'drawings' ? (
            <DrawingsPage projectId={project.id} />
          ) : (
            <PunchListPage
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
