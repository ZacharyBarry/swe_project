import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { demoDirectory, demoRoleLabels, demoSession, type DemoUser } from '../demo/demoAuth';
import { demoActor } from '../demo/demoPermissions';
import { accountName, Avatar } from '../../components/Avatar';
import type { PunchItem } from '../punch-list/punchItems';

type UserAction = 'assign' | 'edit' | 'delete';

export function ProjectUsers({ projectId, items, accounts, onAssigned, onAssign }: {
  projectId: string; items: PunchItem[]; accounts: readonly DemoUser[];
  onAssigned: (id: string) => void; onAssign: (itemId: string, contractorId: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<{user: DemoUser; action: UserAction}>();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const unassigned = items.filter(item => !item.assignee && item.status !== 'Completed');

  useLayoutEffect(() => { if (editing) dialog.current?.showModal(); }, [editing]);

  function open(user: DemoUser, action: UserAction) {
    setEditing({user, action});
    setValue(action === 'edit' ? accountName(user) : '');
    setError(''); setMessage('');
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    try {
      const actor = demoSession.requireUser();
      if (actor.role !== 'owner') throw new Error('Only the demo owner can manage users.');
      const {user, action} = editing;
      if (action === 'edit') {
        demoDirectory.rename(actor, user.id, value);
        setMessage('Name saved.');
      } else if (action === 'delete') {
        demoDirectory.remove(actor, user.id);
        setMessage(accountName(user) + ' was deleted. Any assigned items are now unassigned.');
      } else {
        const item = unassigned.find(item => item.id === value);
        if (!item) throw new Error('Choose an unassigned item from this project.');
        onAssign(item.id, demoActor(user, projectId).id);
        setMessage(item.title + ' assigned to ' + accountName(user) + '.');
      }
      dialog.current?.close();
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not save changes.'); }
  }

  return <section>
    <div className="section-head"><h1>Users</h1></div>
    <p className="muted">Manage demo accounts and assign work in this project.</p>
    <p role="status" className="muted">{message}</p>
    <ul className="rows panel users-list">{accounts.map(user => {
      const id = demoActor(user, projectId).id;
      const count = items.filter(item => item.assignee?.id === id).length;
      return <li className="managed-user" key={user.id}>
        <Avatar user={user} />
        <div><strong>{accountName(user)}</strong><small>{user.email}</small></div>
        <span className="user-role">{demoRoleLabels[user.role]}</span>
        <div className="actions user-actions">
          <button type="button" onClick={() => onAssigned(id)} aria-label={count + ' assigned to ' + accountName(user)}>{count} assigned</button>
          {user.contractorKey && <button type="button" className="primary" onClick={() => open(user, 'assign')}
            aria-label={'Assign work to ' + accountName(user)}>Assign work</button>}
          <details className="menu">
            <summary aria-label={'Manage ' + accountName(user)}>Manage</summary>
            <div className="menu-panel">
              <button type="button" onClick={event => {
                event.currentTarget.closest('details')?.removeAttribute('open');
                open(user, 'edit');
              }}>Edit name</button>
              {user.role !== 'owner' && <button type="button" className="danger" onClick={event => {
                event.currentTarget.closest('details')?.removeAttribute('open');
                open(user, 'delete');
              }}>Delete user</button>}
            </div>
          </details>
        </div>
      </li>;
    })}</ul>

    <dialog ref={dialog} aria-labelledby="user-action-title" onClose={() => setEditing(undefined)}>
      {editing && <form className="stack" onSubmit={apply}>
        <h2 id="user-action-title">{editing.action === 'assign' ? 'Assign work to ' + accountName(editing.user) :
          editing.action === 'edit' ? 'Edit name' : 'Delete ' + accountName(editing.user) + '?'}</h2>
        {editing.action === 'edit' && <label>Name
          <input value={value} onChange={event => setValue(event.target.value)} required maxLength={100} autoFocus />
        </label>}
        {editing.action === 'assign' && (unassigned.length ? <label>Unassigned item
          <select value={value} onChange={event => setValue(event.target.value)} required autoFocus>
            <option value="" disabled>Choose an item</option>
            {unassigned.map(item => <option key={item.id} value={item.id}>
              {item.title}{item.roomLocation ? ' · ' + item.roomLocation : ''}
            </option>)}
          </select>
        </label> : <p>There are no unassigned active items in this project.</p>)}
        {editing.action === 'delete' && <p>This removes the demo account in this browser and returns its assigned items to Unassigned in every demo project.</p>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="actions">
          <button type="button" onClick={() => dialog.current?.close()} autoFocus={editing.action === 'delete'}>Cancel</button>
          {editing.action === 'delete' ? <button className="danger" type="submit">Delete user</button> :
            <button className="primary" type="submit" disabled={!value.trim()}>{editing.action === 'edit' ? 'Save name' : 'Assign item'}</button>}
        </div>
      </form>}
    </dialog>
  </section>;
}
