# swe_project
Project

## Local PDF viewer

Open Drawings and choose a PDF from your computer. Use Previous and Next for multipage files. PDF.js renders the pages locally; choose Save drawing to upload it after configuring Supabase. Saved PDFs can be reopened from Saved drawings after refreshing. Password-protected files are not supported yet.

The viewer code is in `src/features/drawings`: `DrawingsPage.tsx` handles file selection, `PdfViewer.tsx` opens the document and handles page navigation, and `StampPage.tsx` renders each page with its stamp overlay. See [STAMPS.md](STAMPS.md) for saved stamps, coordinates, and tests.


## Supabase PDF storage

See [SUPABASE_SETUP.md](SUPABASE_SETUP.md) to configure the database, private bucket, and backend environment variables. Run all commands from this `swe_project` folder.
After the base setup, apply `supabase/migrations/202611230001_saved_stamps.sql` to enable stamps and verified PDF page counts.

## Projects homepage

The app opens on Projects. Create a project, open its workspace, or edit its name. Projects are saved in the existing Supabase projects table; no new migration is needed if setup.sql has been run. Deleting a project asks for confirmation. Projects with saved drawings cannot be deleted.

Drawings belong to the selected project. Punch-list items remain in memory, separately for each project, until the browser refreshes. Login and project permissions are not implemented; this remains a local development API.

## Temporary local development without Supabase

To test drawings, stamps, Punch List and PDF reports without Supabase, stop the frontend and restart it from a PowerShell terminal with:

```powershell
$env:VITE_LOCAL_DEMO = 'true'
npm.cmd run dev
```

Open http://127.0.0.1:5173 and refresh. A **Local demo mode - temporary data** banner confirms activation. Create and open a project, add punch-list items/photos, then generate a PDF report. You can return to Projects and switch between temporary projects. Projects, drawings, stamps and items remain separate by project, but everything is lost on a browser refresh. The backend is not needed for this workflow.

To demonstrate drawings and stamps:

1. Open **Drawings**, select an unlocked local PDF, and choose **Keep for this session** (maximum 10 MB). The same PDF.js viewer provides page navigation, wheel/button zoom, fit width, and drag panning.
2. Choose **Place stamp**, click/tap a position, then **Save stamp**. In demo mode, this keeps a temporary overlay in browser memory only. Select an existing stamp to **Move / edit stamp** or **Delete stamp**. The same Issue stamp type and coordinate controls are used as in the existing viewer.
3. Switch pages or reopen the file from **Temporary drawings** to reload its stamps. Returning to a project after visiting Punch List or another project retains kept drawings and saved stamp edits until refresh. Selecting the same file again creates another independent drawing when kept; use the existing list entry to reopen its stamps.

The original PDF is never modified. Unsaved stamp drafts are discarded when leaving a page, as in the normal viewer. Demo stamps are not exported as annotated drawings. `localDemoDrawings.ts` supplies a project-scoped, in-memory drawing store and stamp client to the existing `DrawingsPage`, `PdfViewer`, and `StampPage`; no duplicate rendering, zoom, pan, or coordinate implementation is used.

### Presentation workflow (demo only)

1. Add two punch-list items, optionally attaching a JPEG/PNG. Open Drawings, keep a PDF for the session, place a stamp, and select **Save stamp**.
2. Select that stamp and use **Linked punch-list item** to choose an item in the current project. Change the dropdown or use **Remove link** to unlink it. One item can have multiple stamps; standalone items and stamps still work. Missing items show an unavailable message and can be unlinked.
3. Choose **View Linked Item** to open its details. Under **Contractor assignment (demo)**, assign a sample contractor. Under Comments, select a clearly labeled sample author and add progress notes (maximum 5,000 characters each).
4. Set the item's status to **Ready for Review**, then select **Approve completion (demo)**. This sets **Completed** and records a sample Admin/Owner and timestamp. It is simulated, not secure role-based authorization. Changing the status or editing completed item details clears its approval; edited details return to Ready for Review.
5. Generate a report. It includes all project items (even unstamped or filtered-out ones), contractor assignments, comments/authors/timestamps, photos, and clearly labeled simulated approval information.

Navigate between Drawings, Punch List, Reports, and Projects to demonstrate that links and item workflow metadata remain available in the current browser session. Reopen a drawing from **Temporary drawings** rather than selecting the same PDF again. Refreshing clears all demo data. The new workflow controls are supplied only in opt-in demo mode; no production linking/assignment/comment/approval APIs, database schema, authentication, or role checks are added or bypassed. `punchWorkflow.ts` contains the item update helpers and replaceable sample contractor/user directories. Future integration must validate these operations on the backend using authenticated project membership and roles.

To disable, stop the frontend, remove the flag, restart, and refresh:

```powershell
Remove-Item Env:VITE_LOCAL_DEMO -ErrorAction SilentlyContinue
npm.cmd run dev
```

Alternatively, put `VITE_LOCAL_DEMO=true` in a gitignored `.env.development.local` file and restart Vite. Remove that line/file to disable it. If both sources are set, clear both when disabling.

Demo mode requires Vite development mode, the exact opt-in value `true`, and a loopback hostname (`127.0.0.1`, `localhost`, or `::1`). It is disabled in production builds even if the flag is set. It never activates automatically on API failure and never reads or writes real projects, drawings, or stamps. Normal Supabase API behavior remains unchanged when demo mode is off. This is a development data source, not authentication or authorization.

## Project PDF reports (SCRUM-94)

Open a project, then choose **Generate PDF Report** from Punch List (or **PDF Report Export** in the sidebar). Generate the report, review the preview, and choose **Download Generated PDF**. Empty projects can also produce a report. Generation errors appear beside the action; unreadable photos produce warnings and retain their filenames in the PDF.

Reports include the selected project's complete in-memory item list, regardless of search, filters, or stamps. They contain the project name/ID, local generation date, item IDs, titles, descriptions, statuses, locations, categories, assignments, comments, completion approval information, and attached JPEG/PNG photos. Text and photos flow across numbered pages. Simulated approval is explicitly identified in the report. The standard PDF font supports Latin/Windows-1252 text; unsupported characters such as emoji produce an actionable error instead of silently losing text.

`src/features/punch-list/generateProjectReport.ts` accepts a project and its complete item array independently of React or an API. `projectReportData.ts` selects the current project's session items; a future persistent API can supply the same report input. `ReportPage.tsx` owns generation, preview, download, and feedback. Persistent workflow data and secure role enforcement remain dependent on the corresponding backend features.

Report tests are included in `npm test`. They read the generated PDFs to check empty/single/multiple items, project isolation, filter-independent inclusion, long text, page boundaries, photos, and error handling. Run `npm run build` for frontend/backend TypeScript checks and a production build.
