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
