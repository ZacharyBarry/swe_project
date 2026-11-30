# Saved stamps

Stamps are database records overlaid on a saved PDF. The uploaded PDF is immutable;
uploading another file creates another sheet ID even if its filename is identical.
Apply the base setup and `supabase/migrations/202611230001_saved_stamps.sql` before use.
Existing drawings receive a verified page count on their first stamp request.
New uploads are parsed before storage; malformed or encrypted PDFs are rejected.

Scroll the mouse wheel over the drawing to zoom in or out (50%-300%). The viewer
keeps the point under the cursor steady where the scroll boundaries allow it.
In Navigate mode, hold the left mouse button and drag to pan; releasing stops panning.
The toolbar zoom buttons and Fit width remain available.

## Shared contract

- Sheet, stamp, and type IDs are UUIDs. PDF page numbers start at 1.
- `coordinate_space` is `pdf-page-top-left-v1`.
- X/Y are numbers in [0,1], relative to the **unrotated visible PDF bounds**
  (`PDFPageProxy.view`). X increases rightward and Y downward in that orientation.
- For bounds `[left,bottom,right,top]`, PDF X is `left + x*(right-left)` and PDF Y
  is `top - y*(top-bottom)`. PDF.js viewport conversions account for page rotation.
- The marker's center is its anchor. Browser padding, scrolling, zoom, bitmap
  resolution, and device pixel ratio are never saved as position data.
- One Issue type is seeded. Icon names refer to code-owned graphics, not uploaded HTML.
- `version` starts at 1. Move/type updates and deletes require the current version.
- Stamps are independent of punch items. When persistent items are added, introduce
  an optional same-project item FK with `ON DELETE SET NULL`; never persist links
  to the temporary React-state items. Cardinality must be agreed before that migration.

## API

All routes are under `/api` and retain the existing local-development origin check.

| Method/path | Body or result |
|---|---|
| GET `/stamp-types` | Array of `{id,name,icon}` |
| GET `/sheets/:sheetId/stamps?page_number=1&offset=0&limit=100` | `{stamps,next_offset}`; null means finished |
| POST `/sheets/:sheetId/stamps` | `{id,stamp_type_id,page_number,x_coordinate,y_coordinate,coordinate_space}` |
| PATCH `/sheets/:sheetId/stamps/:id` | `{version,stamp_type_id,x_coordinate,y_coordinate}` |
| DELETE `/sheets/:sheetId/stamps/:id` | `{version}`; success is 204 |

POST returns 201, or 200 for an identical retry using the same ID at version 1.
The UI locks a submitted draft's fields when a save is uncertain so retries reuse
the same payload. If a move/delete response is lost, reload stamps to reconcile
the server version. Stale edits return 409; they do not overwrite newer changes.
Unknown fields, bad IDs, invalid types/coordinates/pages, and malformed JSON return
400. A sheet outside the seeded project returns 404. Storage failures are errors,
not saved results. Lists are page-specific and the client follows pagination.

## Access boundary and teammate integration

The backend uses a secret key and scopes sheets to TEST_PROJECT_ID. This is still
a local development service, **not user authorization**. Do not deploy publicly
until login, membership checks, and role enforcement are implemented. Replace the
fixed-project access check in `StampStore.pageCount` with authenticated read/write
checks; Admin/Owner and Architect/Engineer are the stamp-writing roles in the SRS.
The new tables enable RLS, have no anonymous/client policies, and grant only the
backend service role the required operations. Never expose the secret as VITE_*.

## Verification

Run `npm test` and `npm run build`. Automated API tests use a memory store. They
verify HTTP behavior, not a running Supabase database or its migration.

For a real storage check: configure root `.env` locally, apply the SQL migration,
start `npm run dev:server` and `npm run dev`, save a two-page PDF, and place at least
five stamps across both pages. Refresh/reopen and compare positions at 50%, 100%,
and 200% fitted width and after resizing. Move one, delete another, refresh again,
and check another sheet remains independent. Repeat with rotated/cropped pages
and touch input. Verify rows in Supabase as well as the browser.

For browser testing without credentials, explicitly run
`node_modules/.bin/tsx server/tests/browserServer.ts` instead of the real backend,
then start Vite normally. It serves clearly labeled fixture PDFs on port 3001 and
keeps stamps only in server memory. Stop it before starting the real backend.
It is not selected through an application configuration flag or production route.
