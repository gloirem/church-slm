# Database & security — Phase 1 foundation, Phase 2 website and CMS

Multi-tenant PostgreSQL schema for the Church Digital Ecosystem on Supabase: many
churches (organizations) in one database, each on a **plan** that switches
**modules** on or off. Design reference: `02-database-security.md` §1, §2.1–2.3,
§2.14, §4, §5, §6, §8. Pilot tenant: Salt and Light Ministries (SLM).

Developed and tested against a throwaway local PostgreSQL 16 cluster. On
19 December 2026 the 16 migrations and both seed files were applied, unchanged,
to the hosted project `slm-eglise` (PostgreSQL 17), and the pilot church's
content was imported — see "Applied to the hosted project" below.

```
supabase/
  migrations/   16 ordered SQL migrations: 1001xx–1009xx Phase 1, 1100xx–1103xx Phase 2,
                1200xx–1201xx Phase 2 gaps (homepage sections, end times, public branches …)
  import/       slm_content.sql — the pilot church's website content (generated, idempotent)
  seed/         reference data (permissions, roles, plans) + SLM pilot organization
  storage/      storage_policies.NOT_APPLIED.sql — intended bucket policies, never run
  types/        database.ts — hand-written stand-in for the generated TypeScript types
  tests/        run.sh + SQL: Supabase stand-in, fixtures, 535 assertions
                (rls.test.sql = Phase 1, cms.test.sql = Phase 2, gaps.test.sql = Phase 2 gaps,
                images.test.sql = Phase 2b)
```

Now **31 tables**, all with RLS, **90 policies** (46 Phase 1 + 40 Phase 2 + 4 on
`website_sections`).
Phase 2 is described in its own section below; the Phase 1 text is unchanged
except where Phase 2 changed a fact (marked *Phase 2:*).

## What is in Phase 1

**19 tables**, all with RLS enabled, **46 policies**, every policy `TO authenticated`.

| Area | Tables |
|---|---|
| Platform | `currencies`, `modules`, `plans`, `plan_modules` |
| Tenants | `organizations`, `organization_subscriptions` |
| Structure | `regions`, `branches`, `settings` |
| Identity | `profiles` (1:1 `auth.users`), `persons` |
| Access | `permissions`, `roles`, `role_permissions`, `role_assignments`, `invitations` |
| Governance | `consent_records`, `audit_logs`, `access_logs` (all append-only) |

`modules` is one table more than the brief listed: `plan_modules` and
`permissions` both reference module codes and needed a catalogue to point at.

### How access is decided

1. **Who are you?** `auth.uid()` → `profiles`. A suspended profile gets nothing.
2. **What do you hold?** Live rows of `role_assignments` (not revoked, inside
   `valid_from`/`valid_to`) → role → `role_permissions`. Never the JWT, so a
   revocation applies to the very next query.
3. **Is it switched on?** Each permission belongs to a module; if the
   organization's live subscription does not include it, the permission is not
   effective. `core` modules are always on.
4. **Where?** The assignment's scope: organization → all its branches,
   region → its branches, branch → itself. Expansion lives in `app.branch_ids()`.

Helpers (schema `app`, `STABLE SECURITY DEFINER`, `search_path = ''`):
`org_ids()`, `branch_ids(permission)`, `region_ids(permission)`,
`permission_org_ids(permission)`, `my_person_ids()`, `has_permission(...)`,
`is_module_enabled(org, module)`, `can_grant(...)`. Policies call them as
`(select app.fn(...))::uuid[]` so they are evaluated once per statement
(checked with `EXPLAIN`: they appear as InitPlans).

### Rules worth knowing before building screens

- **Platform Super Administrator** creates/suspends organizations and manages
  plans and subscriptions. It cannot read persons, branches, settings, consent,
  tenant roles, tenant audit — nothing of a church. A login cannot hold platform
  and church assignments at the same time.
- **Tenant bootstrap:** a platform administrator may send exactly one
  invitation, for the Organization Administrator role, to an organization that
  has no assignment yet. That person then creates the headquarters branch.
- **Nobody assigns a role to themself**, edits their own assignment, or grants a
  role containing a permission they do not hold at that scope. Assignments are
  immutable facts: to change one, revoke it and grant a new one. Revocation is final.
