import { useRef, useState, type FormEvent } from 'react';
import type { HostedMember } from '../../hostedApi';
import type { PunchItem } from '../punch-list/punchItems';

export function HostedUsers({members,items,command,createAccount}:{
  members:HostedMember[]; items:PunchItem[]; command:(action:string,data:object)=>Promise<unknown>;
  createAccount:(data:object)=>Promise<void>;
}) {
  const accountDialog=useRef<HTMLDialogElement>(null);
  const [accountError,setAccountError]=useState('');
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [choices,setChoices]=useState<Record<string,string>>({});
  const available=items.filter(item=>!item.assignee && item.status!=='Completed');

  async function perform(action:string,data:object,message:string) {
    setBusy(true); setError(''); setMessage('');
    try { await command(action,data); setMessage(message); return true; }
    catch(problem) { setError(problem instanceof Error ? problem.message : 'Could not save user changes.'); return false; }
    finally { setBusy(false); }
  }
  async function grant(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=event.currentTarget;
    const data=Object.fromEntries(new FormData(form));
    if (await perform('grant',data,'Project access granted.')) form.reset();
  }

  async function provision(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form=event.currentTarget;
    setBusy(true); setAccountError(''); setMessage('');
    try {
      await createAccount(Object.fromEntries(new FormData(form)));
      form.reset();
      accountDialog.current?.close();
      setMessage('Account created and project access granted.');
    } catch(problem) {
      setAccountError(problem instanceof Error ? problem.message : 'Could not create account.');
    } finally { setBusy(false); }
  }

  return <section className="stack">
    <div className="section-head">
      <h1>Users</h1>
      <button type="button" className="primary" onClick={()=>{setAccountError(''); accountDialog.current?.showModal();}}>Create account</button>
    </div>
    <dialog ref={accountDialog} aria-labelledby="create-account-heading"
      onCancel={event=>{ if (busy) event.preventDefault(); }}
      onClose={()=>accountDialog.current?.querySelector('form')?.reset()}>
      <form className="stack" onSubmit={provision}>
        <h2 id="create-account-heading">Create account</h2>
        <label>Email<input name="email" type="email" autoComplete="off" required maxLength={254} disabled={busy} autoFocus /></label>
        <label>Initial password<input name="password" type="password" autoComplete="new-password" required minLength={12} disabled={busy} /></label>
        <label>Project role<select name="role" defaultValue="contractor" disabled={busy}>
          <option value="contractor">Contractor</option><option value="architect">Architect</option><option value="owner">Owner</option>
        </select></label>
        {accountError && <p role="alert" className="error">{accountError}</p>}
        <div className="actions">
          <button className="primary" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
          <button type="button" disabled={busy} onClick={()=>accountDialog.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
    <form className="panel actions" onSubmit={grant}>
      <label>Email<input name="email" type="email" required maxLength={254} /></label>
      <label>Project role<select name="role" defaultValue="contractor">
        <option value="contractor">Contractor</option><option value="architect">Architect</option><option value="owner">Owner</option>
      </select></label>
      <button className="primary" disabled={busy}>Grant access</button>
    </form>
    {error && <p role="alert" className="error">{error}</p>}
    {message && <p role="status">{message}</p>}
    <ul className="rows panel">
      {members.map(person => {
        const email=person.email;
        const count=person.id ? items.filter(item=>item.assignee?.id===person.id).length : 0;
        return <li className="stack" key={email}>
          <div className="actions">
            {person.avatar && <span className="profile-avatar"><img src={person.avatar} alt="" /></span>}
            <strong>{person.name}</strong><small>{email}</small><span>{person.role}</span>
            {!person.id && <small>Awaiting first sign-in</small>}
            {person.id && email && <button type="button" disabled={busy} onClick={()=>{
              const name=window.prompt('Name shown in this project',person.name);
              if (name?.trim()) void perform('rename-member',{email,name},'Project name saved.');
            }}>Edit display name</button>}
            {email && <button type="button" disabled={busy} onClick={()=>{
              if (window.confirm('Remove '+person.name+' from this project? Their items will become unassigned.')) {
                void perform('remove',{email},'Project access removed.');
              }
            }}>Remove from project</button>}
          </div>
          {person.role==='contractor' && person.id && email && <form className="actions" onSubmit={event=>{
            event.preventDefault();
            const item=available.find(item=>item.id===choices[email]);
            if (item && person.id) void perform('assign',{itemId:item.id,version:item.version,assignee:person.id},'Item assigned.');
          }}>
            <label>Assign work to {person.name}<select value={choices[email] ?? ''} onChange={event=>setChoices({...choices,[email]:event.target.value})}>
              <option value="">{available.length ? 'Choose an unassigned item' : 'No unassigned items'}</option>
              {available.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
            </select></label>
            <button disabled={busy || !available.some(item=>item.id===choices[email])}>Assign item</button>
            <small>{count} assigned</small>
          </form>}
        </li>;
      })}
    </ul>
  </section>;
}
