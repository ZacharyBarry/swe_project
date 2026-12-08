import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { pointFromClient, pointToDisplay, type Viewport, type Position } from './stampCoordinates';
import { apiStampClient, type StampClient, type Draft, type Stamp, type StampType } from './stampApi';
import { emptyPunchItemFields, normalizePunchItemFields, validatePunchItemFields, type PunchItemFields } from '../punch-list/punchItems';
import { savePlacedIssue, type DraftPhoto, type PlacementSession } from './issuePlacement';
import { DrawingGesture } from './drawingGesture';
import { StampItemLink } from './StampItemLink';
import type { StampItemLinks } from './stampItemLinks';
import { zoomFromWheel, scrollToZoomAnchor, type ZoomAnchor } from './wheelZoom';

function DraftPhotoPreview({file}:{file:File}) {
  const [url,setUrl]=useState('');
  useEffect(()=>{
    const preview=URL.createObjectURL(file);
    setUrl(preview);
    return ()=>URL.revokeObjectURL(preview);
  },[file]);
  return url ? <img src={url} width="80" alt={file.name} /> : null;
}

export function StampPage({ pdf, pageNumber, sheetId, zoom, onZoomChange, disabled, onBusyChange, stampClient = apiStampClient, temporary = false, itemLinks, canWriteStamps = true, toolbar, placement, focusStampId, initialPlacement, onDraftChange, awaitSheet }: {
  awaitSheet?: () => Promise<{id:string}>;
  pdf: PDFDocumentProxy; pageNumber: number; sheetId: string | null; zoom: number;
  onZoomChange: (zoom: number) => void; disabled: boolean; onBusyChange: (busy: boolean) => void;
  stampClient?: StampClient; temporary?: boolean;
  itemLinks?: StampItemLinks;
  canWriteStamps?: boolean; toolbar: ReactNode; placement: PlacementSession; focusStampId?: string; initialPlacement?: boolean;
  onDraftChange: (dirty: boolean) => void;
}) {
  const { loadStamps, loadTypes, saveStamp, removeStamp } = stampClient;
  const canvasHost = useRef<HTMLDivElement>(null), surface = useRef<HTMLDivElement>(null), scroll = useRef<HTMLDivElement>(null);
  const gesture = useRef(new DrawingGesture());
  const currentZoom = useRef(zoom), zoomAnchor = useRef<ZoomAnchor | null>(null);
  const [view, setView] = useState<Viewport | null>(null);
  const [fitWidth, setFitWidth] = useState(600), [renderError, setRenderError] = useState('');
  const [stamps, setStamps] = useState<Stamp[]>([]), [types, setTypes] = useState<StampType[]>([]);
  const [typeId, setTypeId] = useState(''), [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null), [placing, setPlacing] = useState(Boolean(awaitSheet && canWriteStamps && placement.canCreate));
  const [loading, setLoading] = useState(Boolean(sheetId)), [requestBusy, setBusy] = useState(false);
  const busy = requestBusy || disabled;
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const [reload, setReload] = useState(0), [confirmDelete, setConfirmDelete] = useState(false);
  const [mode, setMode] = useState<'issue' | 'existing' | 'stamp'>('issue');
  const [fields, setFields] = useState<PunchItemFields>(emptyPunchItemFields);
  const [assignee,setAssignee]=useState('');
  const [comment,setComment]=useState('');
  const [photos,setPhotos]=useState<DraftPhoto[]>([]);
  const [existingId, setExistingId] = useState('');
  const [formError, setFormError] = useState('');
  const placeButton = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const recoveryKey = sheetId + ':' + pageNumber;
  const selected = stamps.find(stamp => stamp.id === selectedId);
  const editable = Boolean(canWriteStamps && (sheetId || awaitSheet) && view && (!loading || !sheetId) && (types.length || awaitSheet));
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
    setError(''); setConfirmDelete(false);
    if (!sheetId) { setLoading(false); return () => controller.abort(); }
    setLoading(true);
    Promise.all([loadStamps(sheetId, pageNumber, controller.signal), loadTypes(controller.signal)])
      .then(([rows, catalog]) => {
        if (controller.signal.aborted) return;
        setStamps(previous => saving.current ? [...rows,...previous.filter(stamp=>!rows.some(row=>row.id===stamp.id))] : rows); setTypes(catalog); setTypeId(catalog[0]?.id ?? '');
        if (focusStampId && rows.some(stamp => stamp.id === focusStampId)) setSelectedId(focusStampId);
        if (initialPlacement && !saving.current && canWriteStamps && placement.canCreate && catalog.length) setPlacing(true);
        const pending = placement.pending.get(recoveryKey);
        if (pending && !saving.current && canWriteStamps && placement.canCreate) {
          setFields(pending.fields);
          setMode('issue'); setPlacing(true);
          setDraft({...pending.draft, attempted: true});
          setFormError('Finish saving the issue you started on this page.');
        }
        if (!catalog.length) setError('No stamp types are configured. Apply the stamp migration.');
      })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [sheetId, pageNumber, reload, stampClient, focusStampId, initialPlacement]);
  useEffect(() => {
    if (focusStampId && selectedId === focusStampId && view) {
      const mark = document.getElementById('drawing-stamp-' + focusStampId);
      mark?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    }
  }, [focusStampId, selectedId, view]);

  function select(stamp: Stamp) {
    if (busy || draft?.attempted || !cancelDraft(true)) return;
    setSelectedId(stamp.id); setDraft(null); setPlacing(false); setConfirmDelete(false); setMessage('');
  }
  function cancelDraft(ask = false) {
    if (draft?.attempted && !draft.original && mode === 'issue') return false;
    if (ask && (photos.length || comment.trim() || assignee || Object.values(fields).some(value => value.trim())) && !window.confirm('Discard the unsaved issue details?')) return false;
    setDraft(null); setPlacing(false); setFormError(''); setFields(emptyPunchItemFields);
    photos.forEach(photo=>void placement.discardPhoto?.(photo.id).catch(()=>{}));
    setPhotos([]);setComment('');setAssignee('');
    onDraftChange(false);
    return true;
  }
  function begin(nextMode: typeof mode, position?: Position) {
    if (!editable || busy || draft?.attempted || !cancelDraft(true)) return;
    setMode(nextMode); setExistingId(''); setSelectedId(null); setConfirmDelete(false); setMessage(''); setPlacing(true);
    if (position) setDraft({ id: crypto.randomUUID(), stamp_type_id: typeId, ...position });
  }
  function place(x: number, y: number) {
    if (!placing || busy || draft?.attempted || !view || !surface.current) return;
    const point = pointFromClient(x, y, surface.current.getBoundingClientRect(), view);
    if (point) setDraft(current => current ? { ...current, ...point } : { id: crypto.randomUUID(), stamp_type_id: typeId, ...point });
  }
  async function save() {
    if (!canWriteStamps || (!sheetId && !awaitSheet) || !draft || busy || saving.current) return;
    const createsItem = !draft.original && mode === 'issue';
    const cleanFields = normalizePunchItemFields(fields);
    const problem = createsItem ? validatePunchItemFields(cleanFields) : mode === 'existing' && !draft.original && !existingId ? 'Choose an item to link.' : null;
    if (problem) { setFormError(problem); return; }
    if (createsItem && !placement.canCreate) return;
    saving.current = true;
    setBusy(true); onDraftChange(true); setFormError(''); setMessage('');
    try {
      if (!sheetId) setMessage('Waiting for drawing to finish uploading…');
      const savedSheet = sheetId ?? (await awaitSheet!()).id;
      setMessage('');
      let saved: Stamp;
      if (createsItem) {
        const savedKey = savedSheet + ':' + pageNumber;
        let pending=placement.pending.get(savedKey);
        if (!pending) {
          if (photos.length) setMessage('Uploading issue photos…');
          for (const photo of photos) {
            try { await placement.stagePhoto?.(draft.id,photo); }
            catch(problem) { throw new Error(photo.file.name + ': ' + (problem instanceof Error ? problem.message : 'Upload failed.')); }
          }
          pending={
            draft: {...draft,stamp_type_id:draft.stamp_type_id || (await loadTypes(new AbortController().signal))[0]?.id || ''},
            fields:cleanFields,itemId:draft.id,
            initial:placement.atomic ? {assignee:assignee || undefined,comment:comment.trim(),commentId:draft.id,photos:photos.map(photo=>photo.id)} : undefined,
          };
        }
        if (!pending.draft.stamp_type_id) throw new Error('No stamp types are available.');
        setMessage('');
        setDraft({...pending.draft,attempted:true});
        placement.pending.set(savedKey, pending);
        saved = await savePlacedIssue(pending, savedSheet, pageNumber, saveStamp, placement.commit, placement.atomic);
        placement.pending.delete(savedKey);
      } else {
        saved = await saveStamp(savedSheet, pageNumber, draft);
        if (!draft.original && mode === 'existing') await itemLinks?.setLink(saved.id, existingId, pageNumber);
      }
      setStamps(rows => [...rows.filter(stamp => stamp.id !== saved.id), saved].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)));
      setSelectedId(saved.id); setDraft(null); setPlacing(false); setFields(emptyPunchItemFields);
      setPhotos([]);setComment('');setAssignee('');
      onDraftChange(false);
      setMessage(createsItem ? 'Issue added to the punch list.' : 'Stamp saved.');
      requestAnimationFrame(() => document.getElementById('stamp-selection')?.focus({preventScroll: true}));
    } catch (error) {
      setMessage('');
      setFormError(error instanceof Error ? error.message : 'Save was not confirmed. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function remove() {
    if (!canWriteStamps || !sheetId || !selected || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await removeStamp(sheetId, selected);
      if (placement.changed) await placement.changed();
      else await itemLinks?.setLink(selected.id, null, pageNumber);
      setStamps(rows => rows.filter(s => s.id !== selected.id));
      setSelectedId(null); setConfirmDelete(false); setMessage('Stamp deleted.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Delete was not confirmed. Reload stamps.'); }
    finally { setBusy(false); }
  }
  function editField(key: keyof PunchItemFields, value: string) {
    const next = {...fields, [key]: value};
    setFields(next); setFormError('');
    onDraftChange(Object.values(next).some(text => text.trim()));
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
    <div className="viewer-toolbar">
      {toolbar}
      <div role="group" aria-label="Drawing tools" className="tool-group">
        <button type="button" aria-pressed={!placing} disabled={busy || Boolean(draft?.attempted)} onClick={() => cancelDraft(true)}>Pan</button>
        {placement.canCreate && canWriteStamps && <button ref={placeButton} data-tutorial="place-issue" className="primary" type="button" aria-pressed={placing && mode === 'issue'}
          disabled={!editable || busy || Boolean(draft?.attempted)} onClick={() => begin('issue')}>Place issue</button>}
        {sheetId && <details className="menu"><summary>More</summary><div className="menu-panel" onClick={event => {
          if ((event.target as Element).closest('button:enabled')) event.currentTarget.closest('details')?.removeAttribute('open');
        }}>
          {canWriteStamps && <>
            <button type="button" disabled={!editable || !placement.canCreate || busy || Boolean(draft?.attempted)} onClick={() => begin('issue', {x_coordinate: .5, y_coordinate: .5})}>Place issue at center</button>
            <button type="button" disabled={!sheetId || !editable || !itemLinks?.items.length || busy || Boolean(draft?.attempted)} onClick={() => begin('existing')}>Link existing item</button>
            <button type="button" disabled={!editable || busy || Boolean(draft?.attempted)} onClick={() => { if (sheetId) begin('stamp'); }}>Place stamp only</button>
          </>}
          <button type="button" disabled={busy || loading || Boolean(draft?.attempted)} onClick={() => {if (cancelDraft(true)) setReload(value => value + 1);}}>Reload stamps</button>
        </div></details>}
      </div>
    </div>
    {!sheetId && !awaitSheet && <p className="muted">{temporary ? 'Choose Keep for this session to enable placement.' : 'Choose Save drawing to enable placement.'}</p>}
    {loading && <p role="status">Loading stamps...</p>}
    {error && <p className="drawing-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {placing && !draft && <p role="status" className="notice">Click or tap the drawing to drop a pin.</p>}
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
            {stamps.filter(s => s.id !== draft?.original?.id && s.id !== draft?.id).map((stamp, index) => {
              const point = pointToDisplay(stamp, view);
              return <button key={stamp.id} id={'drawing-stamp-' + stamp.id} type="button" className={`stamp-marker ${selectedId === stamp.id ? 'selected' : ''}`}
                style={{ left: `${point.left}%`, top: `${point.top}%` }} disabled={busy || Boolean(draft?.attempted)}
                aria-label={`Select ${typeName(stamp.stamp_type_id)} stamp ${index + 1}`} onPointerDown={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); select(stamp); }}><span aria-hidden="true">!</span></button>;
            })}
            {draft && (() => { const point = pointToDisplay(draft, view); return <span className="stamp-marker draft" style={{ left: `${point.left}%`, top: `${point.top}%` }} aria-label="Draft stamp"><span>!</span></span>; })()}
          </div>}
        </div>
      </div>
    </div>
    {draft && <aside className="stamp-editor panel" aria-labelledby="stamp-editor-title">
      <form onSubmit={event => {event.preventDefault(); void save();}}>
        <h2 id="stamp-editor-title">{draft.original ? 'Edit stamp' : mode === 'issue' ? 'New punch-list issue' : mode === 'existing' ? 'Link existing item' : 'New stamp'}</h2>
        {mode === 'issue' && !draft.original && <p className="muted">{temporary ? 'The stamp, item, and link stay in this demo session.' : placement.atomic ? 'The stamp and linked item save together in this project.' : 'The stamp saves to the drawing. The item and link stay until this tab refreshes.'}</p>}
        <fieldset disabled={busy || Boolean(draft.attempted)} className="stack">
          {mode === 'issue' && !draft.original && <>
            <label>Title<input autoFocus required maxLength={150} value={fields.title} onChange={event => editField('title', event.target.value)} /></label>
            <label>Description<textarea required rows={3} value={fields.description} onChange={event => editField('description', event.target.value)} /></label>
            <div className="field-pair">
              <label>Room / location<input list="drawing-ticket-rooms" maxLength={150} value={fields.roomLocation} onChange={event => editField('roomLocation', event.target.value)} /></label>
              <label>Category<input list="drawing-ticket-categories" maxLength={60} value={fields.category} onChange={event => editField('category', event.target.value)} /></label>
            </div>
            <datalist id="drawing-ticket-rooms">{[...new Set(placement.items?.map(item=>item.roomLocation).filter(Boolean))].map(room=><option key={room} value={room} />)}</datalist>
            <datalist id="drawing-ticket-categories">{[...new Set(placement.items?.map(item=>item.category).filter(Boolean))].map(category=><option key={category} value={category} />)}</datalist>
            {placement.stagePhoto && <>
              <label>Assigned contractor<select value={assignee} onChange={event=>{setAssignee(event.target.value);onDraftChange(true);}}>
                <option value="">Unassigned</option>{placement.contractors?.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}
              </select></label>
              <label>Initial comment<textarea rows={3} maxLength={5000} value={comment}
                onChange={event=>{setComment(event.target.value);onDraftChange(true);}} /></label>
              <label>Photos<input type="file" accept="image/jpeg,image/png" multiple onChange={event=>{
                const selected=Array.from(event.target.files ?? []);
                event.target.value='';
                if (selected.some(file=> !['image/jpeg','image/png'].includes(file.type) || !file.size || file.size>2*1024*1024)) {
                  setFormError('Choose JPEG or PNG photos up to 2 MB each.'); return;
                }
                setFormError('');setPhotos(previous=>[...previous,...selected.map(file=>({file,id:crypto.randomUUID()}))]);onDraftChange(true);
              }} /></label>
              {photos.map(photo=><div key={photo.id} className="actions"><DraftPhotoPreview file={photo.file} />
                <button type="button" onClick={()=>{
                  setPhotos(previous=>previous.filter(entry=>entry.id!==photo.id));
                  void placement.discardPhoto?.(photo.id).catch(()=>{});
                }}>Remove {photo.file.name}</button></div>)}
            </>}
          </>}
          {mode === 'existing' && !draft.original && <label>Punch-list item<select autoFocus required value={existingId} onChange={event => {setExistingId(event.target.value); onDraftChange(true);}}>
            <option value="">Choose an item</option>{itemLinks?.items.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select></label>}
          <details className="position-details" open={draft.original || mode !== 'issue' ? true : undefined}><summary>Stamp position</summary>
            <div className="field-pair">
              <label>Page X (%)<input type="number" min="0" max="100" step="any" value={Number((draft.x_coordinate * 100).toFixed(4))} onChange={event => adjust('x_coordinate', event.target.value)} /></label>
              <label>Page Y (%)<input type="number" min="0" max="100" step="any" value={Number((draft.y_coordinate * 100).toFixed(4))} onChange={event => adjust('y_coordinate', event.target.value)} /></label>
            </div>
            {types.length > 1 && <label>Stamp type<select value={draft.stamp_type_id} onChange={event => setDraft({...draft, stamp_type_id: event.target.value})}>
              {types.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label>}
          </details>
        </fieldset>
        {formError && <p className="error" role="alert">{formError}</p>}
        <div className="actions"><button className="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : draft.attempted ? 'Retry save' : !draft.original && mode === 'issue' ? 'Save issue' : 'Save stamp'}</button>
          {!draft.attempted && <button type="button" disabled={busy} onClick={() => {if (cancelDraft()) placeButton.current?.focus();}}>Cancel</button>}
          {draft.attempted && (draft.original || mode !== 'issue') && <button type="button" disabled={busy} onClick={() => {cancelDraft(); setReload(value => value + 1);}}>Discard draft and reload</button>}
          {draft.attempted && !draft.original && mode === 'issue' && <button type="button" disabled={busy} onClick={() => {
            if (!window.confirm('Discard this issue? A stamp that already saved will remain on the drawing.')) return;
            placement.pending.delete(recoveryKey);
            photos.forEach(photo=>void placement.discardPhoto?.(photo.id).catch(()=>{}));
            setPhotos([]);setComment('');setAssignee('');setDraft(null); setPlacing(false); setFormError(''); setFields(emptyPunchItemFields); onDraftChange(false); setReload(value => value + 1);
          }}>Discard and reload</button>}
        </div>
      </form>
    </aside>}
    <div className="stamp-panel panel">
      <h2>Stamps on page {pageNumber} <span className="muted">({stamps.length})</span></h2>
      {!loading && !stamps.length && !error && <p className="muted">No stamps on this page.</p>}
      {!!stamps.length && <ul className="stamp-list">{stamps.map((stamp, index) => <li key={stamp.id}>
        <button type="button" disabled={busy || Boolean(draft?.attempted)} aria-pressed={selectedId === stamp.id} onClick={() => select(stamp)}>
          {itemLinks?.items.find(item => item.id === itemLinks.getLink(stamp.id))?.title ?? typeName(stamp.stamp_type_id) + ' ' + (index + 1)}
        </button>
      </li>)}</ul>}
      {selected && !draft && <div className="stamp-actions" id="stamp-selection" tabIndex={-1}>
        {itemLinks && <StampItemLink key={selected.id} stampId={selected.id} page={pageNumber} links={itemLinks} disabled={busy} readOnly={!canWriteStamps} />}
        {canWriteStamps && <div className="actions">
          <button type="button" disabled={!editable || busy} onClick={() => {setMode('stamp'); setFields(emptyPunchItemFields); setFormError(''); setDraft({...selected, original: selected}); setPlacing(true); setConfirmDelete(false);}}>Move / edit stamp</button>
          <button className="danger" type="button" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete stamp</button>
        </div>}
        {confirmDelete && <div className="actions" role="group" aria-label="Confirm stamp deletion"><p>Delete this stamp? Its punch-list item will stay.</p><button className="danger" type="button" disabled={!canWriteStamps || busy} onClick={() => void remove()}>Confirm delete</button><button type="button" disabled={busy} onClick={() => setConfirmDelete(false)}>Keep stamp</button></div>}
      </div>}
    </div>
  </section>;
}