- **Custom roles** (module `custom_roles`) may contain only permissions their
  editor holds at organization scope. System roles are read-only to tenants.
- **Own record:** a person linked to a login can read their `persons` row and
  edit contact details, but not their branch, login link, type or archive state.
- **Not signed in (`anon`):** no access to any Phase 1 table. One RPC,
  `resolve_organization(p_slug)`, returns `id, slug, name, default_locale` of an
  active organization (reasons for an RPC rather than a view are in
  `migrations/20261219100900_rpc.sql`). *Phase 2:* anon may also read published
  website content and call `submit_contact_inquiry` — see below.
- **`service_role` bypasses all of this.** Server-side only.

### Seed

- `seed/01_reference.sql` — currencies USD and CDF; 15 modules; 27 permissions;
  **11 system roles** (Super Administrator, Organization Administrator, Senior
  Pastor, Headquarters Administrator, Regional Overseer, Branch Pastor, Branch
  Administrator, Member, and from Phase 2 Website Author, Website Editor,
  Website Publisher). The other 14 roles of the design arrive with their
  domain tables. Four plans with neutral codes `entry`, `essential`, `growth`,
  `network` — **PROPOSED, unpriced**; the module split is a working proposal.
- `seed/02_pilot_slm.sql` — organization `slm` with one headquarters branch on an
  open-ended trial of `network`. **Placeholder values only**: no address, phone,
  service time, person or user is seeded; slug, locale, timezone, currency and
  plan are to be confirmed. *Phase 2:* plus one **empty**
  `organization_public_profiles` row for SLM (no content invented).

Both files are idempotent (the test run applies them twice).

## Running the tests

```bash
supabase/tests/run.sh            # PASS/FAIL per test, summary, exit 1 on any failure
VERBOSE=1 supabase/tests/run.sh  # also show migration and seed output
KEEP_DB=1 supabase/tests/run.sh  # leave the cluster running and print how to connect
```

Requirements: PostgreSQL **server** binaries (`initdb`, `pg_ctl`) and `psql`,
version 15 or newer. Found on `PATH` or under `/usr/lib/postgresql/*/bin`;
otherwise set `PG_BIN`. No Docker, no network: the script creates a cluster in
`/tmp`, reachable through a Unix socket only, and deletes it on exit. When run
as root it starts the server as the `postgres` OS user (override: `PG_OS_USER`).

What it does: (1) creates a stand-in for Supabase (`tests/sql/00_supabase_stub.sql`:
roles `anon`, `authenticated`, `service_role`, a non-superuser `postgres`,
`auth.users`, `auth.uid()`, `auth.jwt()`, and Supabase's permissive default
grants); (2) applies every migration **as the non-superuser `postgres`**;
(3) applies the seed twice; (4) loads fixtures — two organizations, two branches
each, fifteen logins — and defines `tests.cms_setup()` (Phase 2 fixtures, called
inside each CMS test block and rolled back with it); (5) runs
`tests/rls.test.sql`, `tests/cms.test.sql`, then `tests/gaps.test.sql` as
`authenticated` / `anon`.

The superuser is used for fixture setup only. A few assertions are marked
`(owner, no RLS)`: they test constraints and triggers (composite foreign keys,
append-only tables), where the point is that even the owner is refused.

Coverage test: section A fails if any table in `public` lacks RLS or has no
policy, or if a `SECURITY DEFINER` function has no fixed `search_path`. Since
Phase 2 it also pins the public surface to an explicit list: `anon` may hold
`SELECT` on the ten public-content tables (nine of Phase 2 plus
`website_sections`) and nothing else; only the ten `<table>_public_select`
policies may name `anon`; `anon` may execute exactly `resolve_organization`,
`submit_contact_inquiry`, `public_branches` and `app.public_org_ids`.
Anything added outside that list fails A04–A06.

The suite was also run against ten deliberately weakened variants (for example
"persons readable by anyone", "self-assignment allowed", "modules always on");
each one made tests fail. Phase 2 added eleven more (public policy ignoring
status / module / `publish_at`, authors editing any draft, workflow guard off,
`skip_review` always on, publishing with `cms.view` only, consent not required,
inquiries readable with `cms.view`, revisions not append-only, branch scope
ignored); each one made tests fail too. The gap migrations added seven
(sections public whatever `is_visible`, sections writable with `cms.view`,
DELETE granted on sections, branch listing ignoring status / the module,
`my_permissions` ignoring the organization, end time unchecked); each one made
tests fail.

