import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { emptyFilters, filterPunchItems, filterValues, unassignedFilter, type ItemFilters } from './filterPunchItems';
import { PunchItemForm } from './PunchItemForm';
import { PunchItemDetails } from './PunchItemDetails';
import { StatusLabel } from './StatusLabel';
import type { PunchWorkflowActions } from './PunchItemWorkflow';
import type { DrawingLocation, ItemLink } from '../drawings/issuePlacement';
import { accountName } from '../../components/Avatar';
import { demoDirectory } from '../demo/demoAuth';
import { allowControl, demoActor, type DemoAccess } from '../demo/demoPermissions';
import { emptyPunchItemFields, punchItemFilterStatuses, type Contractor, type PunchItem, type PunchItemFields, type PunchItemStatus } from './punchItems';

type PunchListPageProps = {
  demoAccess?: DemoAccess;
  workflow?: PunchWorkflowActions;
  selectedItemId: string | null;
  onSelectItem: (id: string | null) => void;
  items: PunchItem[];
  filters: ItemFilters;
  onFiltersChange: (filters: ItemFilters) => void;
  listScroll: RefObject<number>;
  contractors: readonly Contractor[];
  links: ItemLink[];
  onShowDrawing: (location: DrawingLocation) => void;
  loadPhoto?: (id:string, filename:string)=>Promise<File>;
  onAddItem: (fields: PunchItemFields) => void | Promise<void>;
  onEditItem: (id: string, fields: PunchItemFields) => void;
  onAttachImage: (id: string, file: File) => void;
  onRemoveImage: (id: string, attachmentId: string) => void;
  onStatusChange: (id: string, status: PunchItemStatus) => void;
};

export function PunchListPage({selectedItemId, onSelectItem, items, filters, onFiltersChange, listScroll,
  contractors, links, onShowDrawing, onAddItem, ...details}: PunchListPageProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const lastRow = useRef<HTMLButtonElement | null>(null);
  const [adding, setAdding] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const selected = items.find(item => item.id === selectedItemId);
  const matching = filterPunchItems(items, filters.status, filters.search, filters.category, filters.roomLocation, filters.assignee);
  const activeFilters = Object.entries(filters).filter(([key, value]) => key !== 'search' && value && value !== 'All').length;
  const assignees = new Map(contractors.map(person => [person.id, person.name]));
  if (filters.assignee && filters.assignee !== unassignedFilter && !assignees.has(filters.assignee)) {
    const access = details.demoAccess;
    const account = access?.user.role === 'owner' && demoDirectory.list().find(user => demoActor(user, access.projectId).id === filters.assignee);
    if (account) assignees.set(filters.assignee, accountName(account));
  }
  for (const {assignee} of items) if (assignee) assignees.set(assignee.id, assignee.name);
  const canAdd = allowControl(details.demoAccess, 'create-item');

  useLayoutEffect(() => {
    if (!selectedItemId) window.scrollTo(0, listScroll.current);
  }, [selectedItemId, listScroll]);

  function closeAdd() {
    dialog.current?.close();
    setAdding(false);
    addButton.current?.focus();
  }

  function setFilter<K extends keyof ItemFilters>(key: K, value: ItemFilters[K]) {
    onFiltersChange({...filters, [key]: value});
  }

  return <>
    <div className="section-head"><h1>Punch List</h1><div className="actions">
      {allowControl(details.demoAccess, 'export-report') && <a className="button" href="#reports">Reports</a>}
      {canAdd && <button ref={addButton} type="button" className="primary" onClick={() => {setAdding(true); dialog.current?.showModal();}}>Add item</button>}
    </div></div>
    <dialog ref={dialog} aria-labelledby="add-item-heading" onCancel={event => {event.preventDefault(); closeAdd();}}>
      <h2 id="add-item-heading">Add item</h2>
      {adding && <PunchItemForm idPrefix="new-item" initialValues={emptyPunchItemFields} submitLabel="Add item" autoFocus
        roomSuggestions={filterValues(items,'roomLocation')} categorySuggestions={filterValues(items,'category')}
        onSave={async fields => {await onAddItem(fields); closeAdd();}} onCancel={closeAdd} />}
    </dialog>
    <div className={'item-layout' + (selected ? ' item-selected' : '')}>
      <section className="panel item-list" aria-label="Punch-list results">
        <div className="filter-search">
          <label data-tutorial="issue-search">Search items<input type="search" value={filters.search} onChange={event => setFilter('search', event.target.value)} placeholder="Title or description" /></label>
          <button className="mobile-filter" type="button" aria-expanded={showFilters} aria-controls="item-filters" onClick={() => setShowFilters(!showFilters)}>Filters{activeFilters ? ' (' + activeFilters + ')' : ''}</button>
        </div>
        <div id="item-filters" className={'filter-grid' + (showFilters ? ' filter-open' : '')}>
          <label>Status<select value={filters.status} onChange={event => setFilter('status', event.target.value as ItemFilters['status'])}>
            <option>All</option><option value="Active">Active issues</option>{punchItemFilterStatuses.map(status => <option key={status}>{status}</option>)}
          </select></label>
          <label>Assignee<select value={filters.assignee} onChange={event => setFilter('assignee', event.target.value)}>
            <option value="">All assignees</option><option value={unassignedFilter}>Unassigned</option>
            {[...assignees].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <label>Category<select value={filters.category} onChange={event => setFilter('category', event.target.value)}>
            <option value="">All categories</option>{filterValues(items, 'category').map(category => <option key={category}>{category}</option>)}
          </select></label>
          <label>Location<select value={filters.roomLocation} onChange={event => setFilter('roomLocation', event.target.value)}>
            <option value="">All locations</option>{filterValues(items, 'roomLocation').map(location => <option key={location}>{location}</option>)}
          </select></label>
        </div>
        <div className="list-summary"><span role="status">{matching.length} of {items.length} items</span>
          {(activeFilters > 0 || filters.search) && <button type="button" className="text-button" onClick={() => onFiltersChange(emptyFilters)}>Clear filters</button>}
        </div>
        {matching.length ? <ul className="rows">{matching.map(item => <li key={item.id}>
          <button className="item-row" type="button" aria-pressed={item.id === selectedItemId} onClick={event => {
            listScroll.current = window.scrollY;
            lastRow.current = event.currentTarget;
            onSelectItem(item.id);
          }}><span><strong>{item.title}</strong><small>{[item.roomLocation, item.category, item.assignee?.name].filter(Boolean).join(' · ') || 'Unassigned'}</small></span>
            <StatusLabel status={item.status} /></button>
        </li>)}</ul> : <p className="muted">{items.length ? 'No items match these filters.' : 'No punch-list items yet.'}</p>}
      </section>
      {selected && <aside className="item-detail-shell">
        <div className="detail-tools"><button type="button" onClick={() => {
          onSelectItem(null);
          requestAnimationFrame(() => lastRow.current?.focus({preventScroll:true}));
        }}>Back to items</button></div>
        <PunchItemDetails key={selected.id} {...details} item={selected} locations={links.filter(link => link.itemId === selected.id)} onShowDrawing={onShowDrawing} />
      </aside>}
    </div>
  </>;
}
