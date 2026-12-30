This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Supabase admin and IP protection

Apply `supabase/schema.sql`, `supabase/visitor_profiles.sql`,
`supabase/chat_passport.sql`, `supabase/admin_dashboard.sql`,
`supabase/chat_ttl.sql`, and `supabase/messages_cleanup.sql` in the Supabase
SQL Editor. Add the Supabase service role key as
`SUPABASE_SERVICE_ROLE_KEY` in the server environment (never expose it as a
`NEXT_PUBLIC_` variable). The IP check endpoint requires this key and verifies
the signed-in Supabase user before recording their IP or checking bans.
The schema also creates the room-scoped `chat_message_reactions` table, its
participant-only RLS policies, and adds it to the `supabase_realtime`
publication. Reapply the updated schema to existing projects to enable
persisted, synchronized reactions; keep public access disabled for private
Realtime room channels.
Video reports are stored in the shared reports queue and account-block the
reported participant. Apply the updated `schema.sql`, `admin_dashboard.sql`,
`chat_ttl.sql`, and `video_matchmaking.sql` scripts in the setup order below
when deploying these changes.
To schedule message cleanup, enable `pg_cron` and run the uncommented
`cron.schedule` example at the end of `supabase/messages_cleanup.sql` once.

To bootstrap the first administrator, create a Supabase Auth user and run the
one-time insert example at the bottom of `supabase/admin_dashboard.sql` with
that user's email. Ensure the hosting proxy overwrites `x-real-ip` or
`x-forwarded-for` with the actual client address.

The admin SQL also enables permission-scoped dashboard Realtime updates and
user-facing, acknowledgeable warnings issued from reports. Reapply it after
updating the application so the warning table, RPCs, RLS policies, and
permission-scoped broadcast triggers are installed.

The same admin SQL adds dashboard-managed blocked phrases and URL domains,
database-enforced message and matchmaking limits, and seven-day analytics.
Reapply `supabase/admin_dashboard.sql` after `supabase/schema.sql` and
`supabase/visitor_profiles.sql` to install these additions; the SQL uses
idempotent table/column/policy/trigger definitions.

## Tiered matchmaking and WANAS Tree

After applying `supabase/schema.sql` and `supabase/admin_dashboard.sql`, apply
`supabase/wanas_tree.sql` in the Supabase SQL Editor. It installs deterministic
language-and-country-first matching, a same-language fallback for users where
one selected `ANY` (after both have waited), a 60-second cooldown before the
same pair can meet again, and automatic expiry of queue heartbeats after
90 seconds (expired entries are removed during matchmaking or tree refreshes).
It also installs an atomic `cancel_matchmaking()` RPC so a cancellation racing
with a successful match opens the room instead of ending it.
The fallback is enabled by default with a 15-second delay; admins with settings
permission can change both controls in `/dashboard`.
If you reapply `supabase/admin_dashboard.sql`, reapply `supabase/wanas_tree.sql`
after it so the tiered matcher remains the active function.
The System settings tab also controls maintenance, read-only mode, guest access,
and a concurrent-user cap. The cap counts unique users in the waiting queue and
active rooms; database enforcement is installed by the admin and WANAS Tree SQL.
When maintenance mode is enabled, the localized site routes show a full-screen
maintenance page with an estimated-time countdown. The localized dashboard,
API routes, and static assets remain available.
Deployments that already applied an earlier `admin_dashboard.sql` should run
`supabase/maintenance_message_fr.sql` once to add the French maintenance message
and refresh the public runtime-status RPC. New deployments get it from the
updated admin SQL.

The WANAS Tree tab is limited to admins with chat-view permission and displays
aggregate counts only. Match-rate and average-wait metrics cover the last 24
hours; rooms created before this migration have no matching metadata and are
excluded from those historical calculations.

The admin and WANAS Tree SQL files notify PostgREST to refresh its schema cache.
If the dashboard still reports missing database objects, verify the table and
RPC in the Supabase SQL Editor:

```sql
select
  to_regclass('public.blocked_content_terms') is not null as blocked_terms_ready,
  to_regprocedure('public.admin_get_wanas_tree()') is not null as wanas_tree_ready;
```

The blocked-content list requires an active admin with `can_manage_settings`;
the WANAS Tree requires `can_view_chats`; visitor profiles require
`can_view_visitor_profiles` (super admins have all permissions).
Reported IP addresses and IP-ban records require `can_ban_ips`; IP values are
redacted from the administrator activity log, including existing log entries
when `supabase/admin_dashboard.sql` is reapplied. Visitor profile and network
tables remain service-role-only for direct access; the dashboard uses a
permission-checked RPC and only includes IP values for `can_ban_ips`.
Admins with `can_view_visitor_profiles` can grant or remove a gold star from
any listed visitor profile. These changes are recorded in the admin audit log;
only the public star status is shared with a matched chat partner.

## Google AdSense

Ad rendering is disabled by default in `src/config/adsConfig.ts`. After AdSense
approves the site, add the ad unit IDs to `slotIds` and set `adsEnabled` to
`true`. The publisher script is then loaded once from the localized root layout,
and `public/ads.txt` contains the publisher authorization record. Ad units are
placed on the landing page, article, and informational pages; authentication,
dashboard, settings, chat, and active conversation views are excluded.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

### Production deployment checklist

1. Import the repository into Vercel and use the standard Next.js build command:
   `npm run build`.
2. In Vercel Project Settings → Environment Variables, configure these variables
   for Production (and Preview/Development only when needed):
   - `NEXT_PUBLIC_SUPABASE_URL`: the Supabase project URL.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the project's public/anon key.
   - `SUPABASE_SERVICE_ROLE_KEY`: the server-only service role key. Never prefix
     it with `NEXT_PUBLIC_` or expose it in client code.
   Canonical metadata, language alternates, `robots.txt`, and `sitemap.xml`
   use `https://wanas-sand.vercel.app`.
3. In the Supabase SQL Editor, apply `supabase/schema.sql`,
   `supabase/visitor_profiles.sql`, `supabase/chat_passport.sql`,
   `supabase/admin_dashboard.sql`, `supabase/chat_ttl.sql`,
   `supabase/wanas_tree.sql`, `supabase/messages_cleanup.sql`, and
   `supabase/video_matchmaking.sql`. Enable anonymous sign-ins in Supabase Auth
   and private Realtime channels for video signaling. Reapply the relevant SQL
   after application updates that change its schema or policies.
   Optional `NEXT_PUBLIC_TURN_URL`, `NEXT_PUBLIC_TURN_USERNAME`, and
   `NEXT_PUBLIC_TURN_CREDENTIAL` values configure a TURN fallback. `NEXT_PUBLIC_`
   values are exposed to browsers, so use short-lived TURN credentials rather
   than permanent secrets. For local development without a physical camera,
   set `NEXT_PUBLIC_ENABLE_FAKE_CAMERA=true`; the generated test stream is only
   enabled in development and is never used in production.
4. After the Vercel domain is available, set Supabase Authentication → URL
   Configuration → Site URL to the production origin. Add the production origin
   and any required Vercel Preview origins to the allowed Redirect URLs; keep
   localhost URLs only for local development.
5. Redeploy after setting environment variables, then verify the public site,
   guest matching, and the protected `/dashboard` route. Confirm the IP check
   endpoint is configured and that no service-role key appears in client
   bundles.

Copy `.env.example` to `.env.local` for local development and replace its
placeholders with project values. Do not commit `.env.local`.
