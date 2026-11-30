export type LocalProject = { id: string; name: string };

export function isLocalDemoEnabled(dev: boolean, flag: unknown, hostname: string): boolean {
  return dev && flag === 'true' && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname);
}

// Explicit opt-in, never an automatic response to an API/storage error. Vite
// replaces DEV with false in production builds, regardless of the demo flag.
export const localDemoMode = isLocalDemoEnabled(
  import.meta.env?.DEV === true,
  import.meta.env?.VITE_LOCAL_DEMO,
  typeof window === 'undefined' ? '' : window.location.hostname,
);

export function createLocalProjectStore() {
  const projects = new Map<string, LocalProject>();
  return {
    async request(path = '', method = 'GET', name?: string) {
      if (method === 'GET' && path === '') return [...projects.values()].map(project => ({ ...project }));
      if ((method === 'POST' && path === '') || (method === 'PATCH' && path.startsWith('/'))) {
        const trimmed = name?.trim() ?? '';
        if (!trimmed || trimmed.length > 100) throw new Error('Enter a project name of 1 to 100 characters.');
        const id = method === 'POST' ? `local-demo-${crypto.randomUUID()}` : path.slice(1);
        if (method === 'PATCH' && !projects.has(id)) throw new Error('Temporary project not found.');
        const project = { id, name: trimmed };
        projects.set(id, project);
        return { ...project };
      }
      if (method === 'DELETE' && path.startsWith('/')) {
        if (!projects.delete(path.slice(1))) throw new Error('Temporary project not found.');
        return null;
      }
      throw new Error('Unsupported temporary project operation.');
    },
  };
}

// Module lifetime keeps projects when returning from a workspace. A browser
// refresh discards them. No localStorage, Supabase calls, or real project IDs.
export const localProjects = createLocalProjectStore();
