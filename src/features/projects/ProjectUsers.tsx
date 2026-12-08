import { DEMO_ACCOUNTS, demoRoleLabels } from '../demo/demoAuth';
import { demoActor } from '../demo/demoPermissions';
import { accountName, Avatar } from '../../components/WorkspaceShell';
import type { PunchItem } from '../punch-list/punchItems';

export function ProjectUsers({ projectId, items, onAssigned }: {projectId: string; items: PunchItem[]; onAssigned: (id: string) => void}) {
  return <section>
    <div className="section-head"><h1>Users</h1></div>
    <p className="muted">Demo accounts and their assignments in this project.</p>
    <ul className="rows panel users-list">{DEMO_ACCOUNTS.map(user => {
      const id = demoActor(user, projectId).id;
      const count = items.filter(item => item.assignee?.id === id).length;
      return <li key={user.id}>
        <Avatar user={user} />
        <div><strong>{accountName(user)}</strong><small>{user.email}</small></div>
        <span className="user-role">{demoRoleLabels[user.role]}</span>
        <button onClick={() => onAssigned(id)} aria-label={count + ' assigned to ' + accountName(user)}>{count} assigned</button>
      </li>;
    })}</ul>
  </section>;
}
