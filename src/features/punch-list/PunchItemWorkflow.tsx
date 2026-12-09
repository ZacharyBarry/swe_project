import { useState, type FormEvent } from 'react';
import type { CommentRevision, Contractor, PunchComment, PunchItem, WorkflowUser } from './punchItems';
import { MAX_COMMENT_LENGTH } from './punchWorkflow';

export type PunchWorkflowActions = {
  contractors: readonly Contractor[];
  onAssign: (itemId: string, contractorId: string | null) => void;
  activeAuthor: WorkflowUser;
  onComment: (itemId: string, text: string, commentId?:string, parentId?:string) => void | Promise<void>;
  changeComment?: (itemId:string, comment:PunchComment, text:string|null, reason:string) => void | Promise<void>;
  moderation?: boolean;
  loadActivity?: (itemId:string)=>Promise<{id:number;kind:string;at:string;who?:string;from?:string;to:string}[]>;
  loadHistory?: (itemId:string, commentId:string)=>Promise<CommentRevision[]>;
  approver: WorkflowUser;
  onApprove: (itemId: string) => void;
  simulated?: boolean;
  canAssign: boolean;
  canComment: (item: PunchItem) => boolean;
  canApprove: (item: PunchItem) => boolean;
};

export function PunchItemWorkflow({ item, actions }: { item: PunchItem; actions: PunchWorkflowActions }) {
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [saving,setSaving]=useState(false);
  const [pendingAssignee, setPendingAssignee] = useState<string | null>(null);
  const assignee = item.assignee?.id ?? '';
  const [commentText, setCommentText] = useState('');
  const [parentId,setParentId]=useState<string>();
  const [postId,setPostId]=useState<string>();
  const [editing,setEditing]=useState<{comment:PunchComment;body:string|null;reason:string}>();
  const [activity,setActivity]=useState<Awaited<ReturnType<NonNullable<PunchWorkflowActions['loadActivity']>>>>();
  const [history,setHistory]=useState<{id:string;entries:CommentRevision[]}>();
  async function saveCommentChange(event:FormEvent) {
    event.preventDefault();
    if (!editing || !actions.changeComment || saving) return;
    setSaving(true); setError(''); setMessage('');
    try {
      await actions.changeComment(item.id,editing.comment,editing.body,editing.reason);
      setEditing(undefined); setHistory(undefined); setMessage('Comment updated.');
    } catch(problem) { setError(problem instanceof Error ? problem.message : 'Could not update comment.'); }
    finally { setSaving(false); }
  }
  async function comment(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const id=postId ?? crypto.randomUUID();
      setPostId(id);
      await actions.onComment(item.id, commentText,id,parentId);
      setParentId(undefined); setPostId(undefined); setCommentText(''); setError(''); setMessage(actions.simulated === false ? 'Comment added.' : 'Demo comment added.');
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not add comment.'); }
    finally { setSaving(false); }
  }
  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !actions.canAssign || pendingAssignee === null || pendingAssignee === assignee) return;
    const contractorId = pendingAssignee || null;
    setSaving(true);
    try {
      await actions.onAssign(item.id, contractorId);
      setPendingAssignee(null);
      setError(''); setMessage(contractorId ? 'Contractor assigned.' : 'Contractor assignment removed.');
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not change the assignment.'); }
    finally { setSaving(false); }
  }
  async function approve() {
    if (saving) return;
    setSaving(true);
    try {
      await actions.onApprove(item.id);
      setError(''); setMessage(actions.simulated === false ? 'Approval recorded.' : 'Demo approval recorded.');
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not approve completion.'); }
    finally { setSaving(false); }
  }
  return <div className="punch-workflow">
    <section data-tutorial="ticket-assignment" aria-labelledby="assignment-heading">
      <h3 id="assignment-heading">Assignment</h3>
      <form onSubmit={assign}>
        <label>Assigned contractor
          <select disabled={saving || !actions.canAssign} value={pendingAssignee ?? assignee} onChange={event => {
            setPendingAssignee(event.target.value === assignee ? null : event.target.value);
            setError('');
            setMessage('');
          }}>
            <option value="">Unassigned</option>
            {item.assignee && !actions.contractors.some(contractor => contractor.id === assignee) && <option value={assignee}>{item.assignee.name} (unavailable)</option>}
            {actions.contractors.map(contractor => <option key={contractor.id} value={contractor.id}>{contractor.name}</option>)}
          </select>
        </label>
        {actions.canAssign && <div className="actions">
          <button type="submit" disabled={saving || pendingAssignee === null || pendingAssignee === assignee}>Save assignment</button>
          {pendingAssignee !== null && <button type="button" onClick={() => {
            setPendingAssignee(null);
            setError('');
          }}>Cancel assignment change</button>}
        </div>}
      </form>
    </section>
    <section aria-labelledby="comments-heading">
      <h3 id="comments-heading">Comments ({item.comments?.length ?? 0})</h3>
      {!item.comments?.length ? <p>No comments yet.</p> : <ol className="punch-comments">
        {item.comments.map(comment => <li key={comment.id}>
          <strong>{comment.author.name}</strong>
          <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString()}</time>
          {comment.parentId && <small>In reply to {item.comments?.find(parent=>parent.id===comment.parentId)?.author.name ?? 'a comment'}</small>}
          <p>{comment.text}</p>
          {comment.changedBy && <small>{comment.removed ? 'Removed by ' : 'Edited by '}{comment.changedBy}</small>}
          <div className="actions">
            {actions.changeComment && actions.canComment(item) && <button type="button" disabled={saving} onClick={()=>{
              setParentId(comment.id); setPostId(undefined); document.getElementById('progress-comment')?.focus();
            }}>Reply</button>}
            {actions.changeComment && !comment.removed && (actions.moderation ||
              (actions.canComment(item) && comment.author.id===actions.activeAuthor.id)) && <>
              <button type="button" disabled={saving} onClick={()=>setEditing({comment,body:comment.text,reason:''})}>Edit comment</button>
              <button type="button" disabled={saving} onClick={()=>setEditing({comment,body:null,reason:''})}>Remove comment</button>
            </>}
            {actions.loadHistory && <button type="button" disabled={saving} onClick={async ()=>{
              setError('');
              if (history?.id===comment.id) { setHistory(undefined); return; }
              try { setHistory({id:comment.id,entries:await actions.loadHistory!(item.id,comment.id)}); }
              catch(problem) { setError(problem instanceof Error ? problem.message : 'Could not load comment history.'); }
            }}>{history?.id===comment.id ? 'Hide history' : 'View history'}</button>}
          </div>
          {editing?.comment.id===comment.id && <form className="stack" onSubmit={saveCommentChange}>
            {editing.body===null ? <p>Remove this comment from the discussion?</p> :
              <label>Comment<textarea value={editing.body} required maxLength={MAX_COMMENT_LENGTH}
                onChange={event=>setEditing({...editing,body:event.target.value})} /></label>}
            {comment.author.id!==actions.activeAuthor.id &&
              <label>Moderation reason<input required maxLength={500} value={editing.reason}
                onChange={event=>setEditing({...editing,reason:event.target.value})} /></label>}
            <div className="actions"><button disabled={saving}>{editing.body===null ? 'Confirm removal' : 'Save changes'}</button>
              <button type="button" disabled={saving} onClick={()=>setEditing(undefined)}>Cancel</button></div>
          </form>}
          {history?.id===comment.id && <ol aria-label="Private comment history">
            {history.entries.map(entry=><li key={entry.version}>
              <strong>{entry.actor_name} · {entry.operation}</strong>
              <time dateTime={entry.occurred_at}>{new Date(entry.occurred_at).toLocaleString()}</time>
              <p>{entry.body}</p>{entry.reason && <p>Reason: {entry.reason}</p>}
            </li>)}
          </ol>}
        </li>)}
      </ol>}
      {actions.canComment(item) ? <form onSubmit={comment}>
        {parentId && <p>Replying to {item.comments?.find(comment=>comment.id===parentId)?.author.name}
          {' '}<button type="button" onClick={()=>{setParentId(undefined);setPostId(undefined);}}>Cancel reply</button></p>}
        <label>{parentId ? 'Reply' : 'Progress comment'}
          <textarea id="progress-comment" value={commentText} onChange={event => {setCommentText(event.target.value);setPostId(undefined);}} maxLength={MAX_COMMENT_LENGTH} required rows={3} />
        </label>
        <button type="submit" disabled={saving || !commentText.trim()}>{parentId ? 'Post reply' : 'Add comment'}</button>
      </form> : <p>{item.status === 'Completed'
        ? 'This issue has been approved. Contractors can comment on active assignments.'
        : 'You can add comments once this issue is assigned to you.'}</p>}
    </section>
    <section aria-labelledby="approval-heading">
      <h3 id="approval-heading">Completion approval</h3>
      {item.approval ? <div className="punch-approval">
        <p><strong>Completed - {item.approval.simulated ? 'simulated approval' : 'approved'}</strong></p>
        <p>Approved by: {item.approval.approvedBy.name}</p>
        <p><time dateTime={item.approval.approvedAt}>{new Date(item.approval.approvedAt).toLocaleString()}</time></p>
      </div> : <p>{item.status === 'Ready for Review' ? `Ready for approval by ${actions.approver.name}.` : 'Set the item to Ready for Review before approving completion.'}</p>}
      <button type="button" data-tutorial="approve-issue" disabled={saving || !actions.canApprove(item) || item.status !== 'Ready for Review'} onClick={approve}>Approve completion</button>
    </section>
    {actions.loadActivity && <details onToggle={async event=>{
      if (!event.currentTarget.open) return;
      try { setActivity(await actions.loadActivity!(item.id)); }
      catch(problem) { setActivity([]);setError(problem instanceof Error ? problem.message : 'Could not load activity.'); }
    }}>
      <summary>Activity</summary>
      {!activity ? <p role="status">Loading activity…</p> : activity.length ? <ul>
        {activity.map(entry=><li key={entry.id}><strong>{entry.kind}</strong> · {entry.from ? entry.from+' → ' : ''}{entry.to}
          {' · '}{entry.who ? entry.who+' · ' : ''}<time dateTime={entry.at}>{new Date(entry.at).toLocaleString()}</time></li>)}
      </ul> : <p>No activity recorded.</p>}
    </details>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="punch-list-error">{error}</p>}
  </div>;
}
