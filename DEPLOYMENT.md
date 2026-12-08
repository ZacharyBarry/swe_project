# Deploy UMBC Punch List

GitHub production branch is `main`. Vercel hosts Vite and the same-origin Express API. Supabase provides email and password authentication, durable project data, and private Storage. The browser-only demo is available in local development.

## Prepare Supabase and create accounts

1. Create a new Supabase Free project. Apply every SQL migration in `supabase/migrations` in filename order with `supabase link --project-ref <production-ref>` and `supabase db push` from the repository root. The base migration creates the database without sample projects.
2. In Supabase → Authentication → Sign In / Providers, enable **Email**, disable **Allow new users to sign up**, and disable unused providers. Hosted preview deployments should use a separate Supabase project.
3. In **Authentication → Users → Add user → Create new user**, enter the intended owner's email and a strong password. Enable **Auto Confirm User** and create the account. This is the only account that needs to be created in the Supabase dashboard. The application provisions teammates directly.
4. In **Authentication → Users**, copy the owner's **User UID**. Run the following in the SQL Editor for that same Supabase project, substituting the UID.
   ```sql
   insert into public.workspace_admins(user_id)
   values ('<verified-supabase-user-uuid>')
   on conflict do nothing;
   ```
   Sign in to the app with the owner's email and password. Create the first project, then open **Users → Create account**. Enter each teammate's email, initial password, and role. Share credentials privately. Use **Grant access** when the teammate already has a Punch List account. The project role controls uploads, edits, assignment, progress and approval.

## Import the GitHub repository in Vercel

Import `ZacharyBarry/swe_project`. Select the repository root, Vite, Node 24.x and `main` as the production branch. The checked-in configuration uses `npm ci`, `npm run build`, and `dist`. When connecting a project before the feature PR merges, use an isolated Preview configuration to test the feature branch.

| Variable | Set to |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser publishable key |
| `SUPABASE_URL` | The same Supabase project URL for the API |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key |

Keep production credentials scoped to the Production environment. Do not put the secret key in GitHub, logs, or a `VITE_*` variable. A deployment will pick up changed environment variables after redeploying.

## Account access rollout

Apply `202612080002_project_access.sql` and `202612080003_item_activity.sql` in order before deploying the release code. The code reads the new project, profile, sheet and discussion columns during normal use. Take and verify a database and private-file backup before the hosted rollout. The first migration fixes account provisioning. It isolates the confirmed-email lookup in a function available to the server service role. In **Users → Invite teammate**, choose the role and copy either the one-time link or a ready-to-send email. Send it privately to the invited address. The recipient sets their own password. Existing Punch List users can be added through **Grant access**. No SMTP setup is required. A signed-in user can change their own password from the profile menu. A workspace administrator who also owns the project can require a member to choose a new password on their next sign-in. If the person forgot their current password, send the generated recovery link privately after verifying their identity. If a link expires before use, generate another one.

## Verify and release

- The `main` branch requires the `verify` job from the **Checks** workflow. It builds, runs the application tests and applies the migrations and policy checks to a fresh PostgreSQL service. The PostgreSQL service uses minimal stand-ins for Supabase-managed schemas. Verify hosted Auth and Storage on the trusted preview independently.
- Before merging, open the preview and check `/api/health`, email and password sign-in, role-based access, browser refresh, signed upload and reopening of a PDF between 4.5 MB and 10 MB, PDF.js rendering, issue placement and retry, contractor updates, approval and report export. Verify the same items and links in a second signed-in browser.
- Apply additive production schema changes before merging code that requires them. After merging, check the production deployment's Git SHA in Vercel and complete the same smoke test on the production URL. A subsequent successful push to `main` deploys automatically.
- Roll back application code by promoting a known-good deployment in Vercel. Maintain compatibility with the deployed schema and back up Postgres and private Storage independently before schema or data changes.
- The initial `vercel.app` address requires no purchase. For a custom domain later, use Vercel **Settings → Domains**, apply the shown DNS records, wait for HTTPS, and retest email and password sign-in.

## Operate within the free tiers

Use Vercel Hobby for this noncommercial class deployment. Supabase Free projects can pause after low activity. Restore a paused project from the dashboard. Check database, Storage and egress totals before larger imports. The API reserves up to the bucket maximum for a pending upload, permits three pending uploads per person, and caps reservations at 100 MB per project and 800 MB across the application. Drawings can be up to 10 MiB and item photos up to 2 MiB. The next upload request removes expired reservations and their objects. Signed read URLs expire after 60 seconds. After membership removal, new signed links cannot be issued to the removed user.

## Local hosted mode

On an isolated Supabase development project, apply migrations and create confirmed development accounts. Put the variables above in the root `.env`, add `HOSTED_WORKSPACE=true`, and run `npm run dev:server` and `npm run dev` in separate terminals. For local demo mode use `VITE_LOCAL_DEMO=true` and the existing demo instructions instead.
