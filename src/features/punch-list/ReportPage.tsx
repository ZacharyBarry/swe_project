import { useEffect, useRef, useState } from 'react';
import type { ProjectReportData } from './projectReportData';
import type { GeneratedProjectReport } from './generateProjectReport';
import './report.css';

type Preview = Omit<GeneratedProjectReport, 'bytes'> & { url: string };

export function ReportPage({ project, items, beforeGenerate }: ProjectReportData & { beforeGenerate?: () => void }) {
  const [report, setReport] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);

  useEffect(() => {
    setReport(null); setError(''); setBusy(false);
    return () => { request.current++; };
  }, [project.id, project.name, items]);
  useEffect(() => () => { if (report) URL.revokeObjectURL(report.url); }, [report]);

  async function generate() {
    if (busy) return;
    const current = ++request.current;
    setBusy(true); setError(''); setReport(null);
    try {
      beforeGenerate?.();
      const { generateProjectReport } = await import('./generateProjectReport');
      const { bytes, ...details } = await generateProjectReport({ project, items });
      if (request.current !== current) return;
      beforeGenerate?.();
      const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }));
      setReport({ ...details, url });
    } catch (problem) {
      if (request.current === current) setError(
        `Could not generate the PDF report. ${problem instanceof Error ? problem.message : 'Please try again.'}`,
      );
    } finally { if (request.current === current) setBusy(false); }
  }

  return <div className="report-page">
    <section className="report-panel" aria-labelledby="project-report-heading" aria-busy={busy}>
      <div>
        <h2 id="project-report-heading">Project Report</h2>
        <p>Project: <strong>{project.name}</strong></p>
        <p>Includes all {items.length} punch-list {items.length === 1 ? 'item' : 'items'}, including items without stamps.</p>
        <p className="report-note">Search and filters do not affect this report. Items and photos currently come from this browser session.</p>
        {!items.length && <p>No items yet. You can generate an empty project report.</p>}
      </div>
      <button type="button" className="report-primary" disabled={busy} onClick={() => void generate()}>
        {busy ? 'Generating PDF...' : 'Generate PDF Report'}
      </button>
      {busy && <p role="status">Generating your project report...</p>}
      {error && <p className="report-error" role="alert">{error}</p>}
    </section>
    <section className="report-panel report-preview" aria-labelledby="report-preview-heading">
      <h2 id="report-preview-heading">Report Preview</h2>
      {report ? <>
        <p role="status">PDF report generated successfully. {report.itemCount} {report.itemCount === 1 ? 'item' : 'items'} across {report.pageCount} {report.pageCount === 1 ? 'page' : 'pages'}. Ready to download.</p>
        {report.warnings.length > 0 && <div className="report-warning" role="alert">
          <p>Some photos could not be included. Their filenames appear in the report.</p>
          <ul>{report.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
        </div>}
        <p>Generated: {report.generatedAt.toLocaleString()}</p>
        <iframe title={`PDF report preview for ${project.name}`} src={report.url} />
        <a className="report-download" href={report.url} download={report.filename} onClick={event => {
          try { beforeGenerate?.(); }
          catch (problem) { event.preventDefault(); setError(problem instanceof Error ? problem.message : 'Demo report access denied.'); }
        }}>Download Generated PDF</a>
        <p className="report-note">If the preview is unavailable in your browser, download the PDF to open it.</p>
      </> : <p>Generate a report to preview and download it here.</p>}
    </section>
    <a href="#punch-list">Back to Punch List</a>
  </div>;
}
