import type { PunchItem, PunchItemStatus } from '../punch-list/punchItems';
import { StatusLabel } from '../punch-list/StatusLabel';

const statuses = ['Open', 'In Progress', 'Ready for Review', 'Completed'] as const;

export function ProjectOverview({ items, contractorId, canReview, onList }: {
  items: PunchItem[];
  contractorId?: string;
  canReview: boolean;
  onList: (filter: {status?: PunchItemStatus; assignee?: string; itemId?: string}) => void;
}) {
  const queue = contractorId
    ? items.filter(item => item.assignee?.id === contractorId && item.status !== 'Completed')
    : items.filter(item => item.status === 'Ready for Review');
  return <>
    <div className="section-head"><h1>Dashboard</h1><a className="button" href="#drawings">Open drawings</a></div>
    <div className="metrics">{statuses.map(status =>
      <button type="button" key={status} className="metric" onClick={() => onList({status})}>
        <strong>{items.filter(item => item.status === status).length}</strong><StatusLabel status={status} />
      </button>)}</div>
    <section className="panel dashboard-queue">
      <div className="section-head"><h2>{contractorId ? 'Assigned to me' : canReview ? 'Ready for review' : 'Punch list'}</h2>
        <button type="button" onClick={() => onList(contractorId ? {assignee: contractorId} : canReview ? {status: 'Ready for Review'} : {})}>{contractorId ? 'View assigned items' : 'View punch list'}</button>
      </div>
      {(contractorId || canReview) && (queue.length ? <ul className="rows">{queue.slice(0, 5).map(item =>
        <li key={item.id}><button type="button" className="text-button" onClick={() => onList({itemId: item.id})}>{item.title}</button><StatusLabel status={item.status} /></li>)}</ul>
        : <p className="muted">{contractorId ? 'No active items assigned to you.' : 'No items are ready for review.'}</p>)}
      {!contractorId && !canReview && <p className="muted">{items.length} {items.length === 1 ? 'item' : 'items'} in this project.</p>}
    </section>
  </>;
}
