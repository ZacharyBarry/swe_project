import { useEffect, useRef, useState, type FormEvent } from 'react';
import {api,type HostedMember,type ProjectAccess,type RegisteredAccount} from '../../hostedApi';
import { LoadingStatus } from '../../components/LoadingStatus';
import { demoRoleLabels } from '../demo/demoAuth';
import type { PunchItem } from '../punch-list/punchItems';

export function HostedUsers({projectName,members,items,command,createAccount,resetPassword,activeUser,manageAccounts,restoreAccess}:{
  projectName:string;
  activeUser:string;
  manageAccounts?:boolean;
  restoreAccess?:(userId:string,role:string)=>Promise<ProjectAccess>;
  resetPassword?:(userId:string)=>Promise<{email:string;token:string}>;
  members:HostedMember[]; items:PunchItem[]; command:(action:string,data:object)=>Promise<unknown>;
  createAccount:(data:object)=>Promise<ProjectAccess>;
}) {
  const accountDialog=useRef<HTMLDialogElement>(null);
  const [accountError,setAccountError]=useState('');
  const [result,setResult]=useState<ProjectAccess>();
  const [existing,setExisting]=useState(false);
  const [inviteEmail,setInviteEmail]=useState('');
  const [copied,setCopied]=useState('');
  async function copyAccess(template:boolean) {
    if (!result?.token) return;
    const type=result.type ?? 'invite';
    const url=window.location.origin+'/#account-setup?'+new URLSearchParams({type,token:result.token});
    const text=type==='invite'
      ? 'Subject: You’re invited to UMBC Punch List\n\nYou’ve been invited to '+projectName+'. Open this link to choose your password:\n'+url
      : 'Subject: Reset your UMBC Punch List password\n\nOpen this link to choose a new password:\n'+url;
    try {await navigator.clipboard.writeText(template ? text : url);setCopied(template ? 'Email template copied.' : 'Link copied.');}
    catch {setAccountError('Could not copy the link. Select and copy it from the text box.');}
  }
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [accounts,setAccounts]=useState<RegisteredAccount[]>([]);
  const [loadingAccounts,setLoadingAccounts]=useState(Boolean(manageAccounts));
  const [directoryError,setDirectoryError]=useState('');
  const [query,setQuery]=useState('');
  const [grantEmail,setGrantEmail]=useState('');
  const grantRole=useRef<HTMLSelectElement>(null);
  const known=accounts.find(account=>account.email.toLowerCase()===inviteEmail.trim().toLowerCase());
  const restoring=known?.disabled && Boolean(restoreAccess);
  const addingExisting=existing || known?.confirmed;
  function openInvite(email='') {
    setInviteEmail(email);setAccountError('');setResult(undefined);setExisting(false);setCopied('');
    accountDialog.current?.showModal();
  }
  const matching=accounts.filter(account=>account.email.toLowerCase().includes(query.trim().toLowerCase()));
  async function loadAccounts(signal?:AbortSignal) {
    setLoadingAccounts(true);setDirectoryError('');
    try {const rows=await api<RegisteredAccount[]>('/api/workspace/accounts','GET',undefined,signal);
      if (!signal?.aborted) setAccounts(rows);
    } catch(problem) {
      if (!signal?.aborted) setDirectoryError(problem instanceof Error ? problem.message : 'Could not load registered accounts.');
    } finally {if (!signal?.aborted) setLoadingAccounts(false);}
  }
  useEffect(()=>{
    if (!manageAccounts) return;
    const controller=new AbortController();
    void loadAccounts(controller.signal);
    return ()=>controller.abort();
  },[manageAccounts]);

  async function setAccountDisabled(account:RegisteredAccount) {
    if (!account.disabled && !window.confirm('Deactivate '+account.email+'? They will lose sign-in access across the workspace. Project history stays available.')) return;
    setBusy(true);setDirectoryError('');setMessage('');
    try {
      await api('/api/workspace/accounts/'+account.id,'PATCH',{disabled:!account.disabled});
      setAccounts(rows=>rows.map(row=>row.id===account.id ? {...row,disabled:!row.disabled} : row));
      setMessage(account.disabled ? 'Account reactivated.' : 'Account deactivated.');
    } catch(problem) {setDirectoryError(problem instanceof Error ? problem.message : 'Could not update account.');}
    finally {setBusy(false);}
  }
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
    const disabledAccount=accounts.find(account=>account.disabled && account.email.toLowerCase()===String(data.email).trim().toLowerCase());
    if (disabledAccount && restoreAccess) {openInvite(disabledAccount.email);return;}
    if (data.role==='owner' && !window.confirm('Give this teammate Admin/Owner access to '+projectName+'? This role can manage other members and approve work.')) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const access=await command('grant',data) as ProjectAccess;
      setMessage(access.self ? 'You already have Admin/Owner access to this project.' :
        access.existing ? 'This person already has '+demoRoleLabels[access.role]+' access.' :
        access.pending ? 'Access reserved. The person must sign in with this email.' : 'Project access granted.');
      form.reset(); setGrantEmail('');
    } catch(problem) { setError(problem instanceof Error ? problem.message : 'Could not grant access.'); }
    finally { setBusy(false); }
  }

  async function provision(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form=event.currentTarget;
    const data=Object.fromEntries(new FormData(form));
    if (data.role==='owner' && !window.confirm('Give this teammate Admin/Owner access to '+projectName+'? This role can manage other members and approve work.')) return;
    setBusy(true); setAccountError(''); setMessage('');
    try {
      const access=restoring && known && restoreAccess ? await restoreAccess(known.id,String(data.role)) :
        addingExisting ? await command('grant',data) as ProjectAccess : await createAccount(data);
      form.reset();
      setResult(access);
      if (manageAccounts) void loadAccounts();
    } catch(problem) {
      const message=problem instanceof Error ? problem.message : 'Could not create account.';
      if (message.startsWith('That account already exists')) setExisting(true);
      setAccountError(message);
    } finally { setBusy(false); }
  }

  return <section className="stack">
    <div className="section-head">
      <h1>Users</h1>
      <button type="button" data-tutorial="invite" className="primary" onClick={()=>openInvite()}>Invite teammate</button>
    </div>
    <dialog ref={accountDialog} aria-labelledby="create-account-heading"
      onCancel={event=>{ if (busy) event.preventDefault(); }}
      onClose={()=>accountDialog.current?.querySelector('form')?.reset()}>
      {result ? <section className="stack">
        <h2 id="create-account-heading">{result.type==='recovery' ? 'Password reset required' : result.token ? 'Invitation ready' : result.restored ? 'Access restored' : 'Project access'}</h2>
        <p>{result.email} · {projectName} · {demoRoleLabels[result.role]}</p>
        <p role="status">{result.type==='recovery' ? 'This person will need a new password at their next sign-in. Share the reset link if they forgot their current password.' :
          result.token ? 'Send this one-time link privately to the email above. They can choose their own password.' :
          result.restored ? 'They can sign in with their existing account and open this project.' :
          result.pending ? 'Access reserved. Awaiting sign-in.' : 'Project access confirmed.'}</p>
        {accountError && <p role="alert" className="error">{accountError}</p>}
        {result.token && <label>{result.type==='recovery' ? 'Reset link' : 'Invitation link'}<input readOnly
          value={window.location.origin+'/#account-setup?'+new URLSearchParams({type:result.type ?? 'invite',token:result.token})} /></label>}
        {copied && <p role="status">{copied}</p>}
        <div className="actions">
          {result.token && <>
            <button type="button" onClick={()=>void copyAccess(false)}>Copy link</button>
            <button type="button" onClick={()=>void copyAccess(true)}>Copy email template</button>
          </>}
          {result.needsGrant ? <button type="button" disabled={busy} onClick={async () => {
            setBusy(true); setAccountError('');
            try { setResult(await command('grant',{email:result.email,role:result.role}) as ProjectAccess); }
            catch(problem) { setAccountError(problem instanceof Error ? problem.message : 'Could not grant access.'); }
            finally { setBusy(false); }
          }}>Retry grant</button> : !result.token && <button type="button" onClick={() => {
            void navigator.clipboard.writeText(window.location.origin).then(() => setMessage('Sign-in link copied.'), () => setAccountError('Could not copy the link.'));
          }}>Copy sign-in link</button>}
          <button type="button" disabled={busy} className="primary" onClick={() => accountDialog.current?.close()}>{result.needsGrant ? 'Close' : 'Done'}</button>
        </div>
      </section> : <form className="stack" onSubmit={provision}>
        <h2 id="create-account-heading">{restoring ? 'Restore teammate access' : addingExisting ? 'Add existing teammate' : 'Invite teammate'}</h2>
        <label>Email<input name="email" type="email" autoComplete="off" required maxLength={254} disabled={busy} autoFocus value={inviteEmail}
          onChange={event=>{setInviteEmail(event.target.value);setExisting(false);setAccountError('');}} /></label>
        {restoring && <p>Choose the role for this project. Reactivation also restores sign-in to any other projects where this account still has access.</p>}
        {!restoring && addingExisting && <p>They’ll sign in with their existing password.</p>}
        <label>Project role<select name="role" defaultValue="contractor" disabled={busy}>
          <option value="contractor">Contractor</option><option value="architect">Architect</option><option value="owner">Owner</option>
        </select></label>
        {accountError && <p role="alert" className="error">{accountError}</p>}
        {busy && <LoadingStatus label="Preparing teammate access…" />}
        <div className="actions">
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : restoring ? 'Reactivate and grant access' : addingExisting ? 'Grant project access' : 'Generate invite link'}</button>
          <button type="button" disabled={busy} onClick={()=>accountDialog.current?.close()}>Cancel</button>
        </div>
      </form>}
    </dialog>
    <form className="panel project-access-form" onSubmit={grant}>
      <label>Email<input name="email" type="email" required maxLength={254} value={grantEmail} onChange={event=>setGrantEmail(event.target.value)} /></label>
      <label>Project role<select ref={grantRole} name="role" defaultValue="contractor">
        <option value="contractor">Contractor</option><option value="architect">Architect</option><option value="owner">Owner</option>
      </select></label>
      <button className="primary" disabled={busy}>Grant access</button>
    </form>
    {busy && <LoadingStatus label="Saving user changes…" />}
    {manageAccounts && <section className="panel stack" aria-labelledby="registered-heading">
      <h2 id="registered-heading">Registered accounts</h2>
      <label>Find an account<input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search by email" /></label>
      {loadingAccounts && <LoadingStatus label="Loading registered accounts…" />}
      {directoryError && <p role="alert" className="error">{directoryError} <button type="button" onClick={()=>void loadAccounts()}>Reload accounts</button></p>}
      {!loadingAccounts && !directoryError && !matching.length && <p>No matching accounts.</p>}
      <ul className="rows">{matching.map(account=>{
        const member=members.find(person=>person.id===account.id || person.email===account.email);
        return <li className="registered-account" key={account.id}>
          <div><strong>{account.email}</strong><small>{account.disabled ? 'Deactivated' : !account.confirmed ? 'Invitation pending' :
            member ? demoRoleLabels[member.role]+' in this project' : 'Registered'}</small></div>
          <div className="actions">
            {!member && !account.disabled && <button type="button" disabled={busy} onClick={()=>{setGrantEmail(account.email);grantRole.current?.focus();}}>Add to project</button>}
            {account.id!==activeUser && <button type="button" disabled={busy} onClick={()=>{
              if (account.disabled && !member && account.confirmed && restoreAccess) openInvite(account.email);
              else void setAccountDisabled(account);
            }}>
              {account.disabled && !member && account.confirmed && restoreAccess ? 'Restore project access' :
                account.disabled ? 'Reactivate account' : 'Deactivate account'}
            </button>}
          </div>
        </li>;
      })}</ul>
    </section>}
    {error && <p role="alert" className="error">{error}</p>}
    {message && <p role="status">{message}</p>}
    <h2>Project members</h2>
    <ul className="rows panel">
      {members.map(person => {
        const email=person.email;
        const count=person.id ? items.filter(item=>item.assignee?.id===person.id).length : 0;
        return <li className="stack" key={email}>
          <div className="member-controls">
            <div className="member-identity">
            {person.avatar && <span className="profile-avatar"><img src={person.avatar} alt="" /></span>}
            <strong>{person.name}</strong><small>{email}</small><span>{demoRoleLabels[person.role]}</span>
            {!person.id && <small>Awaiting first sign-in</small>}
            </div>
            {person.id && email && <button type="button" disabled={busy} onClick={()=>{
              const name=window.prompt('Name shown in this project',person.name);
              if (name?.trim()) void perform('rename-member',{email,name},'Project name saved.');
            }}>Edit display name</button>}
            {resetPassword && person.id && person.id!==activeUser && <button type="button" disabled={busy} onClick={async ()=>{
              if (!person.id || !window.confirm('Require a new password for '+person.name+' at their next sign-in?')) return;
              setBusy(true);setError('');setCopied('');setAccountError('');
              try {
                const reset=await resetPassword(person.id);
                setResult({...reset,role:person.role,type:'recovery'});
                accountDialog.current?.showModal();
              } catch(problem) {setError(problem instanceof Error ? problem.message : 'Could not require a password reset.');}
              finally {setBusy(false);}
            }}>Require password reset</button>}
            {email && <form className="member-role-form" onSubmit={event=>{
              event.preventDefault();
              const role=new FormData(event.currentTarget).get('role');
              if (role!==person.role) void perform('change-role',{email,role},'Project role updated.');
            }}>
              <label>Project role<select name="role" key={person.role} defaultValue={person.role} disabled={busy}>
                {Object.entries(demoRoleLabels).map(([role,label])=><option key={role} value={role}>{label}</option>)}
              </select></label>
              <button type="submit" disabled={busy}>Save role</button>
            </form>}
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
