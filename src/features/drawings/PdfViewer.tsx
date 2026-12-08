import { useEffect, useState } from 'react';
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {LoadingStatus} from '../../components/LoadingStatus';
import { StampPage } from './StampPage';
import type { StampClient } from './stampApi';
import type { DrawingLocation, PlacementSession } from './issuePlacement';
import type { StampItemLinks } from './stampItemLinks';

GlobalWorkerOptions.workerSrc = workerUrl;

export function PdfViewer({ file, sheetId = null, disabled = false, onBusyChange, stampClient, temporary = false, itemLinks, canWriteStamps = true, placement, target, onDraftChange, maySwitch, awaitSheet }: {
  awaitSheet?: () => Promise<{id:string}>;
  file: File; sheetId?: string | null; disabled?: boolean; onBusyChange: (busy: boolean) => void; stampClient?: StampClient; temporary?: boolean;
  itemLinks?: StampItemLinks; canWriteStamps?: boolean; placement: PlacementSession; target?: DrawingLocation;
  onDraftChange: (dirty: boolean) => void; maySwitch: () => boolean;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(target?.page ?? 1);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusyChange(busy); return () => onBusyChange(false); }, [busy, onBusyChange]);

  useEffect(() => {
    let cancelled = false;
    const url = URL.createObjectURL(file);
    const task = getDocument({ url });

    task.promise
      .then((document) => {
        if (!cancelled) setPdf(document);
      })
      .catch((problem: Error) => {
        if (cancelled) return;
        setError(
          problem.name === 'PasswordException'
            ? 'Password-protected PDFs are not supported yet. Choose an unlocked PDF.'
            : 'This PDF could not be opened. Try another file.'
        );
      });

    // Release the document when another file is selected or this page is closed.
    return () => {
      cancelled = true;
      void task.destroy();
      URL.revokeObjectURL(url);
    };
  }, [file]);

  function changePage(number: number) {
    if (!maySwitch()) return;
    onDraftChange(false);
    setPageNumber(number);
  }

  const tools = pdf && <>
    <div role="group" aria-label="PDF pages" className="tool-group">
      <button type="button" aria-label="Previous page" disabled={disabled || busy || pageNumber === 1} onClick={() => changePage(pageNumber - 1)}>‹</button>
      <span aria-live="polite" className="toolbar-value">{pageNumber} / {pdf.numPages}</span>
      <button type="button" aria-label="Next page" disabled={disabled || busy || pageNumber === pdf.numPages} onClick={() => changePage(pageNumber + 1)}>›</button>
    </div>
    <div role="group" aria-label="Drawing zoom" className="tool-group">
      <button type="button" aria-label="Zoom out" disabled={zoom <= .5} onClick={() => setZoom(z => Math.max(.5, z - .25))}>−</button>
      <span aria-live="polite" className="toolbar-value">{Math.round(zoom * 100)}%</span>
      <button type="button" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(z => Math.min(3, z + .25))}>+</button>
      <button type="button" onClick={() => setZoom(1)}>Fit width</button>
    </div>
  </>;

  return <div className="pdf-viewer">
    <h2 className="pdf-filename" title={file.name}>{file.name}</h2>
    {error ? <p className="error" role="alert">{error}</p> : pdf ?
      <StampPage key={pageNumber} pdf={pdf} pageNumber={pageNumber} sheetId={sheetId} zoom={zoom} onZoomChange={setZoom}
        disabled={disabled} onBusyChange={setBusy} stampClient={stampClient} temporary={temporary} itemLinks={itemLinks} canWriteStamps={canWriteStamps}
        toolbar={tools} placement={placement} awaitSheet={awaitSheet} focusStampId={target?.page === pageNumber ? target.stampId : undefined} initialPlacement={target?.page === pageNumber && target.placeIssue} onDraftChange={onDraftChange} />
      : <LoadingStatus label="Opening PDF…" />}
  </div>;
}
