# Development status

Last updated: 19 December 2026

## Owner rulings

- Product for many churches; each church is on a package that switches modules on or off.
- Pilot church: Salt and Light Ministries (SLM).
- Stack: Next.js, Supabase, Netlify. Visual direction: Warm Paper.
- Database: a new Supabase project in Frankfurt (not yet created; cost to be approved first).
- SLM data: fresh import from a spreadsheet.
- Legal review of data hosting: deferred by the owner.
- AI features in scope: statistics insights, pastor's schedule and reminders, yearly plan and invitation management, sermon preparation. The sermon assistant goes to SLM early.

Design documents live in the GLOIRE AI WORKFORCE project under `workforce/projects/church-ecosystem/` (00 to 07).

## Phase 1 — Foundation: IN PROGRESS

### Completed and verified locally (19 Dec 2026)

| Area | Evidence |
|---|---|
| Next.js 16 app, TypeScript strict, Tailwind 4, French and English routes | lint 0 problems, type check clean, 36 of 36 unit tests, production build passes |
| Warm Paper design system and components | Screens reviewed at mobile, tablet and desktop widths |
| Church theming and package-driven module switches | Unit tests |
| Public homepage, five stub pages, sign-in page, admin shell and dashboard | Served and fetched from the production build |
| Database: 10 migrations, 19 tables, 46 security policies, seed data | 220 of 220 security tests on local PostgreSQL 16 |

### Not done or not verified

- Nothing has run against a real Supabase project (PostgreSQL 17). See `supabase/README.md` for the assumptions to verify.
- Sign-in has only been exercised in its "not configured" state; no session, role or church-membership checks in the app yet.
- Netlify deployment is untested.
- No sticky "Visit us" bar, remembered language, or offline queue.
- Database: sensitive-read logging, column protection on personal fields, and a last-administrator guard are not built. No CI.

### Known defects

- Desktop admin sidebar does not extend to the full page height on short pages.
- Between 768 and 1023 px the sidebar is an icon rail, not the overlay drawer in the design document.

### Rules chosen by engineers, awaiting owner confirmation

- A lapsed subscription keeps only core modules; "past due" counts as lapsed.
- Users of a suspended church see nothing.
- Only a church's Organization Administrator can grant roles.
- SLM is assumed to be on the "growth" package; packages are unpriced proposals.

## Next tasks

1. Owner: grant push access to this repository; approve the Supabase project cost.
2. Apply migrations to the new Supabase project and re-run the security tests there.
3. Connect sign-in, sessions and role checks end to end.
4. Deploy to Netlify and measure load times from Kolwezi and Lubumbashi.
5. Fix the two known defects.
6. Phase 2 (website and CMS), then members, visitors and attendance; pastor's calendar and the sermon assistant follow the foundation.
