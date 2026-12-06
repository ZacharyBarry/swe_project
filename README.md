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

Drawings belong to the selected project. Punch-list items remain in memory, separately for each project, until the browser refreshes. Real Supabase login and backend project permissions are not implemented; this remains a local development API. The optional demo mode below now includes simulated login and browser-side role checks.

## Temporary local development without Supabase

To test drawings, stamps, Punch List and PDF reports without Supabase, stop the frontend and restart it from a PowerShell terminal with:

```powershell
$env:VITE_LOCAL_DEMO = 'true'
npm.cmd run dev
```

Open http://127.0.0.1:5173 and refresh. A **Local demo mode - temporary data** banner confirms activation. Log in with a public test account below. Start as Admin/Owner to create a project and add drawings. Projects, drawings, stamps and items remain separate by project, but everything is lost on a browser refresh. The backend is not needed for this workflow.

### Simulated login and test accounts

Every account uses the public password **`Demo447!`**. These credentials are deliberately shipped in the frontend for testing; they are not secrets, Supabase accounts, or production authentication.

| Email | Demo role / assignment identity |
|---|---|
| `owner@demo.test` | Admin/Owner |
| `architect@demo.test` | Architect/Engineer |
| `doors@demo.test` | Sample Doors Contractor |
| `electrical@demo.test` | Sample Electrical Contractor |
| `finishes@demo.test` | Sample Finishes Contractor |

Use **Log out / Switch account** to return to login without clearing data. Reopen the same project after signing in with another account. The active account and role appear above the workspace. Comments always use that account's identity; the previous arbitrary comment-author dropdown has been removed. All predefined accounts share the local projects in the same browser tab. This is not a demonstration of real database-backed project membership isolation.

| Action | Admin/Owner | Architect/Engineer | Contractor |
|---|---|---|---|
| Create/rename/delete projects; select/keep new PDFs | Yes | No | No |
| View shared projects, existing drawings, stamps and items | Yes | Yes | Yes |
| Create/edit items; create/move/delete/link stamps; assign contractors | Yes | Yes | No |
| Add/remove photos, comment, update progress | Yes | Yes | Assigned, non-completed items only |
| Generate/download project reports | Yes | Yes | No |
| Final approval | Ready for Review only | No | No |

UI controls and demo action handlers use the same policy. Pending drawing validation cannot save after logout/account switching. Signing out unmounts the selected workspace and any report preview, but keeps the data-owning application and in-memory stores alive. Refreshing clears both identity and data; no passwords, sessions or demo files are written to localStorage or Supabase.

To demonstrate drawings and stamps:

1. As **Admin/Owner**, open **Drawings**, select an unlocked local PDF, and choose **Keep for this session** (maximum 10 MB). Other accounts can reopen this PDF from Temporary drawings. The same PDF.js viewer provides page navigation, wheel/button zoom, fit width, and drag panning.
2. Choose **Place stamp**, click/tap a position, then **Save stamp**. In demo mode, this keeps a temporary overlay in browser memory only. Select an existing stamp to **Move / edit stamp** or **Delete stamp**. The same Issue stamp type and coordinate controls are used as in the existing viewer.
3. Switch pages or reopen the file from **Temporary drawings** to reload its stamps. Returning to a project after visiting Punch List or another project retains kept drawings and saved stamp edits until refresh. Selecting the same file again creates another independent drawing when kept; use the existing list entry to reopen its stamps.

The original PDF is never modified. Unsaved stamp drafts are discarded when leaving a page, as in the normal viewer. Demo stamps are not exported as annotated drawings. `localDemoDrawings.ts` supplies a project-scoped, in-memory drawing store and stamp client to the existing `DrawingsPage`, `PdfViewer`, and `StampPage`; no duplicate rendering, zoom, pan, or coordinate implementation is used.

### Presentation workflow (demo only)

