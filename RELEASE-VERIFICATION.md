# UMBC Punch List release verification

This record tracks the submitted Group 5 SRS v2 requirements against the release implementation. Record the deployed Git commit, deployment URL, tester, device, and date with each hosted result.

## Architecture

Vercel serves the Vite application and forwards API requests to Express. Supabase Auth verifies identity. Express checks project membership before accessing Postgres data or issuing private Storage links. The application uses UUIDs for projects, sheets, issues, and comments. A join table connects pins and issues. The browser generates reports from authorized project data.

Project membership carries one of three roles. A separate workspace administrator privilege controls project creation. Admin/Owners grant access and approve completion. Architects document and assign work. Contractors may read their project and update their own active assignments.

## Functional traceability

| SRS | Use case | Release acceptance |
|---|---|---|
| FR-1 and BR-1 | UC-1 Create project and upload drawing | Create project, retain owner role, save description and location, reopen the saved PDF |
| FR-3 to FR-5 and BR-7 | UC-2 Place a stamp and issue | Place a pin before upload finishes, save the issue, locate it on a second browser |
| FR-6 and BR-3–4 | UC-3 Assign and document | Assign contractor, record comments and evidence, reassign and inspect activity |
| BR-1 | UC-4 Sign in and access project | Accept valid credentials and reject signed-out or removed access |
| FR-5 | UC-5 Filter and review | Find an issue by contractor, location, category, status and search |
| FR-8 and BR-2 | UC-6 Export | Owner and architect get drawing references and visible discussion, with standalone issues |
| FR-7 and BR-5 | UC-7 Approve completion | Owner approves a submitted issue. Reopen and inspect its approval history |
| FR-1 and BR-1 | UC-8 Manage access | Create a worker, assign immediately, repeat an existing grant, protect the last owner |
| FR-6 | UC-9 Discuss and moderate | Reply, edit and remove comments. Owner can see the original and moderation reason |
| FR-2 and BR-2 | UC-10 Delete drawing | Delete a sheet and its pins while keeping linked issues and private-file cleanup records |

## Regression and acceptance cases

| Case | Verification |
|---|---|
| Projects 1 | Reject blank project names and names beyond 150 characters |
| Projects 2 | Confirm name, description, location and owner controls after refresh |
| Drawings 1 | Save and reopen a PDF over 4.5 MB within the upload limit |
| Drawings 2 | Keep five pins stable through zoom, pan, refresh and a rotated page |
| Drawings 3 | Place on an uploading PDF and attach two photos, an assignee and a comment |
| Drawings 4 | Retry the same save after an interrupted response and count one item and one pin |
| Drawings 5 | Delete a drawing with existing pins. Ensure linked issues survive |
| Assignments 1 | Test reassignment, personal queue, and denied changes after reassignment |
| Accounts 1 | Grant an existing owner the same access without changing their role |
| Accounts 2 | Create a worker and assign work before the worker signs in |
| Accounts 3 | Change a password with valid current credentials and reject an invalid current password |
| Discussion 1 | Keep a reply when an owner removes the parent |
| Discussion 2 | Verify another member cannot read original or moderated wording |
| Reports 1 | Export filtered project with standalone issues and linked drawing pages. Compare PDF with stored values |
| Reports 2 | Verify owner and architect preview/download and contractor denial |
| Approval 1 | Reject an architect's final approval. Reopen owner-approved work and inspect activity |
| Interface 1 | Skip the walkthrough and replay it under the profile menu |

## Evidence and release gates

Local verification includes the application build and automated tests, plus PostgreSQL exercises of migrations, restricted account grants, repeated atomic placement, staged attachment linking, original-comment retention, and sheet deletion. The SQL exercises use representative seeded users and records. Hosted evidence requires the intended Supabase project, a signed-in browser per role, and a physical Safari tablet.

| Measurement | Evidence to capture on the deployed release |
|---|---|
| NFR-1 availability and feedback | Successful open, failed upload, and retry with a visible status |
| NFR-2 reliability | Record five pin locations plus data and photo persistence after reopening |
| NFR-3 permissions | Run every role, an outsider, and a removed member against UI and API |
| NFR-4 compatibility | Record Chrome desktop and physical Safari tablet versions and results |
| NFR-5 usability | Time the create, find, and update workflow after a short walkthrough |
| NFR-6 concurrency | Save ten independent updates across ten signed-in users and count persisted records |
| NFR-8 performance | Filter 100 items, record sample count, median, and slow case. Target under one second |

Use the browser performance entry **Drawing upload total** and the drawing validation response's **Server-Timing** to record network/storage, parsing and database work separately. Report cold and warm samples. Record backup and restore results for Postgres and private files before closing deployment verification. Automatic recovery and invitation email await an authorized SMTP sender. Report PDFs are exports.
