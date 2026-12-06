import { localDemoMode } from './demoMode';

export type DemoRole = 'owner' | 'architect' | 'contractor';
export type DemoUser = Readonly<{
  id: string; email: string; name: string; role: DemoRole;
  contractorKey?: 'doors' | 'electrical' | 'finishes';
}>;

// Public test credentials, deliberately not real authentication or secrets.
export const DEMO_PASSWORD = 'Demo447!';
export const DEMO_ACCOUNTS: readonly DemoUser[] = [
  { id: 'demo-owner', email: 'owner@demo.test', name: 'Sample Admin/Owner (demo)', role: 'owner' },
  { id: 'demo-architect', email: 'architect@demo.test', name: 'Sample Architect/Engineer (demo)', role: 'architect' },
  { id: 'demo-doors', email: 'doors@demo.test', name: 'Sample Doors Contractor (demo)', role: 'contractor', contractorKey: 'doors' },
  { id: 'demo-electrical', email: 'electrical@demo.test', name: 'Sample Electrical Contractor (demo)', role: 'contractor', contractorKey: 'electrical' },
  { id: 'demo-finishes', email: 'finishes@demo.test', name: 'Sample Finishes Contractor (demo)', role: 'contractor', contractorKey: 'finishes' },
];
export const demoRoleLabels: Record<DemoRole, string> = { owner: 'Admin/Owner', architect: 'Architect/Engineer', contractor: 'Contractor' };

export function createDemoSession(enabled: boolean) {
  let user: DemoUser | null = null;
  let revision = 0;
  const listeners = new Set<() => void>();
  function notify() { revision++; listeners.forEach(listener => listener()); }
  return {
    getUser: () => user,
    getRevision: () => revision,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    login(email: string, password: string): DemoUser {
      if (!enabled) throw new Error('Simulated login is available only in local demo mode.');
      const account = DEMO_ACCOUNTS.find(entry => entry.email === email.trim().toLowerCase());
      if (!account || password !== DEMO_PASSWORD) throw new Error('Invalid demo email or password.');
      user = Object.freeze({ ...account });
      notify();
      return user;
    },
    logout() { user = null; notify(); },
    requireUser(): DemoUser {
      if (!enabled || !user) throw new Error('Log in with a demo account first.');
      return user;
    },
  };
}
export type DemoSession = ReturnType<typeof createDemoSession>;
export const demoSession = createDemoSession(localDemoMode);
