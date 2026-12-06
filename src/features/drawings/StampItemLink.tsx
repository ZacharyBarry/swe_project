import { useState } from 'react';
import type { StampItemLinks } from './stampItemLinks';

export function StampItemLink({ stampId, links, disabled, readOnly = false }: { stampId: string; links: StampItemLinks; disabled: boolean; readOnly?: boolean }) {
  const [linkedId, setLinkedId] = useState(() => links.getLink(stampId));
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const linked = links.items.find(item => item.id === linkedId);
  function change(itemId: string | null) {
    try {
      links.setLink(stampId, itemId);
      setLinkedId(itemId); setError('');
      setMessage(itemId ? 'Item link kept for this session.' : 'Item link removed.');
    } catch (problem) { setError(problem instanceof Error ? problem.message : 'Could not change the item link.'); }
  }
  return <section className="stamp-item-link" aria-label="Linked punch-list item">
    <label>Linked punch-list item
      <select value={linkedId ?? ''} disabled={disabled || readOnly} onChange={event => change(event.target.value || null)}>
        <option value="">No linked item</option>
        {linkedId && !linked && <option value={linkedId}>Unavailable item ({linkedId})</option>}
        {links.items.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>
    <p>{linked ? `Linked item: ${linked.title}` : linkedId ? 'The linked item is unavailable. It may have been removed.' : 'This stamp is not linked to a punch-list item.'}</p>
    {!links.items.length && <p>Add an item in Punch List to link it here.</p>}
    {linkedId && <button type="button" disabled={disabled || readOnly} onClick={() => change(null)}>Remove link</button>}
    {linked && links.onViewItem && <button type="button" disabled={disabled} onClick={() => links.onViewItem?.(linked.id)}>View Linked Item</button>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="drawing-error">{error}</p>}
  </section>;
}
