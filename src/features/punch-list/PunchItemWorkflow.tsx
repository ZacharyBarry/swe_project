import { useState, type FormEvent } from 'react';
import type { Contractor, PunchItem, WorkflowUser } from './punchItems';
import { MAX_COMMENT_LENGTH } from './punchWorkflow';

export type PunchWorkflowActions = {
  contractors: readonly Contractor[];
  onAssign: (itemId: string, contractorId: string | null) => void;
  activeAuthor: WorkflowUser;
  onComment: (itemId: string, text: string) => void;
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
  async function comment(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await actions.onComment(item.id, commentText);
      setCommentText(''); setError(''); setMessage(actions.simulated === false ? 'Comment added.' : 'Demo comment added.');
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
    <section aria-labelledby="assignment-heading">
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
          <p>{comment.text}</p>
        </li>)}
      </ol>}
      {actions.canComment(item) ? <form onSubmit={comment}>
        <label>Progress comment
          <textarea value={commentText} onChange={event => setCommentText(event.target.value)} maxLength={MAX_COMMENT_LENGTH} required rows={3} />
        </label>
        <button type="submit" disabled={saving || !commentText.trim()}>Add comment</button>
      </form> : <p>This item is read-only for your demo account.</p>}
    </section>
    <section aria-labelledby="approval-heading">
      <h3 id="approval-heading">Completion approval</h3>
      {item.approval ? <div className="punch-approval">
        <p><strong>Completed - {item.approval.simulated ? 'simulated approval' : 'approved'}</strong></p>
        <p>Approved by: {item.approval.approvedBy.name}</p>
        <p><time dateTime={item.approval.approvedAt}>{new Date(item.approval.approvedAt).toLocaleString()}</time></p>
      </div> : <p>{item.status === 'Ready for Review' ? `Ready for approval by ${actions.approver.name}.` : 'Set the item to Ready for Review before approving completion.'}</p>}
      <button type="button" disabled={saving || !actions.canApprove(item) || item.status !== 'Ready for Review'} onClick={approve}>Approve completion</button>
    </section>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="punch-list-error">{error}</p>}
  </div>;
}
