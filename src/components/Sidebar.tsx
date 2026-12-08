import { pages, type Page } from '../navigation';

type SidebarProps = { currentPage: Page; projectName?: string; canExportReports?: boolean };

export function Sidebar({ currentPage, projectName, canExportReports = true }: SidebarProps) {
  return (
    <aside className="sidebar">
      <a className="brand" href="#projects">
        <span>
          Punch List<small>Project workspace</small>
        </span>
      </a>
      <div className="sidebar-label">CURRENT PROJECT</div>
      <div className="project-switch">

        <div>
          {projectName || 'All projects'}
        </div>
      </div>
      <nav aria-label="Project navigation">
        {pages.filter(page => (projectName || page.id === 'projects') && (page.id !== 'reports' || canExportReports)).map((page) => (
          <a
            key={page.id}
            href={'#' + page.id}
            className={currentPage === page.id ? 'active' : ''}
            aria-current={currentPage === page.id ? 'page' : undefined}
          >
            {page.title}
          </a>
        ))}
      </nav>
      <div className="sidebar-bottom">
        Version 0.1
      </div>
    </aside>
  );
}