**When adding a table:** enable RLS, add policies, grant verbs to
`authenticated` explicitly (and to `service_role`), index every column a policy
uses, attach `zz_stamp`, `audit` and `lock_tenant_key` triggers, add tests.

## What is in Phase 2 — website and CMS

Contract: `docs/phase-2-contract.md`. Design: §2.12, §6.2 (tier T0), §7.1.

**11 tables, 40 policies, 1 enum (`content_status`), 2 public functions.**

| Kind | Tables | Module |
|---|---|---|
| Workflow content (`status`) | `website_pages`, `announcements` | `website` |
| | `sermon_series`, `sermons` | `sermons` (new module) |
| | `events` | `events` |
| Live at once (no review) | `organization_public_profiles`, `website_navigation`, `service_schedules`, `media_assets` | `website` |
| Personal data | `contact_inquiries` | `website` |
| History (append-only) | `content_revisions` | — |

### Who reads what

- **The public** (`anon`, and any signed-in user): rows that are
  `status = 'published'`, not archived, with `publish_at` null or past
  (`website_pages`), of an **active** organization whose **plan includes the
  module**. For tables without a workflow the row condition is `is_visible`
  (navigation), `is_active` (service times), `is_public` and not archived
  (media); the public profile is public as a whole. `events` additionally need
  `is_public`. A lapsed subscription or a suspended organization takes the
  whole site offline at the next query.
- **Staff** with `cms.view` see every status inside their scope:
  `branch_id is null` (organization-wide) needs the permission at organization
  scope, a branch row needs it for that branch.
- **Nobody** reads `contact_inquiries` without `inquiries.view`; `anon` never.

### Who writes what

| Permission | Allows |
|---|---|
| `cms.create` | add drafts and media; edit and submit **your own** drafts |
| `cms.edit` | edit **any** draft in scope, submit it |
| `cms.approve` | approve what is in review, or send it back |
| `cms.publish` | publish / unpublish; write navigation, service times, public profile |
| `cms.archive` | archive and restore |
| `inquiries.view` / `inquiries.manage` | read / follow up contact form submissions |

Roles (seed): Website Author = view, create · Website Editor = view, create,
edit, approve · Website Publisher = view, publish, archive · Organization
Administrator = all eight. **PROPOSED**, to confirm: Senior Pastor `cms.view`,
`inquiries.view`; Headquarters Administrator `cms.view`, `inquiries.*`; Branch
Administrator `inquiries.*`; Branch Pastor `inquiries.view`.

Rules worth knowing before building screens:

- **Content is editable only while it is a draft.** What was approved is what
  gets published. To correct a published page: unpublish (→ draft), edit, publish.
- **`status`, `published_at`, `archived_at` change only through
  `set_content_status(entity_table, entity_id, new_status)`**. A direct update is
  refused twice: by the policy (`WITH CHECK status = 'draft'`) and by the guard
  trigger. New rows are always drafts.
- **Workflow** (full table in `migrations/20261219110300_cms_rpc.sql`):
  draft → in_review → approved → published → archived; in_review / approved /
  published → draft (send back, unpublish); archived → draft (restore, never
  straight back to public); draft → published only for a publisher when the
  **organization-wide** setting `cms.skip_review` is `true` (a branch-level row
  of that key is ignored). The setting is written with `settings.manage`.
- Every status change writes one `content_revisions` row (action, from, to,
  actor, snapshot of the row) — nobody can update, delete or insert them by hand.
- **No DELETE on content**: archive. Navigation and service times can be deleted.
- **Scheduled publishing**: publish a page with `publish_at` in the future; it
  becomes public when due, without a job.
