import type { DemoUser } from './demoAuth';
import type { PunchItem } from '../punch-list/punchItems';

type Profile = { name?: string; avatar?: string; removed?: boolean };
const storageKey = 'punch-list:demo-directory:v1';

export function createDemoDirectory(defaults: readonly DemoUser[], storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  let profiles: Record<string, Profile> = {};
  try {
    const saved = JSON.parse(storage?.getItem(storageKey) ?? '{}');
    for (const account of defaults) {
      const entry = saved?.[account.id];
      if (!entry || typeof entry !== 'object') continue;
      profiles[account.id] = {
        name: typeof entry.name === 'string' ? entry.name : undefined,
        avatar: typeof entry.avatar === 'string' && entry.avatar.startsWith('data:image/webp;base64,') ? entry.avatar : undefined,
        removed: account.role !== 'owner' && entry.removed === true,
      };
    }
  } catch { /* Fall back to the public roster. */ }

  const listeners = new Set<() => void>();
  const list = () => defaults.flatMap(account => {
    const profile = profiles[account.id];
    return profile?.removed ? [] : [{...account, name: profile?.name ?? account.name, avatar: profile?.avatar}];
  });
  let accounts = list();

  function commit(id: string, patch: Profile) {
    const next = {...profiles, [id]: {...profiles[id], ...patch}};
    try { storage?.setItem(storageKey, JSON.stringify(next)); }
    catch { throw new Error('Could not save changes in this browser. Check browser storage.'); }
    profiles = next;
    accounts = list();
    listeners.forEach(listener => listener());
  }

  function requireAccount(id: string) {
    const account = accounts.find(user => user.id === id);
    if (!account) throw new Error('This demo account is unavailable.');
    return account;
  }

  return {
    list: () => accounts,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    rename(actor: DemoUser, id: string, value: string) {
      if (actor.role !== 'owner') throw new Error('Only the demo owner can edit users.');
      requireAccount(id);
      const name = value.trim();
      if (!name || name.length > 100) throw new Error('Enter a name between 1 and 100 characters.');
      commit(id, {name});
    },
    remove(actor: DemoUser, id: string) {
      if (actor.role !== 'owner') throw new Error('Only the demo owner can delete users.');
      if (requireAccount(id).role === 'owner') throw new Error('The demo owner account must remain available.');
      commit(id, {removed: true, name: undefined, avatar: undefined});
    },
    setAvatar(actor: DemoUser, avatar?: string) {
      requireAccount(actor.id);
      if (avatar && (!avatar.startsWith('data:image/webp;base64,') || avatar.length > 160_000)) {
        throw new Error('Could not save this photo. Choose another image.');
      }
      commit(actor.id, {avatar});
    },
  };
}

export function projectContractors(projectId: string, accounts: readonly DemoUser[]) {
  if (!projectId.startsWith('local-demo-')) return [];
  return accounts.flatMap(user => user.contractorKey ? [{id: projectId + ':' + user.contractorKey, name: user.name}] : []);
}

export function reconcileDemoAssignments(items: PunchItem[], projectId: string, accounts: readonly DemoUser[]): PunchItem[] {
  const contractors = new Map(projectContractors(projectId, accounts).map(person => [person.id, person]));
  return items.map(item => {
    if (!item.assignee) return item;
    const person = contractors.get(item.assignee.id) ?? null;
    return person?.name === item.assignee.name ? item : {...item, assignee: person};
  });
}
