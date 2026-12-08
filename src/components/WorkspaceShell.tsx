import type { ReactNode } from 'react';
import { demoRoleLabels, type DemoUser } from '../features/demo/demoAuth';
import { pages, type Page } from '../navigation';

export function Brand() {
  return <div className="brand-lockup"><img src="/brand/umbc-logo.png" alt="UMBC" /><span>Punch List</span></div>;
}

export function WorkspaceShell({ page, name, user, onLogout, canExport, children }: {
  page: Page; name?: string; user?: DemoUser; onLogout: () => void; canExport?: boolean; children: ReactNode;
}) {
  return <>
    <a className="skip-link" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
    <header className="masthead"><div className="masthead-inner">
      <Brand />
      {user ? <div className="account">
        <details className="menu"><summary><strong>{user.name.replace(/ \(demo\)$/, '')}</strong><small>{demoRoleLabels[user.role]} · Demo</small></summary><div className="menu-panel">{user.email}</div></details>
        <button type="button" onClick={onLogout}>Log out</button>
      </div> : <span className="local-label">Local workspace</span>}
    </div></header>
    <div className="workspace-nav"><nav aria-label="Project navigation">
      {pages.filter(entry => (!name ? entry.id === 'projects' : entry.id !== 'reports' || canExport)).map(entry =>
        <a key={entry.id} href={'#' + entry.id} aria-current={page === entry.id ? 'page' : undefined}>{entry.title}</a>)}
    </nav></div>
    <main className="workspace-main" id="main" tabIndex={-1}>
      {name && <p className="project-context">{name}</p>}
      {children}
    </main>
  </>;
}