- **Announcements**: `starts_at` / `ends_at` are not enforced by RLS (the
  contract's public rule is status only) — the page must apply the window.
- **Inquiries** enter only through `submit_contact_inquiry(org_slug, kind, name,
  email, phone, message, locale, consent)`; staff can change `status` and
  `handled_by` (to themself or null) and nothing else. `branch_id` is null on
  arrival (the form has no branch), so they are visible at organization scope
  until someone routes them — there is no API path to set the branch yet.
  Errors: SQLSTATE `22023` with a stable message key (`consent_required`,
  `invalid_email`, …; list in `types/database.ts`), or `PT429`
  (`too_many_requests`).
- The audit log records that an inquiry arrived and who handled it, **not** the
  name, e-mail, phone or message (the log is append-only and could not be erased).
- Database checks that protect the public site: bilingual fields accept only
  `fr` / `en` text keys; navigation `href` only `/path`, `https://`, `mailto:`,
  `tel:`; sermon media only `https://`; media types from a fixed list without
  SVG; `media_assets.storage_path` must start with the organization's id.
  Markdown sanitising is the server's job — the database stores text.

### Additions to and departures from the contract

Nothing was renamed or removed. Added: `published_at` on `sermon_series`,
`announcements`, `events` (so one function serves all five tables);
`archived_at` on the five workflow tables and `media_assets`; `branch_id` on
`content_revisions` (lets branch staff read their own history). Left out:
`updated_at` / `updated_by` on `content_revisions` (never updated).
`organization_public_profiles` has no `id` (its key is `organization_id`, as the
contract says). `events.is_public = false` hides a published event from the
public. `set_content_status` returns the new status;
`submit_contact_inquiry` returns nothing.

### Storage and types

- `storage/storage_policies.NOT_APPLIED.sql`: intended `public-media` and
  `org-files` buckets and `storage.objects` policies. **Never executed** (the
  local cluster has no `storage` schema). Verify against current Supabase docs.
- `types/database.ts`: hand-written stand-in, column lists read from the local
  test database. Replace with `supabase gen types typescript` once a project exists.

## Phase 2 gaps — homepage sections, end times, public branches, permissions

Migrations `20261219120000_website_sections_and_gaps.sql` and
`20261219120100_website_sections_rls_and_rpc.sql`. The reasons for each choice
are in the comments of those files; the shapes are in `docs/phase-2-contract.md`.

- **`website_sections`** — one row per homepage section and church (`code`,
  `content jsonb`, `position`, `is_visible`). One table rather than eight, or
  thirty columns on the profile: each section has its own shape, there is one
  row per church, and a new block must not need a migration. Same pattern as
  navigation: no review step, public when `is_visible`, staff read with
  `cms.view`, insert / update with `cms.publish` at organization scope, **no
  DELETE** (hide it), audited. The database bounds the content (an object,
  60 000 characters, 5 000 per text); the app owns its shape per code.
- **`organization_public_profiles`**: `address_i18n`, `landmark`,
  `pastor_name_i18n` (bilingual). The text columns `address` / `pastor_name`
  stay as the fallback; the CMS keeps them in step.
- **`service_schedules.end_time`** (optional, later than the start).
  **`events.is_all_day`**.
- **`public_branches(org_slug)`** — anon. The five public columns of active,
  non-archived branches of an active organization with a website. A function,
  not a view: fixed column list, no listing of every church, and `branches`
  itself stays closed to visitors.
- **`my_permissions(org_id)`** — signed-in. The caller's effective permission
  codes and scopes in one organization, from the same `app.my_grants()` the
  policies use. For display; RLS still decides.
- `resolve_organization` keeps its applied argument name `p_slug`; the contract
  now says so.

### Importing the pilot church's content

`import/slm_content.sql` is generated from `content/slm/site-content.json` by
`node scripts/build-slm-import.mjs` (a unit test fails if the file is stale or
differs from what the app serves without a database). Run it as `postgres`
after the migrations and the seed; a second run changes no row.

It loads the public profile and contacts, the two service times with their end,
the eight homepage sections (NURU and its two issues are in `magazine`), the
latest message as a sermon and the prayer marathon as a public all-day event.
**Publication:** `set_content_status()` needs a signed-in publisher and no user
exists, so the import — a back-office session, which the workflow guard trusts —
writes the same fields the function writes (`status = 'published'`,
`published_at = now()`) and the same `content_revisions` row (`publish`,
draft → published, snapshot, actor null). On a later run an existing sermon or
event keeps the status staff gave it. Not loaded, for lack of a column: the end
of the message's date range (30 October 2026; `preached_on` holds the first day).

## Applied to the hosted project (19 December 2026)

Project `slm-eglise`, PostgreSQL 17.12. Applied unchanged and in order: the 14
migrations and two seed files (earlier the same day), then the two gap
migrations (recorded as `website_sections_and_gaps` and
`website_sections_rls_and_rpc`) and `import/slm_content.sql`.

Checked there with read-only queries:

- Row fingerprints (md5 of every imported column) are identical to a local
  database loaded from the same file: profile, 2 service times, 8 sections,
  1 sermon, 1 event, 2 revisions.
- As `anon` (`set local role anon`, rolled back): SLM's profile, both service
  times, the eight sections, the published sermon and event and the branch
  listing are readable; every one of the 21 non-public tables answers
  "permission denied" (`contact_inquiries`, `content_revisions`, `branches`,
  `organizations`, roles, logs …); `my_permissions` and `set_content_status`
  are not executable.
- The public surface matches test A04–A06: `SELECT` on the ten public-content
  tables, ten policies naming `anon`, four executable functions.

Not checked on the hosted project: the 499-test suite itself (it needs fixture
users and organizations, which were not created there); a draft staying hidden
(the project holds no draft, hidden section or inquiry yet — the rule is proven
locally by sections N, S and T); anything through the Data API or the app,
which is not connected. Security advisor findings are listed in
`DEVELOPMENT_STATUS.md`.

## Phase 2b — static media paths, event images, main services (19 December 2026)

Migration `20261219130000_media_static_paths_event_images_gatherings.sql` (17 migrations now; no new
table, policy or grant):

- **`media_assets.static_path`** — INTERIM home of a file while Storage is not live: a path below
  `/churches/<organization slug>/` among the static files deployed with the site. Checked shape (no
  scheme, no `..`, no query string, image or PDF extension); a trigger refuses another church's folder
  and refuses any API user who sets or changes it (back office only; staff may clear it).
- **`events.image_media_id`** — poster or photo, composite foreign key to the same organization's media.
- **`service_schedules.is_main`** (default true) — false for weekly gatherings that are not main services.

Tests: `tests/images.test.sql` (W01–W24, X01–X12), fixtures `tests/sql/05_images_fixtures.sql`:
535 assertions in all. `types/database.ts` carries the three columns.

**Import.** `import/slm_content.sql` is now generated from three files (`content/slm/site-content.json`,
`archive-content.json`, `media.json`) through `scripts/slm-rows.mjs`, the mapping the site itself uses
without a database. It loads 25 media rows, the profile with logo and homepage photo, 11 schedules,
10 sections, 2 series, 4 messages, 5 events, 11 pages, and archives the superseded one-line message
(history row `archive`). Run twice locally: the second run changes no row and writes no audit line.

**Applied to `slm-eglise`** the same day: the migration unchanged (`media_static_paths_event_images_gatherings`),
then the import, sent statement by statement through the SQL tool (the file is 96 kB; the four section
rows that had not changed were not re-sent). Checked there:

- md5 fingerprints of every imported column, table by table (media, profile, schedules, sections,
  series, sermons, events, pages, revisions), are identical to a local database loaded from the file.
- As `anon`, in a rolled-back transaction: 25 media rows, the profile with logo and photo resolved,
  11 schedules (2 main, 9 other), 10 sections, 2 series, 4 sermons (the archived one is not visible),
  5 events (4 with an image), 11 pages are readable; the 21 non-public tables answer "permission
  denied"; `my_permissions` is not executable; an update of `media_assets` is refused.

Not done there: the security and performance advisors were not re-run after this migration; the
535-test suite itself runs locally only.

## Applying to another project

Suggested sequence, to confirm against the CLI version in use:

1. `supabase init` (if `supabase/config.toml` does not exist yet), then set
   `[db.seed] sql_paths = ['./seed/*.sql']`; the default is `supabase/seed.sql`.
2. Check **API settings → exposed schemas**: `app` must not be listed.
3. Local rehearsal on the real Supabase image: `supabase start` /
   `supabase db reset` (migrations, then seed).
4. `supabase link --project-ref <ref>`, `supabase db push --dry-run`, then
   `supabase db push`. Only unapplied migrations run; history is kept in
   `supabase_migrations.schema_migrations`.
5. **Seed in production.** Seed files run on `supabase start` and
   `supabase db reset` only, not on `db push`. `01_reference.sql` is required in
   production (policies refer to its permission codes); `02_pilot_slm.sql` once.
   Apply them deliberately — SQL editor or `psql` as `postgres`.
6. Create the first platform administrator. No API path can do this (by design).
   Once, in the SQL editor, after that person has signed up:
   ```sql
   insert into public.role_assignments (profile_id, role_id, scope_type)
   select '<auth user id>', id, 'platform' from public.roles where code = 'super_administrator';
   ```
7. Import the church's content if there is a file for it (`import/`), then run
   the Supabase security and performance advisors and review every finding.
8. Never edit an applied migration; add a new one.

## Assumed about Supabase, not verified here

Marked **verify against current Supabase docs**. Items 1–3 were read in the docs
on 2026-12-19 but not exercised on a real project.

1. *Default privileges.* On existing projects new `public` tables and functions
   are auto-granted to `anon`, `authenticated`, `service_role`; the platform is
   moving to revoke these by default
   (<https://supabase.com/docs/guides/api/securing-your-api>). The migrations
   assume neither: they revoke the defaults and grant explicitly, `service_role`
   included. Verify that `alter default privileges` without `FOR ROLE` targets
   the role that runs migrations (assumed `postgres`).
2. *Request headers.* `current_setting('request.headers', true)` is JSON and
   carries `x-forwarded-for` (same page). Whether an `x-request-id` header is
   present is unverified; `audit_logs.request_id` is null without it.
3. *Seeding.* `[db.seed] sql_paths` and "seed runs on start/reset only"
   (<https://supabase.com/docs/guides/local-development/seeding-your-database>).
   Whether `db push` has a seed option in the CLI version used is unverified.
4. *Owner bypass.* Migrations run as `postgres`, which owns the tables and is
   therefore not subject to their RLS, so the `SECURITY DEFINER` helpers can
   read `role_assignments`. Locally this was tested with a `postgres` role that
   is neither superuser nor `BYPASSRLS`. Do not add `FORCE ROW LEVEL SECURITY`.
5. *Role switching.* The Data API runs requests as `authenticated` or `anon`
   (`current_user`). `app.is_api_user()` relies on it for the column guards. A
   custom Postgres role named in a JWT `role` claim would not be covered.
6. *`auth` schema.* `auth.uid()` returns the JWT `sub` and null for the service
   key; `postgres` may create a trigger on `auth.users`, reference it by
   foreign key and read `email` / `email_confirmed_at`; e-mail addresses are
   stored lower-case. `profiles.id … on delete restrict` will block deleting an
   auth user from the dashboard until the profile is handled.
7. *Invitation acceptance* trusts `auth.users.email_confirmed_at`. Verify the
   project's "Confirm email" setting and each enabled sign-in provider.
8. *Exposed schemas.* Only `public` (and `graphql_public`) are exposed; `app` is
   not. Functions in `public` are callable as `/rpc/<name>` by roles holding
   `EXECUTE` — here `resolve_organization` and `accept_invitation` only.
9. *Extensions.* `pg_trgm` can be created in schema `extensions` by `postgres`.
10. *PostgreSQL 17.* Production is 17.12 and every migration applied there
    without change; the test suite itself ran on 16.15 only.
11. *Migration naming* `<14-digit timestamp>_<name>.sql` under `supabase/migrations`.
12. *Advisors* may flag items that are intentional (for example policies with
    `using ((select app.is_active()))` on reference tables). Review, do not mute.
13. *Rate limiting* of the two public RPCs is left to the platform/gateway.
14. *Region.* Frankfurt is assumed available (`eu-central-1`); data-residency
    requirements are a legal question (design §9.15).
15. *Realtime, GraphQL* are not configured or considered. *Storage:* policies
    are drafted but never run (`storage/storage_policies.NOT_APPLIED.sql`).
16. *Custom Access Token hook* is not used; no authorisation data is in the JWT.
17. *(Phase 2) Policies naming two roles.* `… for select to anon, authenticated`
    behaves on Supabase as on plain PostgreSQL, and `anon` may be granted
    `USAGE` on the non-exposed schema `app` to evaluate `app.public_org_ids()`.
18. *(Phase 2) Named RPC arguments.* The Data API passes JSON keys as argument
    names, so the functions use the contract's names (`org_slug`, `kind`, …,
    `entity_table`, …) and omitted keys take the SQL defaults.
19. *(Phase 2) `PT429`.* PostgREST maps a raised SQLSTATE `PTxyz` to HTTP status
    `xyz`; `22023` is expected to surface as HTTP 400 with the message as text.
20. *(Phase 2) Rate limiting.* The per-organization cap in
    `submit_contact_inquiry` only stops a flood from filling the table, and lets
    one attacker block a church's form for a minute. Per-IP limits, CAPTCHA /
    bot scoring belong at the edge (CDN, gateway or the Next.js server action).
21. *(Phase 2) Public API caching / Realtime.* If responses are cached or
    Realtime is enabled on content tables, unpublishing must also purge them.

## Not done in Phase 1

- `audit_logs` is not partitioned by month (design §4 recommends it).
- No column-level protection for sensitive `persons` columns (date of birth,
  address); design §6.2 foresees a restricted view or column grants.
- `persons.export` is in the catalogue but only an export function can enforce it.
- Nothing writes `access_logs` yet (logins, exports) — server-side work.
- Suspending a login (`profiles.status`) has no API path; back-office only.
- No protection against an organization revoking its last administrator.
- Platform staff cannot read the audit rows of their own tenant actions
  (create/suspend organization): those rows belong to the organization.
- `ministry_id` on `role_assignments` is a plain uuid; ministry scope grants
  nothing until the ministries table exists.
- `persons.household_id` / `photo_document_id`, `care_assignments`,
  `platform_settings`, small groups: later phases.
- Timezone names are not validated by the database.
- Not wired into CI; no pgTAP / `supabase test db` variant.

## Not done in Phase 2

- `website_sections.content` is not validated per section code by the database
  (the app does it); `position` is stored but the homepage layout is fixed.
- `public_branches` returns `service_times` as the free-form jsonb of the
  `branches` table; nothing defines its shape yet. Branches have no city column.
- `my_permissions` does not return the `cms.skip_review` setting (the app still
  reads `settings`, which needs `settings.view`).
- Storage buckets and policies are not applied or tested.
- No retention or erasure job for `contact_inquiries` (personal data kept until
  someone removes it back-office); no API path to route an inquiry to a branch.
- No link between an inquiry and `consent_records` / `persons` (visitor follow-up
  is a later phase).
- Content edits are in `audit_logs` (changed columns), not in
  `content_revisions`, which records status changes only. No "restore this
  version" function.
- Nothing prevents the same person from writing, approving and publishing if
  they hold all the roles (no four-eyes rule).
- `created_by` / `updated_by` (staff login ids) are readable on public rows; hide
  them with column grants if that matters (then `select *` fails for anon).
- Page slugs are not checked against the app's fixed routes (`/sermons`, …).
- Event registration (`capacity`, `registration_open`) is stored, not enforced.
- No full-text search index on content.

## Open questions for the owner

1. Plan → module mapping and prices (seeded as PROPOSED, unpriced).
2. SLM pilot: plan, slug, default locale, timezone, base currency.
3. Lapsed subscription: currently `core` (structure, access, audit) stays on
   and everything else switches off; `past_due` counts as lapsed. Grace period?
4. Suspended organization: its users currently see nothing at all. Intended?
5. Platform staff and church accounts are separate logins. Acceptable?
6. Bootstrap by invitation from the platform administrator. Acceptable?
7. Only the Organization Administrator can grant roles by default (design
   matrix). Should Branch Administrators invite users for their branch?
8. Every member of a church can list its branches and regions. Acceptable?
9. *(Phase 2)* `sermons` is a new module, PROPOSED in every plan from `entry`
   (like `website`); `events` stays from `essential`. Confirm.
10. *(Phase 2)* Should published content be editable in place by a publisher
    (typo fixes), instead of unpublish → edit → publish?
11. *(Phase 2)* Who besides the Organization Administrator should read and
    follow up contact inquiries (seeded: see the PROPOSED list above)?
12. *(Phase 2)* May one person approve and publish their own text?
13. *(Phase 2)* Must the French version be mandatory? Today either language is
    enough for a required bilingual field.
14. *(Phase 2)* How long are contact inquiries kept?
