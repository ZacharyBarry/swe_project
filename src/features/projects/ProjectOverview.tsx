
export function ProjectOverview({ name, temporary = false }: { name: string; temporary?: boolean }) {
  return (
    <>
      <section className="project-summary" aria-labelledby="project-name">
        <div className="project-copy">
          <p className="project-label">Project overview</p>
          <h2 id="project-name">{name}</h2>
          <p>Drawings and punch-list work for this project.</p>
        </div>
        <dl className="project-details">
          <div>
            <dt>Location</dt>
            <dd>Not specified</dd>
          </div>
          <div>
            <dt>Workspace</dt>
            <dd>{name}</dd>
          </div>
        </dl>
      </section>

      <section className="project-tools" aria-labelledby="tools-title">
        <div className="section-heading">
          <h2 id="tools-title">Workspace</h2>
          <span>Available sections</span>
        </div>
        <div className="tool-row">
          <span className="tool-number" aria-hidden="true">
            01
          </span>
          <div className="tool-description">
            <h3>Drawings</h3>
            <p>Open and view a PDF drawing.</p>
          </div>
          <a className="open-link" href="#drawings">
            Open drawings
          </a>
        </div>
        <div className="tool-row">
          <span className="tool-number" aria-hidden="true">
            02
          </span>
          <div className="tool-description">
            <h3>Punch List</h3>
            <p>Add issues and track their status during this session.</p>
          </div>
          <a className="open-link" href="#punch-list">
            Open punch list
          </a>
        </div>
      </section>
      <p className="prototype-note">
        {temporary
          ? 'This is a temporary local project. Projects, drawings, stamps, punch-list items, and photos are lost when this page is refreshed. Use Keep for this session on Drawings to try temporary stamps.'
          : 'Use Save drawing to keep PDFs in this project. Punch-list items are temporary and are lost when this page is refreshed.'}
      </p>
    </>
  );
}
