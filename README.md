# Vortex Academy – Weekly Reports (website)

Static website (no build step). Data, logins and access rules live in the Supabase project "vortex SC" (tables acad_*).

## Deploy on Vercel
1. Push this folder to a new GitHub repository (e.g. vortex-academy-reports).
2. In Vercel: Add New → Project → import the repository.
3. Framework preset: **Other**. Leave build command and output directory empty. Click Deploy.

## First sign-in
Open the site → "First-time setup for the academy admin" → enter the one-time setup code, your name, email and a password.
Then: Admin settings → Logo & mascots (upload logo + 5 mascots) and People & logins (create coach logins).

Last deployed: 12 Oct 2026 – shared coaches and report notifications.

## Phone alerts
Alerts reach a phone with the app closed: `acad_notifications` → a database job every minute → the `acad-push` function → the browser's push service → `sw.js`.
The database part is in `supabase/migrations/`, the function in `supabase/functions/acad-push/` (deploy it with JWT verification off).
Each person turns alerts on once per device, under the bell. On an iPhone the app must first be added to the Home Screen.

## Outside services and scripts
`vercel.json` sends a content policy: the browser only runs scripts from this site and only talks to this site and Supabase.
Libraries live in `vendor/` and fonts in `fonts/` (the version is in the file name, because both are cached for a year). A new outside service must be added to the policy, or the browser blocks it without a message on screen. Inline scripts and `onclick=` attributes don't run.
