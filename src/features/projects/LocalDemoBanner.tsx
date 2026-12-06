import { localDemoMode } from './localDemoProjects';

export function LocalDemoBanner() {
  if (!localDemoMode) return null;
  return <aside className="local-demo-banner" aria-label="Local development demo">
    <strong>Local demo mode - temporary data</strong>
    <p>Projects, drawings, stamps, punch-list items, and photos exist only in this browser session and are lost on refresh.
      Nothing is saved to Supabase. Stamps are temporary overlays; the original PDF is unchanged.</p>
    <p>Login and role restrictions are simulated for testing. Public demo accounts share projects; the browser checks roles and assignments, not a secure backend.</p>
  </aside>;
}
