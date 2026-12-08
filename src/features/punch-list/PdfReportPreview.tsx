import { useEffect, useRef, useState } from 'react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

export function PdfReportPreview({url, pages}: {url: string; pages: number}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [rendered, setRendered] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const task = getDocument({url});
    let active = true;
    task.promise.then(document => {if (active) setPdf(document);})
      .catch(() => {if (active) setError('The preview could not open. Download the PDF to view it.');});
    return () => {active = false; void task.destroy();};
  }, [url]);
  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let task: RenderTask | undefined;
    setRendered(false);
    void (async () => {
      try {
        const sheet = await pdf.getPage(page);
        if (!active || !canvas.current) return;
        const viewport = sheet.getViewport({scale: 1.4});
        canvas.current.width = Math.ceil(viewport.width);
        canvas.current.height = Math.ceil(viewport.height);
        task = sheet.render({canvas: canvas.current, viewport});
        await task.promise;
        if (active) setRendered(true);
      } catch {
        if (active) setError('The preview could not render. Download the PDF to view it.');
      }
    })();
    return () => {active = false; task?.cancel();};
  }, [pdf, page]);
  if (error) return <p role="alert" className="notice">{error}</p>;
  return <>
    <div role="group" aria-label="Report pages" className="tool-group">
      <button type="button" disabled={!rendered || page === 1} onClick={() => setPage(value => value - 1)}>Previous page</button>
      <span aria-live="polite">{page} / {pages}</span>
      <button type="button" disabled={!rendered || page >= pages} onClick={() => setPage(value => value + 1)}>Next page</button>
    </div>
    {!rendered && <p role="status">Rendering preview…</p>}
    <canvas ref={canvas} hidden={!rendered} role="img" aria-label={'Report preview page ' + page} />
  </>;
}
