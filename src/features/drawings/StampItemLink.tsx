import { useState } from 'react';
import type { StampItemLinks } from './stampItemLinks';

export function StampItemLink({ stampId, page = 1, links, disabled, readOnly = false }: { stampId: string; page?: number; links: StampItemLinks; disabled: boolean; readOnly?: boolean }) {
  const [linkedId, setLinkedId] = useState(() => links.getLink(stampId));
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const linked = links.items.find(item => item.id === linkedId);
  async function change(itemId: string | null) {
    try {
      await links.setLink(stampId, itemId, page);
      setLinkedId(itemId); setError('');
      setMessage(itemId ? 'Item linked.' : 'Item link removed.');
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
    {linkedId && !linked && <p className="muted">The linked item is unavailable.</p>}
    {linked && links.onViewItem && <button type="button" className="primary" disabled={disabled} onClick={() => links.onViewItem?.(linked.id)}>View item</button>}
    {linkedId && <button type="button" disabled={disabled || readOnly} onClick={() => change(null)}>Remove link</button>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="drawing-error">{error}</p>}
  </section>;
}
