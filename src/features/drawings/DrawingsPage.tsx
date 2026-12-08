import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { PdfViewer } from './PdfViewer';
import { localDemoMode } from '../projects/localDemoProjects';
import { localDrawingStore } from './localDemoDrawings';
import type { StampItemLinks } from './stampItemLinks';
import { guardDemoDrawings } from '../demo/demoActions';
import { demoSession } from '../demo/demoAuth';
import { allowControl, type DemoAccess } from '../demo/demoPermissions';
import type { DrawingLocation, PlacementSession } from './issuePlacement';
import type { PunchItem } from '../punch-list/punchItems';
import './drawings.css';
import { checkResponse, listProjectSheets, type Sheet } from './projectSheets';
import { downloadFile, hostedMode, uploadFile } from '../../hostedApi';
import { sampleDrawingUrl } from '../projects/sampleProject';


export function DrawingsPage({ projectId, items, placement, target, onDraftChange, onViewLinkedItem, demoAccess }: {
  projectId: string; items: PunchItem[]; placement: PlacementSession; target?: DrawingLocation;
  onDraftChange: (dirty: boolean) => void; onViewLinkedItem?: (itemId: string) => void; demoAccess?: DemoAccess;
}) {
  const demo = useMemo(() => localDemoMode ? guardDemoDrawings(localDrawingStore.forProject(projectId), demoSession, projectId) : null, [projectId]);
  const canUpload = allowControl(demoAccess, 'upload-drawing');
  const canWriteStamps = allowControl(demoAccess, 'write-stamp');
  const [file, setFile] = useState<File | null>(null);
  const [selection, setSelection] = useState(0);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [stampBusy, setStampBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dirty, setDirty] = useState(false);
  const activeTarget = useRef<DrawingLocation | undefined>(undefined);
  const openedTarget = useRef<DrawingLocation | undefined>(undefined);
  function reportDraft(value: boolean) { setDirty(value); onDraftChange(value); }
  function maySwitch() { return !dirty || window.confirm('Open another drawing or page? Unsaved details will be discarded.'); }
  const itemLinks: StampItemLinks | undefined = sheetId ? {
    items,
    getLink: stampId => placement.links[stampId]?.itemId ?? null,
    setLink: (stampId, itemId, page = 1) => {
      if (itemId && !items.some(item => item.id === itemId)) throw new Error('Choose an item in this project.');
      return placement.remember(stampId, itemId ? {stampId, itemId, page, sheetId} : null);
    },
    onViewItem: onViewLinkedItem,
  } : undefined;

  useEffect(() => {
    const controller = new AbortController();
    const result = demo ? demo.list() : listProjectSheets(projectId, controller.signal);
    result.then(rows => { if (!controller.signal.aborted) setSheets(rows); })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [projectId, demo]);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    if (!canUpload) { setError('Only the demo Admin/Owner can select new drawing files. Reopen a temporary drawing below.'); return; }
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected || !maySwitch()) return;
    reportDraft(false);
    if (!selected.name.toLowerCase().endsWith('.pdf')) { setError('Choose a PDF file.'); return; }
    setError(''); setMessage(''); setSheetId(null);
    setFile(selected); setSelection((n) => n + 1);
  }

  async function saveFile() {
    if (!file) return;
    if (!file.size || file.size > 10 * 1024 * 1024) { setError('Choose a nonempty PDF of 10 MB or smaller.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      let sheet: Sheet;
      if (demo) sheet = await demo.save(file);
      else if (hostedMode) sheet = await uploadFile<Sheet>('drawing',file,{projectId});
      else {
        const response = await checkResponse(await fetch(`/api/sheets?projectId=${projectId}&filename=${encodeURIComponent(file.name)}`, {
          method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file,
        }));
        sheet = await response.json();
      }
      setSheets((previous) => [sheet, ...previous]);
      setSheetId(sheet.id); setMessage(demo ? 'Drawing kept for this session only. You can now add temporary stamps.' : 'Drawing saved. You can reopen it from Saved drawings after refreshing.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save drawing.'); }
    finally { setBusy(false); }
  }

  async function openSheet(sheet: Sheet, location?: DrawingLocation) {
    reportDraft(false);
    activeTarget.current = location;
    setBusy(true); setError(''); setMessage('');
    try {
      if (demo) setFile(await demo.open(sheet.id));
      else if (hostedMode) setFile(await downloadFile(`/api/sheets/${sheet.id}/file?projectId=${projectId}`,sheet.filename));
      else {
        const response = await checkResponse(await fetch(`/api/sheets/${sheet.id}/file?projectId=${projectId}`));
        setFile(new File([await response.blob()], sheet.filename, { type: 'application/pdf' }));
      }
      setSelection((n) => n + 1); setSheetId(sheet.id);
      setMessage('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open drawing.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (loading || !target || openedTarget.current === target) return;
    openedTarget.current = target;
    const sheet = sheets.find(entry => entry.id === target.sheetId);
    if (sheet) void openSheet(sheet, target);
    else setError('The linked drawing is unavailable.');
  }, [loading, sheets, target]);

  return <section className="drawing" aria-label="Drawing workspace">
    <div className="section-head"><h1>Drawings</h1></div>
    <div className="drawing-picker panel">
      <label>{demo ? 'Project drawings · Demo' : 'Saved drawings'}
        <select value={sheetId ?? ''} disabled={busy || stampBusy || loading} onChange={event => {
          const sheet = sheets.find(entry => entry.id === event.target.value);
          if (sheet && maySwitch()) void openSheet(sheet);
        }}><option value="" disabled>{loading ? 'Loading drawings…' : sheets.length ? 'Choose a drawing' : 'No drawings yet'}</option>
          {sheets.map(sheet => <option key={sheet.id} value={sheet.id}>{sheet.filename}</option>)}
        </select>
      </label>
      <div className="actions">
        <a className="button" href={sampleDrawingUrl} download>Download sample PDF</a>
        {canUpload && <>
        <label className="button upload-button">Open PDF<input id="drawing-file" type="file" accept=".pdf,application/pdf" onChange={chooseFile} disabled={busy || stampBusy || loading} /></label>
        {file && !sheetId && <button className="primary" type="button" onClick={saveFile} disabled={busy || stampBusy}>{demo ? 'Keep for this session' : 'Save drawing'}</button>}
        </>}
      </div>
    </div>
    {busy && <p role="status">Opening or saving drawing…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {message && <p className="muted" role="status">{message}</p>}
    {file ? <PdfViewer key={selection} file={file} sheetId={sheetId} disabled={busy} onBusyChange={setStampBusy}
      stampClient={demo?.stamps} temporary={Boolean(demo)} itemLinks={itemLinks} canWriteStamps={canWriteStamps}
      placement={placement} target={target?.sheetId === sheetId && activeTarget.current === target ? target : undefined} onDraftChange={reportDraft} maySwitch={maySwitch} />
      : !busy && <div className="panel drawing-empty"><h2>Choose a drawing</h2><p className="muted">{canUpload ? 'Open a saved drawing or choose a PDF up to 10 MB.' : 'Saved project drawings appear in the picker.'}</p></div>}
  </section>;
}
