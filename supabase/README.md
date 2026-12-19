# Database & security — Phase 1 foundation

Multi-tenant PostgreSQL schema for the Church Digital Ecosystem on Supabase: many
churches (organizations) in one database, each on a **plan** that switches
**modules** on or off. Design reference: `02-database-security.md` §1, §2.1–2.3,
§2.14, §4, §5, §6, §8. Pilot tenant: Salt and Light Ministries (SLM).

Nothing here has been applied to a hosted Supabase project. Everything was
developed and tested against a throwaway local PostgreSQL 16 cluster.

```
supabase/
  migrations/   10 ordered SQL migrations (schema, helpers, guards, RLS, RPCs)
  seed/         reference data (permissions, roles, plans) + SLM pilot organization
  tests/        run.sh + SQL: Supabase stand-in, fixtures, 220 RLS assertions
```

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
- **Not signed in (`anon`):** no table access at all. One RPC,
  `resolve_organization(slug)`, returns `id, slug, name, default_locale` of an
  active organization (reasons for an RPC rather than a view are in
  `migrations/20261219100900_rpc.sql`).
- **`service_role` bypasses all of this.** Server-side only.

### Seed

- `seed/01_reference.sql` — currencies USD and CDF; 14 modules; 19 permissions;
  **8 system roles** (Super Administrator, Organization Administrator, Senior
  Pastor, Headquarters Administrator, Regional Overseer, Branch Pastor, Branch
  Administrator, Member). The other 17 roles of the design arrive with their
  domain tables. Four plans with neutral codes `entry`, `essential`, `growth`,
  `network` — **PROPOSED, unpriced**; the module split is a working proposal.
- `seed/02_pilot_slm.sql` — organization `slm` with one headquarters branch on an
  open-ended trial of `network`. **Placeholder values only**: no address, phone,
  service time, person or user is seeded; slug, locale, timezone, currency and
  plan are to be confirmed.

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
each, fifteen logins; (5) runs `tests/rls.test.sql` as `authenticated` / `anon`.

The superuser is used for fixture setup only. A few assertions are marked
`(owner, no RLS)`: they test constraints and triggers (composite foreign keys,
append-only tables), where the point is that even the owner is refused.

Coverage test: section A fails if any table in `public` lacks RLS or has no
policy, if any policy targets a role other than `authenticated`, if `anon` holds
any table privilege, or if a `SECURITY DEFINER` function has no fixed `search_path`.

The suite was also run against ten deliberately weakened variants (for example
"persons readable by anyone", "self-assignment allowed", "modules always on");
each one made tests fail.

**When adding a table:** enable RLS, add policies, grant verbs to
`authenticated` explicitly (and to `service_role`), index every column a policy
uses, attach `zz_stamp`, `audit` and `lock_tenant_key` triggers, add tests.

## Applying to the real project (later)

Nothing below has been executed. Suggested sequence, to confirm against the CLI
version in use:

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
7. Run the Supabase security and performance advisors and review every finding.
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
10. *PostgreSQL 17.* Production is 17; tests ran on 16.15 only. Nothing
    version-specific beyond `unique nulls not distinct` (15+) is used.
11. *Migration naming* `<14-digit timestamp>_<name>.sql` under `supabase/migrations`.
12. *Advisors* may flag items that are intentional (for example policies with
    `using ((select app.is_active()))` on reference tables). Review, do not mute.
13. *Rate limiting* of the two public RPCs is left to the platform/gateway.
14. *Region.* Frankfurt is assumed available (`eu-central-1`); data-residency
    requirements are a legal question (design §9.15).
15. *Realtime, Storage, GraphQL* are not configured or considered in Phase 1.
16. *Custom Access Token hook* is not used; no authorisation data is in the JWT.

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
