import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { PdfViewer } from './PdfViewer';
import { localDemoMode } from '../projects/localDemoProjects';
import { localDrawingStore } from './localDemoDrawings';
import type { ProjectItemScope, StampItemLinks } from './stampItemLinks';
import { guardDemoDrawings } from '../demo/demoActions';
import { demoSession } from '../demo/demoAuth';
import { allowControl, type DemoAccess } from '../demo/demoPermissions';
import './drawings.css';

type Sheet = { id: string; filename: string; created_at: string };
async function checkResponse(response: Response) {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? 'Request failed. Make sure the backend is running.');
  }
  return response;
}

export function DrawingsPage({ projectId, itemScope, onViewLinkedItem, demoAccess }: { projectId: string; itemScope?: ProjectItemScope; onViewLinkedItem?: (itemId: string) => void; demoAccess?: DemoAccess }) {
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
  const itemLinks = useMemo<StampItemLinks | undefined>(() => demo && sheetId && itemScope ? {
    items: itemScope.items,
    getLink: stampId => demo.linkedItem(sheetId, stampId),
    setLink: (stampId, itemId) => demo.linkItem(sheetId, stampId, itemId, itemScope),
    onViewItem: onViewLinkedItem,
  } : undefined, [demo, sheetId, itemScope, onViewLinkedItem]);

  useEffect(() => {
    const controller = new AbortController();
    const result = demo ? demo.list() : fetch(`/api/sheets?projectId=${projectId}`, { signal: controller.signal }).then(checkResponse).then(r => r.json());
    result.then(rows => { if (!controller.signal.aborted) setSheets(rows); })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [projectId, demo]);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    if (!canUpload) { setError('Only the demo Admin/Owner can select new drawing files. Reopen a temporary drawing below.'); return; }
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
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

  async function openSheet(sheet: Sheet) {
    setBusy(true); setError(''); setMessage('');
    try {
      if (demo) setFile(await demo.open(sheet.id));
      else {
        const response = await checkResponse(await fetch(`/api/sheets/${sheet.id}/file?projectId=${projectId}`));
        setFile(new File([await response.blob()], sheet.filename, { type: 'application/pdf' }));
      }
      setSelection((n) => n + 1); setSheetId(sheet.id);
      setMessage(demo ? 'Opened temporary drawing. Drawing and stamps will be lost on refresh.' : 'Opened saved drawing.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open drawing.'); }
    finally { setBusy(false); }
  }

  return (
    <section className="drawing">
      <div className="drawing-file-bar">
        <div>
          <label htmlFor="drawing-file">Open a drawing</label>
          <p>{demo ? 'Choose a PDF to preview, then keep it for this session to add temporary stamps. Maximum 10 MB.' : 'Choose a PDF to preview, then save it to this project. Maximum 10 MB.'}</p>
        </div>
        <input id="drawing-file" type="file" accept=".pdf,application/pdf" onChange={chooseFile} disabled={!canUpload || busy || stampBusy || loading} />
        <button type="button" onClick={saveFile} disabled={!canUpload || !file || Boolean(sheetId) || busy || stampBusy || loading}>
          {demo ? (sheetId ? 'Kept for this session' : 'Keep for this session') : (sheetId ? 'Saved' : 'Save drawing')}
        </button>
      </div>
      {!canUpload && <p>Only Admin/Owner can add PDFs. You can view this project's temporary drawings below.</p>}
      {busy && <p role="status">Working...</p>}
      {error && <p className="drawing-error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <div className="saved-drawings">
        <h2>{demo ? 'Temporary drawings' : 'Saved drawings'}</h2>
        {loading ? <p role="status">Loading drawings...</p> : sheets.length === 0 ? <p>{demo ? 'No temporary drawings yet.' : 'No saved drawings loaded.'}</p> : (
          <ul>{sheets.map((sheet) => <li key={sheet.id}>
            <button type="button" disabled={busy || stampBusy} onClick={() => openSheet(sheet)}>{sheet.filename}</button>
          </li>)}</ul>
        )}
      </div>
      {file ? <PdfViewer key={selection} file={file} sheetId={sheetId} disabled={busy} onBusyChange={setStampBusy} stampClient={demo?.stamps} temporary={Boolean(demo)} itemLinks={itemLinks} canWriteStamps={canWriteStamps} /> : (
        <div className="drawing-empty"><h2>No drawing selected</h2><p>{demo ? 'Choose a PDF or reopen a temporary drawing.' : 'Choose a PDF or open a saved drawing.'}</p></div>
      )}
    </section>
  );
}
