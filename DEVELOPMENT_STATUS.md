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

## Phase 1 — Foundation: BUILT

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
- No offline queue.
- Database: sensitive-read logging, column protection on personal fields, and a last-administrator guard are not built. No CI.

### Rules chosen by engineers, awaiting owner confirmation

- A lapsed subscription keeps only core modules; "past due" counts as lapsed.
- Users of a suspended church see nothing.
- Only a church's Organization Administrator can grant roles.
- SLM is assumed to be on the "growth" package; packages are unpriced proposals.

## Phase 2 — Website and CMS: BUILT, NOT YET CONNECTED

### Completed and verified locally (19 Dec 2026)

| Area | Evidence |
|---|---|
| Data layer: one repository over Supabase or the content file; SLM fed from `content/slm/site-content.json` | Unit tests; pages served from the production build |
| Public pages for every route of the contract, sermon search and filters, forms, "coming soon" pages | 36 routes fetched from the production build, all 200; unknown staff route 404 |
| SEO: metadata, canonical, hreflang, Open Graph, JSON-LD, `sitemap.xml`, `robots.txt` per host | Unit tests; output read from the served pages |
| CMS under `/app/website`: overview, pages, sermons, series, events, announcements, service times, menus, profile and colours, enquiries, media | Rendered in preview mode with the demo church; every write refused with "not connected" |
| Phase 1 defects: sidebar full height; overlay drawer between 768 and 1023 px | Screens at 900 and 1440 px |
| Sticky "Visit us" bar on phones; language choice remembered (cookie) | Browser test: cookie set, `/` redirects to the chosen language |
| Video loads only on tap, never autoplays | Browser test: no media request before the tap |
| `npm run check` | lint 0 problems, type check clean, 128 of 128 unit tests, build passes |
| First-load JavaScript (gzip, modern browsers) | `/fr` 149.5 kB · `/fr/sermons` 149.5 kB · `/fr/contact` 151.4 kB · `/fr/app/website/pages` 149.3 kB (plus a 39.6 kB `nomodule` polyfill that only old browsers download) |

Screens: `screens/phase2/` in the design folder (390 and 1440 px).

### Not verified: needs the online Supabase project

No end-to-end test has run against a database. These flows are written but unproven:

1. Public reads through row-level security as an anonymous visitor (profile, service times, navigation, announcements, sermons, events, pages), including the sermon search filter and pagination counts.
2. `resolve_organization` for the church of the host; behaviour for a suspended church or a lapsed plan.
3. Contact and visit forms through `submit_contact_inquiry`: success, each validation error, rate limiting.
4. Sign-in, session refresh, and reading the user's permissions from `role_assignments` / `role_permissions` and the `cms.skip_review` setting.
5. Creating and editing drafts of pages, sermons, series, events and announcements (own draft as author, any draft as editor; refusal once not a draft).
6. Every transition through `set_content_status`, the revision history, and scheduled publishing with `publish_at`.
7. Service times, menus (add, edit, reorder, delete) and the public profile with brand colours, logo and homepage photo.
8. Enquiries inbox: reading, status change, taking and releasing follow-up.
9. Media upload to the `public-media` bucket and its library record (the storage policies themselves are not applied yet), and images shown through `next/image`.
10. Cache refresh on the public site after a CMS write (`updateTag`), and build-time prerendering with the database reachable.

Also not done:

- Import of the SLM content file into the database (no script). Until then a connected SLM site would show empty profile sections.
- Photos and logo: none supplied. Layouts accept a logo, a homepage photo and sermon thumbnails; they have not been seen with real images.
- Unknown content slugs answer HTTP 200 with the not-found page and `noindex` (streaming); see README.
- Netlify deployment, load times from Kolwezi and Lubumbashi, tests on real low-end phones.
- Privacy and terms texts: to be written by the church (neutral "not yet published" until then).
- Media: no deletion or alt-text editing after upload; enquiries cannot be routed to a branch.

### Gaps between the contract and what the site needs (for the database workstream)

- No table for homepage sections (vision, mission pillars, values, departments, magazine, closing call): read from the content file.
- `service_schedules` has no end time; SLM publishes start and end. End times show only from the content file.
- `address` and `pastor_name` are plain text; SLM's differ in French and English. No field for the landmark.
- `/branches` is a public route but `branches` is not readable by visitors: the page shows the main place of worship only.
- No "all-day" flag on events: an event starting at 00:00 local time is shown as date-only.
- The app cannot ask the database "which permissions do I hold?"; it reads `role_assignments` and `role_permissions` itself.
- `resolve_organization` takes `p_slug`, while the contract says function arguments carry no prefix.
- Storage paths: the policies expect `{organization}/hq/{file}`; the app follows that.

## Next tasks

1. Owner: grant push access to this repository; approve the Supabase project cost; supply logo and photos.
2. Apply migrations and storage policies to the new Supabase project; re-run the security tests there.
3. Import the SLM content; run the ten unverified flows above end to end.
4. Deploy to Netlify and measure load times from Kolwezi and Lubumbashi.
5. Members, visitors and attendance; pastor's calendar and the sermon assistant follow.
