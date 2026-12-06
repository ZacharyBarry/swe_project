import { useEffect, useState } from 'react';
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { StampPage } from './StampPage';
import type { StampClient } from './stampApi';
import type { StampItemLinks } from './stampItemLinks';

GlobalWorkerOptions.workerSrc = workerUrl;

export function PdfViewer({ file, sheetId = null, disabled = false, onBusyChange, stampClient, temporary = false, itemLinks, canWriteStamps = true }: { file: File; sheetId?: string | null; disabled?: boolean; onBusyChange: (busy: boolean) => void; stampClient?: StampClient; temporary?: boolean; itemLinks?: StampItemLinks; canWriteStamps?: boolean }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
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

  return (
    <div className="pdf-viewer">
      <div className="pdf-toolbar">
        <span className="pdf-filename" title={file.name}>
          {file.name}
        </span>
        {pdf && (
          <div className="pdf-pagination" aria-label="PDF pages">
            <button
              type="button"
              disabled={disabled || busy || pageNumber === 1}
              onClick={() => setPageNumber(pageNumber - 1)}
            >
              Previous
            </button>
            <span aria-live="polite">
              Page {pageNumber} of {pdf.numPages}
            </span>
            <button
              type="button"
              disabled={disabled || busy || pageNumber === pdf.numPages}
              onClick={() => setPageNumber(pageNumber + 1)}
            >
              Next
            </button>
          </div>
        )}
      </div>
      {pdf && <div className="pdf-zoom" aria-label="Drawing zoom">
        <button type="button" disabled={zoom <= .5} onClick={() => setZoom(z => Math.max(.5, z - .25))}>Zoom out</button>
        <span aria-live="polite">{Math.round(zoom * 100)}% of fitted width</span>
        <button type="button" disabled={zoom >= 3} onClick={() => setZoom(z => Math.min(3, z + .25))}>Zoom in</button>
        <button type="button" onClick={() => setZoom(1)}>Fit width</button>
      </div>}
      {error ? (
        <p className="drawing-error" role="alert">
          {error}
        </p>
      ) : pdf ? (
        <StampPage key={pageNumber} pdf={pdf} pageNumber={pageNumber} sheetId={sheetId} zoom={zoom} onZoomChange={setZoom} disabled={disabled} onBusyChange={setBusy} stampClient={stampClient} temporary={temporary} itemLinks={itemLinks} canWriteStamps={canWriteStamps} />
      ) : (
        <p className="drawing-message" role="status">
          Opening PDF...
        </p>
      )}
      <p className="drawing-note">
        {temporary
          ? (sheetId ? 'Temporary drawing and stamps are kept in memory for this session only. Reopen from Temporary drawings; refreshing clears them.' : 'Preview only. Choose Keep for this session to enable temporary stamps.')
          : (sheetId ? 'This drawing is saved. Reopen it from Saved drawings.' : 'Preview only. Use Save drawing to keep this PDF after refreshing.')}
      </p>
    </div>
  );
}
