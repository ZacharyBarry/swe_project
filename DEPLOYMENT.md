# Deploy UMBC Punch List

GitHub production branch is `main`. Vercel hosts Vite and the same-origin Express API. Supabase provides Google authentication, durable project data, and private Storage. The browser-only demo is available in local development.

## Prepare Supabase and Google

1. Create a new Supabase Free project. Apply every SQL migration in `supabase/migrations` in filename order with `supabase link --project-ref <production-ref>` and `supabase db push` from the repository root. The base migration creates the database without sample projects.
2. Enable Google in Supabase Auth. Use a Google OAuth **Web application** client and set its authorized redirect URI to the **Supabase callback URL** shown on the provider configuration page. Add the Google ID and secret there. Configure Google's consent screen for the intended users and disable unused Supabase sign-in providers.
3. After selecting your Vercel URL, set the Supabase **Site URL** and allow the exact `https://<project>.vercel.app/auth/callback` URL. Hosted preview deployments should use a separate Supabase project and explicit preview origins. Use `http://127.0.0.1:5173/auth/callback` only on the development project.
4. Sign in to the application once with the intended owner account. In Supabase Auth → Users, confirm the verified Google account and copy its UUID. Run the following in the production SQL editor, substituting the verified UUID.
   ```sql
   insert into public.workspace_admins(user_id)
   values ('<verified-supabase-user-uuid>')
   on conflict do nothing;
   ```
   Refresh the app, create the first project, then grant teammates access using **Users**. Teammates can refresh after the owner grants access. The project role controls uploads, edits, assignment, progress and approval.

## Import the GitHub repository in Vercel

Import `ZacharyBarry/swe_project`. Select the repository root, Vite, Node 24.x and `main` as the production branch. The checked-in configuration uses `npm ci`, `npm run build`, and `dist`. When connecting a project before the feature PR merges, use an isolated Preview configuration to test the feature branch.

| Variable | Set to |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser publishable key |
| `SUPABASE_URL` | The same Supabase project URL for the API |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key |

Keep production credentials scoped to the Production environment. Do not put the secret key in GitHub, logs, or a `VITE_*` variable. A deployment will pick up changed environment variables after redeploying.

## Verify and release

- In GitHub, use the **Checks** workflow as the required status check on `main`. It builds, runs the application tests and applies the migrations and policy checks to a fresh PostgreSQL service. The PostgreSQL service uses minimal stand-ins for Supabase-managed schemas. Verify hosted Auth and Storage on the trusted preview independently.
- Before merging, open the preview and check `/api/health`, Google login, role-based access, browser refresh, signed upload and reopening of a PDF between 4.5 MB and 10 MB, PDF.js rendering, issue placement and retry, contractor updates, approval and report export. Verify the same items and links in a second signed-in browser.
- Apply additive production schema changes before merging code that requires them. After merging, check the production deployment's Git SHA in Vercel and complete the same smoke test on the production URL. A subsequent successful push to `main` deploys automatically.
- Roll back application code by promoting a known-good deployment in Vercel. Maintain compatibility with the deployed schema and back up Postgres and private Storage independently before schema or data changes.
- The initial `vercel.app` address requires no purchase. For a custom domain later, use Vercel **Settings → Domains**, apply the shown DNS records, wait for HTTPS and update the Supabase Site URL and callback allowlist before retesting Google sign-in.

## Operate within the free tiers

Use Vercel Hobby for this noncommercial class deployment. Supabase Free projects can pause after low activity. Restore a paused project from the dashboard. Check database, Storage and egress totals before larger imports. The API reserves up to the bucket maximum for a pending upload, permits three pending uploads per person, and caps reservations at 100 MB per project and 800 MB across the application. Drawings can be up to 10 MiB and item photos up to 2 MiB. The next upload request removes expired reservations and their objects. Signed read URLs expire after 60 seconds. After membership removal, new signed links cannot be issued to the removed user.

## Local hosted mode

On an isolated Supabase development project, apply migrations and allow the local callback. Put the variables above in the root `.env`, add `HOSTED_WORKSPACE=true`, and run `npm run dev:server` and `npm run dev` in separate terminals. For local demo mode use `VITE_LOCAL_DEMO=true` and the existing demo instructions instead.
