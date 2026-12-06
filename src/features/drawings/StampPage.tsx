import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { pointFromClient, pointToDisplay, type Viewport, type Position } from './stampCoordinates';
import { apiStampClient, type StampClient, type Draft, type Stamp, type StampType } from './stampApi';
import { DrawingGesture } from './drawingGesture';
import { StampItemLink } from './StampItemLink';
import type { StampItemLinks } from './stampItemLinks';
import { zoomFromWheel, scrollToZoomAnchor, type ZoomAnchor } from './wheelZoom';

export function StampPage({ pdf, pageNumber, sheetId, zoom, onZoomChange, disabled, onBusyChange, stampClient = apiStampClient, temporary = false, itemLinks, canWriteStamps = true }: {
  pdf: PDFDocumentProxy; pageNumber: number; sheetId: string | null; zoom: number;
  onZoomChange: (zoom: number) => void; disabled: boolean; onBusyChange: (busy: boolean) => void;
  stampClient?: StampClient; temporary?: boolean;
  itemLinks?: StampItemLinks;
  canWriteStamps?: boolean;
}) {
  const { loadStamps, loadTypes, saveStamp, removeStamp } = stampClient;
  const canvasHost = useRef<HTMLDivElement>(null), surface = useRef<HTMLDivElement>(null), scroll = useRef<HTMLDivElement>(null);
  const gesture = useRef(new DrawingGesture());
  const currentZoom = useRef(zoom), zoomAnchor = useRef<ZoomAnchor | null>(null);
  const [view, setView] = useState<Viewport | null>(null);
  const [fitWidth, setFitWidth] = useState(600), [renderError, setRenderError] = useState('');
  const [stamps, setStamps] = useState<Stamp[]>([]), [types, setTypes] = useState<StampType[]>([]);
  const [typeId, setTypeId] = useState(''), [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null), [placing, setPlacing] = useState(false);
  const [loading, setLoading] = useState(Boolean(sheetId)), [requestBusy, setBusy] = useState(false);
  const busy = requestBusy || disabled;
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const [reload, setReload] = useState(0), [confirmDelete, setConfirmDelete] = useState(false);
  const selected = stamps.find(stamp => stamp.id === selectedId);
  const editable = Boolean(canWriteStamps && sheetId && view && !loading && !error && types.length);
  const typeName = (id: string) => types.find(type => type.id === id)?.name ?? 'Issue';
  useEffect(() => { onBusyChange(requestBusy); return () => onBusyChange(false); }, [requestBusy, onBusyChange]);
  useEffect(() => {
    const current = gesture.current;
    const end = (event: globalThis.PointerEvent) => current.end(event.pointerId);
    const cancel = (event: globalThis.PointerEvent) => current.cancel(event.pointerId);
    const blur = () => current.cancel();
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', blur);
      current.cancel();
    };
  }, []);
  useEffect(() => {
    if (!scroll.current) return;
    const element = scroll.current;
    const observer = new ResizeObserver(() => setFitWidth(Math.max(1, element.clientWidth)));
    observer.observe(element); return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    currentZoom.current = zoom;
    const anchor = zoomAnchor.current;
    if (!anchor || !scroll.current || !surface.current) return;
    const element = scroll.current;
    const position = scrollToZoomAnchor(anchor, surface.current.getBoundingClientRect(), element.scrollLeft, element.scrollTop);
    element.scrollLeft = position.left; element.scrollTop = position.top;
    zoomAnchor.current = null;
  }, [zoom, fitWidth, view]);
  useEffect(() => {
    const element = scroll.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (!view || disabled || !surface.current || !event.deltaY) return;
      // A native, non-passive listener is needed to prevent page scrolling/browser zoom here.
      event.preventDefault();
      const next = zoomFromWheel(currentZoom.current, event.deltaY, event.deltaMode, element.clientHeight);
      if (next === currentZoom.current) return;
      const bounds = surface.current.getBoundingClientRect();
      zoomAnchor.current = {
        x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
        y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
        clientX: event.clientX, clientY: event.clientY,
      };
      gesture.current.cancel();
      currentZoom.current = next;
      onZoomChange(next);
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [view, disabled, onZoomChange]);
  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | undefined;
    const canvas = document.createElement('canvas');
    setView(null); setRenderError('');
    void (async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled) return;
        const original = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(2, 1800 / Math.max(original.width, original.height)) });
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `PDF drawing, page ${pageNumber}`);
        task = page.render({ canvas, viewport }); await task.promise;
        if (!cancelled) { canvasHost.current?.replaceChildren(canvas); setView(viewport); }
      } catch { if (!cancelled) setRenderError('This page could not be displayed. Try another page or PDF.'); }
    })();
    return () => { cancelled = true; task?.cancel(); canvas.remove(); };
  }, [pdf, pageNumber]);
  useEffect(() => {
    const controller = new AbortController();
    setStamps([]); setSelectedId(null); setDraft(null); setPlacing(false); setError(''); setConfirmDelete(false);
    if (!sheetId) { setLoading(false); return () => controller.abort(); }
    setLoading(true);
    Promise.all([loadStamps(sheetId, pageNumber, controller.signal), loadTypes(controller.signal)])
      .then(([rows, catalog]) => {
        if (controller.signal.aborted) return;
        setStamps(rows); setTypes(catalog); setTypeId(catalog[0]?.id ?? '');
        if (!catalog.length) setError('No stamp types are configured. Apply the stamp migration.');
      })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [sheetId, pageNumber, reload, stampClient]);
  function select(stamp: Stamp) {
    if (busy || draft?.attempted) return;
    setSelectedId(stamp.id); setDraft(null); setPlacing(false); setConfirmDelete(false); setMessage('');
  }
  function begin(position?: Position) {
    if (!editable || busy) return;
    setSelectedId(null); setConfirmDelete(false); setMessage(''); setDraft(null); setPlacing(true);
    if (position) setDraft({ id: crypto.randomUUID(), stamp_type_id: typeId, ...position });
  }
  function place(x: number, y: number) {
    if (!placing || busy || draft?.attempted || !view || !surface.current) return;
    const point = pointFromClient(x, y, surface.current.getBoundingClientRect(), view);
    if (point) setDraft(current => current ? { ...current, ...point } : { id: crypto.randomUUID(), stamp_type_id: typeId, ...point });
  }
  async function save() {
    if (!canWriteStamps || !sheetId || !draft || busy) return;
    setBusy(true); setError(''); setMessage(''); setDraft({ ...draft, attempted: true });
    try {
      const saved = await saveStamp(sheetId, pageNumber, draft);
      setStamps(rows => [...rows.filter(s => s.id !== saved.id), saved].sort((a,b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)));
      setSelectedId(saved.id); setDraft(null); setPlacing(false); setMessage(temporary ? 'Stamp kept for this session only.' : 'Stamp saved.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Save was not confirmed. Retry or reload stamps.'); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!canWriteStamps || !sheetId || !selected || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await removeStamp(sheetId, selected); setStamps(rows => rows.filter(s => s.id !== selected.id));
      setSelectedId(null); setConfirmDelete(false); setMessage('Stamp deleted.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Delete was not confirmed. Reload stamps.'); }
    finally { setBusy(false); }
  }
  function adjust(axis: keyof Position, raw: string) {
    if (!draft || raw === '' || draft.attempted || busy) return;
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0 && n <= 100) setDraft({ ...draft, [axis]: n / 100 });
  }
  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as Element).closest('button') || e.button !== 0 || !e.isPrimary) return;
    gesture.current.start(e, scroll.current!, !placing);
    if (!placing && e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
  }
  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const position = gesture.current.move(e);
    if (!position) return;
    scroll.current!.scrollLeft = position.left; scroll.current!.scrollTop = position.top;
  }
  const width = fitWidth * zoom, height = view ? width * view.height / view.width : 260;
  return <section className="stamp-workspace" aria-label="Drawing stamps">
    <div className="stamp-toolbar">
      <button type="button" aria-pressed={!placing} disabled={busy || Boolean(draft?.attempted)} onClick={() => { setPlacing(false); setDraft(null); }}>Navigate</button>
      <button type="button" aria-pressed={placing} disabled={!editable || busy || Boolean(draft?.attempted)} onClick={() => begin()}>Place stamp</button>
      <button type="button" disabled={!editable || busy || Boolean(draft?.attempted)} onClick={() => begin({ x_coordinate: .5, y_coordinate: .5 })}>Add stamp at center</button>
      {sheetId && <button type="button" disabled={busy || loading} onClick={() => { setReload(n => n + 1); setMessage(''); }}>Reload stamps</button>}
    </div>
    <p className="drawing-note">Scroll over the drawing to zoom. In Navigate mode, hold the mouse button and drag to pan.</p>
    {temporary && <p className="drawing-note">Demo stamps are temporary overlays, not database records or changes to your PDF. Save stamp keeps an edit only for this session.</p>}
    {!sheetId && <p>{temporary ? 'Keep this drawing for this session before adding stamps.' : 'Save this drawing before adding stamps.'}</p>}
    {loading && <p role="status">Loading stamps...</p>}
    {error && <p className="drawing-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {placing && !draft?.attempted && <p>Click or tap the drawing, then save the stamp. You can adjust its position below.</p>}
    <div className="pdf-stage" aria-busy={!view && !renderError}>
      {!view && !renderError && <p role="status">Rendering page...</p>}
      {renderError && <p className="drawing-error" role="alert">{renderError}</p>}
      <div className={`pdf-pan ${placing ? 'is-placing' : ''}`} ref={scroll} onPointerDown={pointerDown} onPointerMove={pointerMove}
        onPointerCancel={e => gesture.current.cancel(e.pointerId)}
        onLostPointerCapture={e => gesture.current.cancel(e.pointerId)}
        onPointerUp={e => { gesture.current.end(e.pointerId); if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId); }}>
        <div className="pdf-surface" ref={surface} style={{ width, height, visibility: view ? 'visible' : 'hidden' }}
          onClick={e => { if (gesture.current.allowClick()) place(e.clientX, e.clientY); }}>
          <div className="pdf-canvas-host" ref={canvasHost} />
          {view && <div className="stamp-overlay">
            {stamps.filter(s => s.id !== draft?.original?.id).map((stamp, index) => {
              const point = pointToDisplay(stamp, view);
              return <button key={stamp.id} type="button" className={`stamp-marker ${selectedId === stamp.id ? 'selected' : ''}`}
                style={{ left: `${point.left}%`, top: `${point.top}%` }} disabled={busy || Boolean(draft?.attempted)}
                aria-label={`Select ${typeName(stamp.stamp_type_id)} stamp ${index + 1}`} onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); select(stamp); }}><span aria-hidden="true">!</span></button>;
            })}
            {draft && (() => { const point = pointToDisplay(draft, view); return <span className="stamp-marker draft" style={{ left: `${point.left}%`, top: `${point.top}%` }} aria-label="Draft stamp"><span>!</span></span>; })()}
          </div>}
        </div>
      </div>
    </div>
    <div className="stamp-panel">
      <h2>Stamps on page {pageNumber} ({stamps.length})</h2>
      {!loading && !stamps.length && !error && <p>{temporary ? 'No temporary stamps on this page.' : 'No saved stamps on this page.'}</p>}
      {!!stamps.length && <ul className="stamp-list">{stamps.map((stamp, index) => <li key={stamp.id}>
        <button type="button" disabled={busy || Boolean(draft?.attempted)} aria-pressed={selectedId === stamp.id} onClick={() => select(stamp)}>
          {typeName(stamp.stamp_type_id)} {index + 1} — X {(stamp.x_coordinate * 100).toFixed(1)}%, Y {(stamp.y_coordinate * 100).toFixed(1)}%
        </button>
      </li>)}</ul>}
      {draft && <div className="stamp-editor">
        <h3>{draft.original ? 'Move or edit stamp' : 'New stamp'}</h3>
        <fieldset disabled={busy || Boolean(draft.attempted)}>
          <label>Stamp type<select value={draft.stamp_type_id} onChange={e => setDraft({ ...draft, stamp_type_id: e.target.value })}>{types.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label>
          <label>Page X (%)<input type="number" min="0" max="100" step="0.1" value={Number((draft.x_coordinate * 100).toFixed(4))} onChange={e => adjust('x_coordinate', e.target.value)} /></label>
          <label>Page Y (%)<input type="number" min="0" max="100" step="0.1" value={Number((draft.y_coordinate * 100).toFixed(4))} onChange={e => adjust('y_coordinate', e.target.value)} /></label>
        </fieldset>
        <p>Positions follow the page's original orientation. Changes are saved only when you select Save stamp.</p>
        <button type="button" disabled={busy} onClick={() => void save()}>{busy ? 'Saving...' : draft.attempted ? 'Retry save' : 'Save stamp'}</button>
        <button type="button" disabled={busy} onClick={() => { setDraft(null); setPlacing(false); if (draft.attempted) setReload(n => n + 1); }}>{draft.attempted ? 'Discard draft and reload' : 'Cancel'}</button>
      </div>}
      {selected && !draft && <div className="stamp-actions">
        <p>Selected: {typeName(selected.stamp_type_id)} on page {selected.page_number}</p>
        {itemLinks && <StampItemLink key={selected.id} stampId={selected.id} links={itemLinks} disabled={busy} readOnly={!canWriteStamps} />}
        <button type="button" disabled={!editable || busy} onClick={() => { setDraft({ ...selected, original: selected }); setPlacing(true); setConfirmDelete(false); }}>Move / edit stamp</button>
        <button type="button" disabled={!canWriteStamps || busy} onClick={() => setConfirmDelete(true)}>Delete stamp</button>
        {confirmDelete && <div role="group" aria-label="Confirm stamp deletion"><p>Delete this stamp?</p><button type="button" disabled={!canWriteStamps || busy} onClick={() => void remove()}>Confirm delete</button><button type="button" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep stamp</button></div>}
      </div>}
    </div>
  </section>;
}