1. Log in as **Admin/Owner**, create a project, add two punch-list items, and optionally attach a JPEG/PNG. Open Drawings, keep a PDF for the session, place a stamp, and select **Save stamp**.
2. Select that stamp and use **Linked punch-list item** to choose an item in the current project. Change the dropdown or use **Remove link** to unlink it. One item can have multiple stamps; standalone items and stamps still work. Missing items show an unavailable message and can be unlinked.
3. Choose **View Linked Item** to open its details. Assign **Sample Doors Contractor (demo)**. Log out and sign in as `doors@demo.test`, reopen the same project/item, then add progress notes/photos and set **Ready for Review**. Unassigned items stay read-only. Try `electrical@demo.test` to verify that another contractor cannot modify the Doors item.
4. Log in as `architect@demo.test` to demonstrate stamp/item management and assignment; drawing upload and final approval are unavailable. Then return as `owner@demo.test` and choose **Approve completion (demo)** on the ready item. This sets **Completed** and records the active owner and timestamp. Changing status or editing completed item details clears approval; edited details return to Ready for Review. Completed items are read-only for contractors.
5. As owner or architect, generate a report. It includes all project items (even unstamped or filtered-out ones), contractor assignments, comments/authors/timestamps, photos, and clearly labeled simulated approval information. Contractor accounts cannot open the report screen via navigation or the `#reports` hash.

Navigate between Drawings, Punch List, Reports, and Projects to demonstrate that links and item workflow metadata remain available in the current browser session. Reopen a drawing from **Temporary drawings** rather than selecting the same PDF again. Refreshing clears all demo data. The new workflow controls are supplied only in opt-in demo mode; no production linking/assignment/comment/approval APIs, database schema, authentication, or role checks are added or bypassed. `punchWorkflow.ts` contains the item update helpers and replaceable sample contractor/user directories. Future integration must validate these operations on the backend using authenticated project membership and roles.

To disable, stop the frontend, remove the flag, restart, and refresh:

```powershell
Remove-Item Env:VITE_LOCAL_DEMO -ErrorAction SilentlyContinue
npm.cmd run dev
```

Alternatively, put `VITE_LOCAL_DEMO=true` in a gitignored `.env.development.local` file and restart Vite. Remove that line/file to disable it. If both sources are set, clear both when disabling.

Demo mode requires Vite development mode, the exact opt-in value `true`, and a loopback hostname (`127.0.0.1`, `localhost`, or `::1`). It is disabled in production builds even if the flag is set. It never activates automatically on API failure and never reads or writes real projects, drawings, or stamps. Normal Supabase API behavior remains unchanged when demo mode is off. `src/features/demo/` contains the account/session model, shared permission policy, guarded action adapters, login UI and tests. This simulates authentication and authorization entirely in the browser; it does not provide production security.

### Testing Report evidence and limits

Run `npm.cmd test` for the full suite and `npm.cmd run build` for both TypeScript checks and the production bundle. The demo tests cover valid/invalid credentials, disabled-mode login, logout/switching, role/action matrices, assigned versus other/unassigned items, active-user comment authorship, owner-only approval, direct action-handler denials, retained files/links/comments/photos across account switches, read-only UI controls, report restrictions, and a pending upload completing after logout. Existing geometry, stamp API, photo, filtering and report tests remain included.

Report these results as **simulated authentication and UI/action workflow tests**, not passed production security tests. SRS FR-7.1/UC-4 real credential validation and session management, FR-7.2/BR-1 backend membership/role enforcement (including direct API bypass attempts), BR-2 through BR-5 server-side permission checks, and NFR-3 security remain unverified. Real token expiry/revocation, database/storage access policies, cross-user membership isolation and refresh/multi-user persistence also require the real backend integration. Merely supplying Supabase credentials is insufficient: those authentication/authorization paths are not implemented in this backend.

## Project PDF reports (SCRUM-94)

Open a project, then choose **Generate PDF Report** from Punch List (or **PDF Report Export** in the sidebar). Generate the report, review the preview, and choose **Download Generated PDF**. Empty projects can also produce a report. Generation errors appear beside the action; unreadable photos produce warnings and retain their filenames in the PDF.

Reports include the selected project's complete in-memory item list, regardless of search, filters, or stamps. They contain the project name/ID, local generation date, item IDs, titles, descriptions, statuses, locations, categories, assignments, comments, completion approval information, and attached JPEG/PNG photos. Text and photos flow across numbered pages. Simulated approval is explicitly identified in the report. The standard PDF font supports Latin/Windows-1252 text; unsupported characters such as emoji produce an actionable error instead of silently losing text.

`src/features/punch-list/generateProjectReport.ts` accepts a project and its complete item array independently of React or an API. `projectReportData.ts` selects the current project's session items; a future persistent API can supply the same report input. `ReportPage.tsx` owns generation, preview, download, and feedback. Persistent workflow data and secure role enforcement remain dependent on the corresponding backend features.

Report tests are included in `npm test`. They read the generated PDFs to check empty/single/multiple items, project isolation, filter-independent inclusion, long text, page boundaries, photos, and error handling. Run `npm run build` for frontend/backend TypeScript checks and a production build.
