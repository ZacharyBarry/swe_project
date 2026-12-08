import { useEffect, useState } from 'react';
import { listProjectSheets, type Sheet } from '../drawings/projectSheets';
import { punchItemFilterStatuses, type PunchItem, type PunchItemStatus } from '../punch-list/punchItems';
import { StatusLabel } from '../punch-list/StatusLabel';
import { sampleProject } from './sampleProject';
import type { Project } from './ProjectsPage';

export type ListTarget = {status?: PunchItemStatus; assignee?: string; itemId?: string};

export function ProjectOverview({ project, items, role, contractorId, canUpload, onList, onDrawing }: {
  project: Project; items: PunchItem[]; role?: 'owner' | 'architect' | 'contractor'; contractorId?: string; canUpload: boolean;
  onList: (filter: ListTarget) => void; onDrawing: (sheet?: Sheet, place?: boolean) => void;
}) {
  const [drawing, setDrawing] = useState<Sheet>();
  const [drawingState, setDrawingState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    listProjectSheets(project.id, controller.signal).then(sheets => {
      if (!controller.signal.aborted) { setDrawing(sheets[0]); setDrawingState('ready'); }
    }).catch(() => { if (!controller.signal.aborted) setDrawingState('error'); });
    return () => controller.abort();
  }, [project.id]);

  const review = role === 'owner' || role === 'architect';
  const queue = contractorId
    ? items.filter(item => item.assignee?.id === contractorId && item.status !== 'Completed')
    : review ? items.filter(item => item.status === 'Ready for Review') : items.filter(item => item.status !== 'Completed');
  const listTarget = contractorId ? {assignee: contractorId} : review ? {status: 'Ready for Review' as const} : {};
  const counts = punchItemFilterStatuses.map(status => items.filter(item => item.status === status).length);
  const max = Math.max(items.length, 1);

  return <div className="project-dashboard">
    <section className="dashboard-intro">
      <div>
        {project.id === sampleProject.id && <p className="dashboard-example">Sample project</p>}
        <h1>{project.name}</h1>
        <p>{items.length} {items.length === 1 ? 'issue' : 'issues'} in this project</p>
      </div>
      {role === 'architect' && drawing
        ? <button className="primary" onClick={() => onDrawing(drawing, true)}>Place issue on drawing <span aria-hidden="true">↗</span></button>
        : role === 'owner' && queue.length > 0
          ? <button className="primary" onClick={() => onList({itemId: queue[0].id})}>Review next issue <span aria-hidden="true">→</span></button>
          : role !== 'contractor' && (drawing || canUpload) && <button className="primary" onClick={() => onDrawing(drawing)}>
          {drawing ? 'Open drawing' : 'Add a drawing'} <span aria-hidden="true">↗</span></button>}
    </section>
    <div className="dashboard-grid">
      <section className="panel dashboard-work" aria-labelledby="dashboard-work-title">
        <div className="section-head"><h2 id="dashboard-work-title">{contractorId ? 'Assigned to me' : review ? 'Ready for review' : 'Active issues'}</h2></div>
        {queue.length ? <ul className="rows">{queue.slice(0, 5).map(item => <li className="dashboard-issue" key={item.id}>
          <div><strong>{item.title}</strong><small>{item.roomLocation || 'Location unspecified'}{review && ' · ' + (item.assignee?.name.replace(/^Sample /, '').replace(/ \(demo\)$/, '') || 'Unassigned')}</small>
          {contractorId && item.status === 'Ready for Review' && <small>Awaiting owner approval</small>}</div>
          <div className="dashboard-issue-action">{!review && <StatusLabel status={item.status} />}
            <button onClick={() => onList({itemId: item.id})}>{review ? 'Review item' : contractorId && item.status !== 'Ready for Review' ? 'Update progress' : 'Open item'}</button></div>
        </li>)}</ul> : <p className="muted">{contractorId ? 'No active issues are assigned to you.' : review ? 'No issues are waiting for review.' : 'There are no active issues.'}</p>}
        <button type="button" className="text-button dashboard-list-link" onClick={() => onList(queue.length ? listTarget : {})}>
          {contractorId && queue.length ? 'View assigned items' : review && queue.length ? 'View review queue' : 'Open punch list'} <span aria-hidden="true">→</span>
        </button>
      </section>
      <section className="panel dashboard-chart" aria-labelledby="issue-status-title">
        <h2 id="issue-status-title">Issue status</h2>
        {punchItemFilterStatuses.map((status, index) => <button type="button" key={status} className="status-bar" onClick={() => onList({status})}>
          <span>{['Open', 'In progress', 'Ready for review', 'Completed'][index]}</span><strong>{counts[index]}</strong>
          <span className="bar-track" aria-hidden="true"><span className={'bar-fill fill-' + index} style={{width: (counts[index] / max * 100) + '%'}} /></span>
        </button>)}
      </section>
    </div>
    <section className="panel dashboard-drawing">
      <span className="drawing-symbol" aria-hidden="true">▧</span>
      <div><h2>Project drawing</h2><p className="muted">{drawing?.filename ?? (drawingState === 'loading' ? 'Loading drawings…' : drawingState === 'error' ? 'Could not load drawings.' : 'No drawings have been saved.')}</p></div>
      {(drawing || canUpload || drawingState === 'error') && <button type="button" onClick={() => onDrawing(drawing)}>
        {drawing ? 'Open drawing' : drawingState === 'error' ? 'Go to drawings' : 'Add a drawing'}</button>}
    </section>
  </div>;
}
