import { useState, type FormEvent } from 'react';
import type { Contractor, PunchItem, WorkflowUser } from './punchItems';
import { MAX_COMMENT_LENGTH } from './punchWorkflow';

export type PunchWorkflowActions = {
  contractors: readonly Contractor[];
  onAssign: (itemId: string, contractorId: string | null) => void;
  commentAuthors: readonly WorkflowUser[];
  onComment: (itemId: string, text: string, authorId: string) => void;
  approver: WorkflowUser;
  onApprove: (itemId: string) => void;
};

export function PunchItemWorkflow({ item, actions }: { item: PunchItem; actions: PunchWorkflowActions }) {
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [commentText, setCommentText] = useState('');
  const [authorId, setAuthorId] = useState('');
  const selectedAuthor = authorId || item.assignee?.id || actions.commentAuthors[0]?.id || '';
  function comment(event: FormEvent) {
    event.preventDefault();
    try {
      actions.onComment(item.id, commentText, selectedAuthor);
      setCommentText(''); setError(''); setMessage('Demo comment added.');
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not add comment.'); }
  }
  function assign(contractorId: string | null) {
    try {
      actions.onAssign(item.id, contractorId);
      setError(''); setMessage(contractorId ? 'Sample contractor assigned.' : 'Contractor assignment removed.');
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not change the assignment.'); }
  }
  function approve() {
    try {
      actions.onApprove(item.id);
      setError(''); setMessage('Completion approved for this demo. This is simulated approval only.');
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not approve completion.'); }
  }
  return <div className="punch-workflow">
    <section aria-labelledby="assignment-heading">
      <h3 id="assignment-heading">Contractor assignment (demo)</h3>
      <p className="punch-list-note">Sample contractors for this project. This simulates the workflow without authentication or secure role checks.</p>
      <label>Assigned contractor
        <select value={item.assignee?.id ?? ''} onChange={event => assign(event.target.value || null)}>
          <option value="">Unassigned</option>
          {item.assignee && !actions.contractors.some(contractor => contractor.id === item.assignee?.id) && <option value={item.assignee.id}>{item.assignee.name} (unavailable)</option>}
          {actions.contractors.map(contractor => <option key={contractor.id} value={contractor.id}>{contractor.name}</option>)}
        </select>
      </label>
      <p>Assigned to: {item.assignee?.name ?? 'Unassigned'}</p>
    </section>
    <section aria-labelledby="comments-heading">
      <h3 id="comments-heading">Comments ({item.comments?.length ?? 0})</h3>
      <p className="punch-list-note">Choose a sample author for the demo. This author selector is not a login.</p>
      {!item.comments?.length ? <p>No comments yet.</p> : <ol className="punch-comments">
        {item.comments.map(comment => <li key={comment.id}>
          <strong>{comment.author.name}</strong>
          <time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString()}</time>
          <p>{comment.text}</p>
        </li>)}
      </ol>}
      <form onSubmit={comment}>
        <label>Comment as (demo)
          <select value={selectedAuthor} onChange={event => setAuthorId(event.target.value)}>
            {actions.commentAuthors.map(author => <option key={author.id} value={author.id}>{author.name}</option>)}
          </select>
        </label>
        <label>Progress comment
          <textarea value={commentText} onChange={event => setCommentText(event.target.value)} maxLength={MAX_COMMENT_LENGTH} required rows={3} />
        </label>
        <button type="submit" disabled={!commentText.trim() || !selectedAuthor}>Add comment</button>
      </form>
    </section>
    <section aria-labelledby="approval-heading">
      <h3 id="approval-heading">Final completion approval (simulated)</h3>
      <p className="punch-list-note">Demonstrates the Admin/Owner action. This is not secure role-based authorization.</p>
      {item.approval ? <div className="punch-approval">
        <p><strong>Completed - {item.approval.simulated ? 'simulated approval' : 'approved'}</strong></p>
        <p>Approved by: {item.approval.approvedBy.name}</p>
        <p><time dateTime={item.approval.approvedAt}>{new Date(item.approval.approvedAt).toLocaleString()}</time></p>
        <p>Editing item details or changing its status clears this approval.</p>
      </div> : <p>{item.status === 'Ready for Review' ? `Ready for approval by ${actions.approver.name}.` : 'Set the item to Ready for Review before approving completion.'}</p>}
      <button type="button" disabled={item.status !== 'Ready for Review'} onClick={approve}>Approve completion (demo)</button>
    </section>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="punch-list-error">{error}</p>}
  </div>;
}
