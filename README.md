# فيد واستفيد

Rebuild of the Fed Wastafid community app as a typed React + Capacitor app on Supabase.
The full brief lives in [`docs/HANDOFF.md`](docs/HANDOFF.md); `legacy/` is the old v11
single-file app and its SQL history, kept **for reference only** (nothing is copied from it).

## Stack

TypeScript (strict) · React + Vite · Tailwind CSS v4 · i18next (Egyptian Arabic, RTL) ·
Capacitor (Android/iOS) · vite-plugin-pwa · Supabase (Postgres, RLS, RPC, pg_cron, Edge Functions).

## Getting started

Requires Node 24 (see `.nvmrc`) and Docker for the local database.

```bash
npm install
cp .env.example .env.local   # fill in the local or fed-dev anon key
npm run dev
```

| Script                            | What it does                                         |
| --------------------------------- | ---------------------------------------------------- |
| `npm run build`                   | Typecheck + production build into `dist/`            |
| `npm run lint` / `npm run format` | ESLint (typescript-eslint strict) / Prettier         |
| `npm run db:start`                | Start local Postgres (Supabase CLI, Docker)          |
| `npm run db:reset`                | Recreate the local DB from `supabase/migrations`     |
| `npm run db:test`                 | Run pgTAP tests in `supabase/tests`                  |
| `npm run db:types`                | Regenerate `src/types/database.ts` from the local DB |
| `npm run e2e`                     | Playwright on 3 phone sizes + axe (mocked API)       |
| `npm run cap:sync`                | Copy `dist/` and plugins into `android/` and `ios/`  |

## Database

- `supabase/migrations/20261130000000_baseline.sql` is the final production schema from
  HANDOFF §6 (legacy updates 1–8) in a single, idempotent migration. RPC names, arguments,
  return shapes and error messages are unchanged so old cached clients keep working.
- Production is the Supabase project `slwjmnnbummyzrogsskq`; new work is tried on the separate
  test project first (see `docs/DATABASES.md`). Only the owner runs SQL on production.
- Never commit or paste a `service_role` key or database password. The app only uses the
  public anon key; security lives in RLS and `security definer` RPCs.

## Design tokens

Colors, radii, type scale and the system font stack from HANDOFF §9 are defined in
`src/styles/index.css` (`@theme`). Use logical utilities (`ms-`, `me-`, `ps-`, `pe-`) for RTL.

## Notifications and push

Member notifications live in `user_notifications` and are written by database triggers (link-open
and sign-up points, draw join, countdown start, win/result, refunds). The app shows them in
«الإشعارات» with an unread badge.

Push (Android/iOS app, FCM HTTP v1) is sent for the countdown start, wins, results, refunds,
«system» messages, points (at most once every 30 minutes per member) and new ads (every
registered member, at most once every 10 minutes, in waves: the 100 most recently active at once,
then +15 s per 1000 members up to 5000, the rest over 10 minutes); joining a draw stays in the app.
Each push carries the member's unread count for the number on the app icon. `pg_cron`
runs `dispatch_push()` every minute, which calls the `push-dispatch` Edge Function. It stays a
no-op until a project owner configures it once (values never go in the repo):

```sql
select vault.create_secret('https://<project-ref>.supabase.co', 'fw_project_url');
select vault.create_secret('<long random string>', 'fw_push_dispatch_secret');
```

```bash
npx supabase secrets set PUSH_DISPATCH_SECRET=<same long random string>
npx supabase secrets set FCM_SERVICE_ACCOUNT="$(cat firebase-service-account.json)"
npx supabase functions deploy push-dispatch --no-verify-jwt
```

The Firebase service account comes from the Firebase console (Project settings → Service
accounts). Native push stays off in the app until `VITE_NATIVE_PUSH=true` (see
[`docs/RELEASE.md`](docs/RELEASE.md)); the web app shows every notification in-app.

## Publishing

- **Web (PWA):** Cloudflare Pages builds `main` and serves it at <https://rontab.com/>
  (`npm run build`, output `dist`, `NODE_VERSION=24`). `public/_headers` sets caching.
- **Old addresses:** `.github/workflows/pages.yml` publishes `deploy/github-pages-redirect/` to the
  former GitHub Pages address, and `deploy/legacy-redirect/` replaces the old site's files: both
  forward every link parameter and carry the member's session to rontab.com.
- **Android:** CI builds a debug APK on every push (artifact `fed-wastafid-debug-apk`).
- **iOS:** the Xcode project is in `ios/`; building needs a Mac with Xcode.
- Icons and splash screens are generated from `assets/` with
  `npx @capacitor/assets@4 generate --android --ios`.

The full step-by-step release guide and the HANDOFF §12 checklist are in
[`docs/RELEASE.md`](docs/RELEASE.md).
