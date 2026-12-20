# Development status

Last updated: 19 December 2026 (evening: Phase 3 members)

## Owner rulings

- Product for many churches; each church is on a package that switches modules on or off.
- Pilot church: Salt and Light Ministries (SLM).
- Stack: Next.js, Supabase, Netlify. Visual direction: **public website "cinematic"** (bold, dark, photo-led — owner's ruling of 19 December 2026, replacing Warm Paper there; `docs/public-site-design.md`); staff area: Warm Paper.
- Database: the owner's Supabase project `slm-eglise` (PostgreSQL 17). Migrations, seed and the SLM content are applied there; the app is not connected to it yet.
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

### Visitors and newcomer journey — CHURCH OS Division 01, increment A (19 Dec 2026, night)

Built, applied and deployed; **not yet used by a signed-in person.**

| Area | Evidence |
|---|---|
| Database: `followup_stages` (eight default stages per church, created automatically for a new church), `followups`, `followup_contacts` (append-only log). The API can only read; every change goes through a function and leaves a log line | Migration `20261220100000_followup.sql`; 66 new database tests (`followup.test.sql`), **728 of 728** in total locally |
| Functions: `register_visitor`, `assign_followup`, `advance_followup`, `log_followup_contact`, `close_followup`, `followup_leaders`, `search_followups`, `followup_summary`; a visitor who is registered as a member moves to the registration stage by trigger | Same tests, incl. the brief's acceptance tests 1 (register), 2 (assign a leader), 3 (visitor becomes member), 6 and 7 (branch and church isolation) at database level |
| Applied to `slm-eglise` (comment lines left out): 15 functions with the same fingerprint as the tested ones, RLS on the 3 tables, anon can execute none, SLM has its 8 stages | Checked on the project |
| Screens under `/app/visitors`: list ordered by what is due first, figures, filters; registration with duplicate check; journey page (stages, leader, contact log, stage change, register as member, close) | Build passes; list and registration seen at 1440 and 390 px in preview mode; **the journey page has never been rendered with data** |
| `npm run check` | lint 0 problems, type check clean, 180 of 180 unit tests, build |

Not built in this increment: public QR visitor form (needs consent wording approved by the owner), a screen to edit stages and delays, visit history from attendance (Division 02), leaders without a login, Playwright walkthroughs.

Chosen by engineers, awaiting confirmation: the delays between stages (2, 7, 14, 14, 30, 14, 30 days) and the closing reasons (integrated, declined, unreachable, moved, other).

### Households and family relationships — Division 01, increment B (19 Dec 2026, night)

Built, applied and deployed; **not yet used by a signed-in person.**

| Area | Evidence |
|---|---|
| Database: `persons.household_role`, `person_relationships` (to a person of the church or to a name and phone outside it; emergency contact and authorized guardian flags; archived, never deleted; filed in its person's branch by trigger), `search_persons`, `search_households` | Migration `20261220110000_households_relationships.sql`; 36 new database tests (`households.test.sql`), **764 of 764** in total locally; applied to `slm-eglise` with matching function fingerprint |
| Screens: `/app/members/households` (list, new, one household: people and roles, add a person by search, edit); "Family and contacts" panel on the member record (household, links in both directions, add and remove a link) | `npm run check` passes (180 unit tests, build). **None of these screens has been rendered with data.** |

Not built: family attendance history (needs Division 02), a link picker beyond the person's own household, household archive button.
Chosen by engineers, awaiting confirmation: household roles (head, spouse, child, relative, other) and kinds of link (spouse, parent, child, guardian, sibling, relative, other).

### Member portal — Division 01, increment C (19 Dec 2026, night)

Released with the rest of Division 01 on 19 Dec 2026 (see "Division 01 release" below).

| Area | Evidence |
|---|---|
| Database: a person's own record may change contact details only (phone, e-mail, address, language); `my_household`, `my_relationships` (names only); one open invitation per person | Migration `20261220120000_member_portal.sql`; 52 new database tests (`portal.test.sql`), **816 of 816** in total locally. No new access for anonymous visitors (A06 unchanged). |
| Member's own space `/me` and `/me/edit`: record, member number and status, contact details (editable), household, family links | `npm run check` passes (195 unit tests, build). Layout checked in a browser at 390 and 1280 px **with sample data, not with a real session**. |
| Sign-in: staff land in `/app`, everybody else in `/me`; "forgot my password" (`/forgot-password`, `/reset-password`); e-mail link landing `/auth/confirm` (accepts `token_hash` and `code`) | Form validation exercised in a browser. **No e-mail has been sent and no link followed**: needs the settings below. |
| Invitation: "Online access" panel on the member record (church administrator only) creates a 7-day, single-use link shown once; `/invitation/{token}` lets the person create their login or sign in, then the database accepts or refuses | Database path tested end to end (PC01–PC20). The screens have not been used against a real authentication service. |

**Needed before this works on the live site** (Supabase dashboard, owner):
1. Authentication → URL configuration: Site URL and redirect URLs set to the site's address (otherwise e-mail links go to `localhost`).
2. An e-mail sending service (custom SMTP). Supabase's built-in sender only delivers to the project's own team addresses, so members would receive nothing.
3. Recommended: e-mail templates that link to `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email` (and `type=recovery`), so that a link opened on another device still works.

Not built: sign-in by phone number (many members have no e-mail address); a member changing their own login e-mail; status history in the member's space; invitations sent by the system itself.
Chosen by engineers, awaiting confirmation: a member may change phone, e-mail, address and language, and nothing else; passwords of at least 10 characters; only the church administrator invites.

### Division 01, increments D, E and F (19 Dec 2026, night)

| Area | Evidence |
|---|---|
| D · Membership applications (staff or the person themself; approval creates or activates the member), baptism records, restoration as a named history step | Migration `20261220130000_lifecycle.sql`; `lifecycle.test.sql` (55 tests) |
| E · Register filtered by adhesion date; CSV export behind `persons.export`, limited to the caller's branches, one access-log line per export; people dashboard per branch and period | Migration `20261220140000_people_insights.sql`; `insights.test.sql` sections IA, IB |
| F · Extra fields defined per church (text, number, date, list of choices), filled on the member record; import of a member list from CSV with a check step, duplicates never imported | Migration `20261220150000_custom_fields_and_import.sql`; `insights.test.sql` sections IC, ID |
| Screens: `/app/members/applications`, `/dashboard`, `/fields`, `/import`, `/export`; baptism, extra fields and restoration panels on the member record; "become a member" in `/me` | **918 of 918** database tests, 205 unit tests, build passes. Applications, dashboard, fields and import pages opened in a browser without a database (structure and wording only). **None used with real data or a signed-in person.** |

Not built in Division 01: photos (needs Supabase Storage), the public visitor form with QR code (needs the owner's consent wording), a screen to edit the newcomer stages, ministry and small-group filters (those divisions do not exist yet), announcements and communication preferences in the member's space, sign-in by phone, browser walkthroughs of the acceptance tests with a real session (no test account; proven at database level only), import of Excel files (CSV only).
Chosen by engineers, awaiting confirmation: application statuses; one baptism record per person; restoration from inactive or moved; a branch administrator may export their own branch (existing role matrix); import refuses any line that matches an existing e-mail, phone or full name.

### Division 01 release (19 Dec 2026, about 22:55 Africa/Johannesburg)

The owner asked for one publication at the end of the division. Done at commit `67d7d57`:
- migrations `member_portal`, `lifecycle`, `people_insights`, `custom_fields_and_import` applied to `slm-eglise`;
- live database compared with a freshly tested local one: 86 functions (identical once comment lines are ignored), 112 policies, columns, constraints and triggers identical; 41 tables, none without row-level security; anonymous visitors can still execute exactly 4 functions; 185 indexes, same names (one differs in text only, `persons_name_trgm_idx`, since Phase 1: the extension's schema);
- Netlify deploy `6b26ef7ebaf57279dab9c9f5`; public pages answer 200, `/me` and every `/app/members/…` address redirect to sign-in when signed out, a malformed invitation address answers 404.

**Still true:** apart from the owner registering one member, nothing in Division 01 has been used by a signed-in person, and no e-mail can reach a member until the Supabase settings listed under "Member portal" are made.

### Division 02 (attendance) and Division 04 (Bible reading) — built 19 Dec 2026, late night

| Area | Evidence |
|---|---|
| Attendance: sessions (service, event, ministry meeting, class), ticking people present, four head counts, closing, corrections after closing with a reason (append-only), reopening, member self check-in by QR code, a member's own attendance | Migration `20261221090000_attendance.sql`; `attendance.test.sql` (56 tests). Screens `/app/attendance`, `/app/attendance/{id}`, `/me/check-in/{code}`, "My attendance" in `/me` |
| Bible reading: plans with daily references (no Bible text stored), publishing, joining, explicit "I have finished this reading", private reflections (author only: no staff policy exists, tested for pastor and administrator), sharing choice, totals without names, readers in alphabetical order, milestones to celebrate, "would appreciate encouragement" after 7 quiet days, words of encouragement in the reader's space | Migration `20261221100000_bible_reading.sql`; `reading.test.sql` (61 tests). Screens `/app/reading`, `/app/reading/{id}`, `/me/reading` |
| Six new permissions (`attendance.view/record/manage`, `reading.manage/view/encourage`) and their PROPOSED holders | `supabase/seed/01_reference.sql` |
| Totals | **1035 of 1035** database tests, 217 unit tests, build passes. Session, plan and reader screens looked at in a browser at 390 px with sample data. **Nothing used with real data or a signed-in person.** |

Not built: attendance by small group or ministry roster (those divisions do not exist), attendance trends and absence follow-up, offline check-in queue, continuing to the check-in page after signing in (the member scans again), weekly participation chart, automatic reminders and messages by e-mail, SMS or WhatsApp (words are in-app only), the 14-day pastoral follow-up task, plan templates, Bible text (needs usage rights), "assigned members" (read as "members of the leader's branches").
Chosen by engineers, awaiting confirmation: kinds of session; the four head counts; who holds each permission; sharing of reading progress on by default; 7 quiet days; milestones at 25, 50, 75, 100 % and 30 days.

### Divisions 02 and 04 release (19 Dec 2026, 23:20 Africa/Johannesburg)

Commit `50de14e`. Migrations `attendance` and `bible_reading` applied to `slm-eglise`; the six permissions and their role grants applied as data. Live database compared with a freshly tested local one: identical functions (102), policies (134), columns, constraints, triggers, indexes (223), system role grants and permission catalogue; 50 tables, none without row-level security; anonymous visitors still execute exactly 4 functions. Netlify deploy `6b26f4ebf84e6ea7fb4525da`; every new address redirects to sign-in when signed out.

### Rules chosen by engineers, awaiting owner confirmation

- A lapsed subscription keeps only core modules; "past due" counts as lapsed.
- Users of a suspended church see nothing.
- Only a church's Organization Administrator can grant roles.
- SLM is assumed to be on the "growth" package; packages are unpriced proposals.

## Phase 3 — Management modules: MEMBERS BUILT, DATABASE APPLIED, NO SIGNED-IN TEST YET

Order agreed with the owner: members, attendance, visitors and follow-up, Bible reading.

### Members — completed and verified locally (19 Dec 2026)

| Area | Evidence |
|---|---|
| Database: `households`, `members`, `member_status_history`, `persons.household_id`; member numbers issued per church; invariants (a member sits in its person's branch; history is append-only and written by trigger for every change) | Migrations `20261220090000`, `20261220090100`; 127 new database tests (`membership.test.sql`), **662 of 662** in total on local PostgreSQL 16, from a clean cluster |
| Functions: `register_member`, `set_member_status`, `transfer_member`, `search_members`, `member_counts`, `person_duplicates` | Same tests: every function has positive and negative cases (other church, other branch, view-only role, member, suspended, anonymous) |
| Screens under `/app/members`: register (counts per status, search, filters in the address, pages of 25), registration with duplicate check, member record (details, contact, status change, transfer, history, archive), edit | Production build; routes fetched (200; unknown sub-route 404); list and registration seen at 1440 and 390 px in preview mode |
| French and English texts | Message parity and French punctuation tests |
| `npm run check` | lint 0 problems, type check clean, 174 of 174 unit tests, build passes |

### Members — not done or not verified

- Applied to `slm-eglise` on 19 Dec 2026 with the owner's go-ahead (`membership_schema`, `membership_rls_and_rpc`; comment lines of the second file left out). Checked on the project: the 14 functions have the same fingerprint as the locally tested ones, RLS is on with 7 policies, anon can execute none of the six functions, setting `membership.number_prefix` = `SLM-`. The security test suite itself has only run locally (PostgreSQL 16; the project is 17).
- **No signed-in test.** No account exists yet, so registration, status change, transfer and archive have never run through the app against a database. The database functions themselves are tested.
- Households have their table and policies but no screen yet. Not built: relationships and emergency contacts, milestones (baptism), spreadsheet import, export, member self-service, assigned pastor.
- No sample people are shown in preview mode (nothing invented).

### Rules chosen by engineers, awaiting owner confirmation

- Member statuses: candidate, active, inactive, moved, deceased.
- Member number: confirmed by the owner (19 Dec): each church has its own prefix (setting `membership.number_prefix`); SLM uses `SLM-` (`SLM-00001`). Default `M00001`. An import may bring existing numbers.
- Membership uses the existing `persons.*` permissions; a transfer needs the edit permission in BOTH branches (so today only an organization-wide role can transfer).

## Phase 2 — Website and CMS: BUILT, DATABASE LOADED, APP NOT YET CONNECTED

### Completed and verified locally (19 Dec 2026)

| Area | Evidence |
|---|---|
| Data layer: one repository over Supabase or the content file; SLM fed from `content/slm/site-content.json` | Unit tests; pages served from the production build |
| Public pages for every route of the contract, sermon search and filters, forms, "coming soon" pages | Routes fetched from the production build, all 200; unknown staff route and unknown content slugs 404 |
| SEO: metadata, canonical, hreflang, Open Graph, JSON-LD, `sitemap.xml`, `robots.txt` per host | Unit tests; output read from the served pages |
| CMS under `/app/website`: overview, pages, sermons, series, events, announcements, service times, menus, profile and colours, enquiries, media | Rendered in preview mode with the demo church; every write refused with "not connected" |
| Phase 1 defects: sidebar full height; overlay drawer between 768 and 1023 px | Screens at 900 and 1440 px |
| Sticky "Visit us" bar on phones; language choice remembered (cookie) | Browser test: cookie set, `/` redirects to the chosen language |
| Video loads only on tap, never autoplays | Browser test: no media request before the tap |
| `npm run check` | lint 0 problems, type check clean, 147 of 147 unit tests, build passes |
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

- Photos and logo: none supplied. Layouts accept a logo, a homepage photo and sermon thumbnails; they have not been seen with real images.
- Netlify deployment, load times from Kolwezi and Lubumbashi, tests on real low-end phones.
- Privacy and terms texts: to be written by the church (neutral "not yet published" until then).
- Media: no deletion or alt-text editing after upload; enquiries cannot be routed to a branch.

### Gaps closed on 19 December 2026

| Gap | What was done | Evidence |
|---|---|---|
| No home for the homepage sections | Table `website_sections` (one row per section and church); editor at `/app/website/sections`; public pages read it | 31 database tests (S); unit tests; pages served from the production build |
| No end time on service times | `service_schedules.end_time`; field in the service-times editor | Database tests T; unit tests |
| Address and pastors' names in one language, no landmark | `address_i18n`, `landmark`, `pastor_name_i18n` on the public profile; fields in the profile screen | Database tests T; unit tests |
| `/branches` could not list branches | Function `public_branches`; the page lists the headquarters and every other active branch | 17 database tests (U) |
| No all-day flag on events | `events.is_all_day`; checkbox in the event editor; the midnight guess is gone | Database tests T; unit tests |
| The app read role tables itself | Function `my_permissions`; `modules/cms/access.ts` calls it | 18 database tests (V); unit test |
| `resolve_organization(p_slug)` versus the contract | The contract now documents `p_slug` | — |
| Unknown content slug answered 200 | The proxy checks the slug before rendering and rewrites to a not-found route | `/fr/page-inconnue`, `/fr/sermons/inconnu`, `/fr/events/inconnu`, `/fr/news/inconnu` answer 404 from the production build |

Database: 16 migrations, 31 tables, 499 of 499 tests on local PostgreSQL 16.

### SLM content in the database

`supabase/import/slm_content.sql` (generated by `scripts/build-slm-import.mjs`,
idempotent) is applied to `slm-eglise`: profile and contacts, 2 service times
with their end, 8 homepage sections, 1 published sermon, 1 published all-day
public event, 2 publication history rows. An anonymous visitor can read all of
it and none of the 21 non-public tables (checked on the project itself; details
in `supabase/README.md`).

Security advisor on `slm-eglise` after these changes (19 Dec 2026):

- `public`: nine warnings "SECURITY DEFINER function executable by anon /
  authenticated" for `resolve_organization`, `submit_contact_inquiry`,
  `public_branches` (anon and signed-in) and `accept_invitation`,
  `set_content_status`, `my_permissions` (signed-in). Intended: these are the
  six functions the app calls; each pins `search_path`, fixes its column list
  and is covered by tests.
- `public`: extension `pg_net` is installed in `public` (it was there before
  this work; moving it is a platform decision).
- `app`: no finding.
- Outside this work, for the owner: `legacy.app_secrets` and
  `legacy.bible_lecteurs` have RLS and no policy (so nobody reads them through
  the API); the visitor role may use schema `private` and execute its four
  functions `is_admin`, `is_teacher`, `is_admitted`, `is_open_course`, left
  from the earlier e-learning project. Nothing in `legacy`, `private`, `auth`
  or `storage` was touched.

### Still open

- The app is not connected to the database: every flow of the list above
  (public reads through the Data API, forms, sign-in, CMS writes, the new
  sections editor, `my_permissions`, the proxy's slug check against the
  database) is still unproven end to end.
- No user exists in the project; the first platform administrator and the
  church's Organization Administrator are still to be created.
- The seeded headquarters branch is still named "Headquarters (placeholder)"
  with no address; `/branches` shows the church name and the profile address
  for it. Other branches show their name and address only (no service times
  per branch, no city column).
- `latest_message.dates` is a range (28 to 30 October 2026); only the first day
  is stored. `pastor_message` is empty (the file has a church description, now
  the `about` section, not a pastor's message).
- Homepage sections: the layout is fixed, so `position` is stored but not used
  for ordering; list rows are added two at a time; no preview before saving.
- Storage paths: the policies expect `{organization}/hq/{file}`; the app follows
  that. Storage policies are still not applied.

## Phase 2b — Photos and information from the church's former website (19 December 2026)

The owner supplied the source of SLM's former website. It was read as data only (no script executed).

### INTERIM: images are static files, not Supabase Storage

**Supabase Storage is still not set up.** The 25 optimised images (WebP, 795 kB in total; hero 54 kB,
cards ≤ 40 kB) are committed under `public/churches/slm/` and deployed with the site. Each has a
`media_assets` row whose new `static_path` column points at the file; `storage_path` already holds
the place the file will take in the public bucket (`{organization}/hq/site/{file}`). **To finish when
Storage is live:** apply the storage policies, upload the files to those paths, set `static_path` to
null, delete `public/churches/slm/`. Nothing else changes: every reference is a media id. Originals
are not in the repository. Rebuild: `node scripts/optimize-slm-images.mjs <unpacked old site>`.

### What was added

| Area | Content |
|---|---|
| Images | Logo, homepage photo, pastors' portrait, 8 department photos, 2 NURU covers, 12 gallery photos (4 shared with other uses), 4 event posters, a message thumbnail. Bilingual alt text; people named only where the old site names them |
| About page | Who we are, story, covenant verse, six beliefs, three values, pastors (section `about_page`) |
| Weekly programme | 9 gatherings besides the 2 main services (`service_schedules.is_main`): shown on Visit; "next service" uses main services only |
| Messages | 2 series, 4 messages with outline, video link (Facebook) and scripture; the earlier one-line "latest message" is archived, not deleted |
| Events | 4 events with poster, programme, speakers (plus the prayer marathon already there) |
| Departments | Photo cards and one published page each (9), with vision, activities and annual programmes |
| NURU | Covers, subtitles, summaries, WhatsApp channel link. **No PDF**: the archive holds no magazine PDF |
| Gallery | New `/gallery` page, 3 albums (section `gallery`) |
| Giving, appointments | Published pages `giving` (information only, nothing collected) and `appointment` |
| Links | Google Maps link of the church (`social.maps`) |

Evidence: 535 of 535 database tests locally (36 new: W, X); `npm run check` (lint 0 problems, type
check clean, 150 of 150 unit tests, build); import run twice locally with no change on the second
run; on `slm-eglise`, row fingerprints identical to the local database and anonymous read checked
(details in `supabase/README.md`). Screens: `screens/phase2b/` (390 and 1440 px, production build
connected to the database).

Deployed to Netlify the same day (deploy `6b26a182a5f0d9d607f031d2`, state ready, Next.js plugin
success, server handler function present). The address answered without a login from the build
machine: pages 200, unknown page 404, images served through `/_next/image`. Not checked in a real
browser on the live address, nor on a phone.

### Left out, and why

- **Photos not used** — could not be told apart from stock or generated imagery: `d/ecodim-ecriture`,
  `d/ecodim` (Sunday school, which therefore has no photo), `d/intercession-priere`, `d/social-mains`,
  `d/moi-hommes-influence`, `d/moi-cafe-entrepreneurs`, `d/unis-alliance`, `d/elearning-tablette`.
  Not selected: other department photos and posters, the pastors' other portraits, the "welcome" poster.
- **Other organisations** — the six company brochures (`docs/`), their cover images, the Eyano logo, the
  Entrepreneurs' Café business list and fundraising pages.
- **Old-site features** — forms (prayer, membership, registration), the appointment booking demo,
  e-learning, the Bible reader, the baptism course (`formation-bapteme.html`), the FAQ (its answers
  describe those features), department fields the old site did not display (`impact`).
- **Personal data** — none published beyond what the public site shows; the archive's scripts hold
  only the church's own public phone, WhatsApp and e-mail. An API key of the old e-learning backend
  in `js/learn.js` was neither copied nor used.
- **Colours** — the old site's palette (crimson `#A61C33`, charcoal) is NOT applied: brand colours
  are an owner decision within Warm Paper.

### Open after this step

- The sections `about_page` and `gallery` have no editor in the CMS (loaded by the import only). The
  departments and magazine editors gained fields for page slug, image id, kind, meeting time, subtitle.
- One message has no date (the source gives a month only). `sermons.topics` and `events.venue` hold
  French only. An event with several sessions shows its first start time; the sessions are in its text.
- Three imported texts mention things the new site does not have yet: "fill in the form" (evangelism
  page), online payment "will be switched on" (giving), "available in the message library" (prayer week).
  They are the church's own words; the owner may want them reworded.
- Wording added by us, to confirm: the English title "Giving", the headings "How to give" and
  "Request an appointment", and the line sending appointment requests to the contact page.
- Build note: build from a clean `.next` (`rm -rf .next`). A rebuild over an older build served
  prerendered pages that pointed at a stylesheet that no longer existed.
- The header above ("Database … the app is not connected to it yet", "Netlify deployment untested")
  predates the connection and the first deployment; those lists were not re-audited in this step.

## Phase 2c — Public website restyled: theme "cinematic" (19 December 2026)

Owner's verdict on the first public site: "not beautiful — restyle" (too pale, photos small and flat,
too much text, generic). Direction chosen: bold and cinematic, steered by a reference image he supplied.
Design rationale, palette with measured contrast, type and theming: `docs/public-site-design.md`.

### What changed

| Area | Change |
|---|---|
| Theme | `theme-cinematic` / `theme-paper` on the public layout re-point the colour tokens; staff area untouched. Charcoal `#262422`, gold accent `#CFA665`, SLM crimson `#A61C33` for actions. Headlines in Bricolage Grotesque (self-hosted, OFL) |
| Homepage | Full-viewport colour hero (congregation), headline with accented closing word, two actions, next-service chip; address strip; vision with photo pair; four numbered commitments (light); verse over a photograph; pastors; department photo tiles; latest message over a photograph; agenda with date blocks (light); NURU; closing call with practical information over a photograph |
| Every other page | Photo band with the title (`PublicPage`), then the content; department pages with a side panel; events as date-block rows; message cards with picture; justified-row gallery mosaic; dark not-found page |
| Header and menu | Transparent over the photograph, solid on scroll (CSS only); logo on a white disc; full-screen mobile menu (Escape closes it); "À propos" no longer wraps |
| Images | 6 new photographs from the former site (colour hero, 3 bands, 2 feature photos; 412 kB) and the 8 department photos re-encoded at 800 px: 31 files, 1 313 kB. Delivered by `next/image`: hero 41 kB at phone width |
| Content model | Section `appearance` (theme, section photos, page-header photos); brand colours of SLM set in its public profile; homepage photo switched to the colour one. No text of the church was changed or removed |

### Evidence

- `npm run check`: lint 0 problems, type check clean, 161 of 161 unit tests, build passes.
- First-load JavaScript, `/fr`, gzip, same method before and after: 149.2 kB → 149.3 kB. CSS 9.4 → 12.1 kB.
- Contrast of text over photographs, measured on the production build at 390 and 1440 px (brightest
  pixel behind each line of text): 51 of 51 measurements ≥ 4.5:1, lowest 5.4:1. Hero headline 13.3:1.
- Database (`slm-eglise`): no migration. Through the import (media, profile, `appearance` section): 6 new
  `media_assets` rows, 8 updated (dimensions), `hero_media_id`, `brand_primary`, `brand_accent`, 1 new
  `website_sections` row. Media fingerprint identical to the content files; as `anon` in a rolled-back
  transaction: 31 images, the `appearance` section and the profile are readable.
- Deployed to Netlify: deploy `6b26acef2728abf31c56cf7d`, state ready, Next.js plugin success, server handler
  function present. From the build machine: `/fr` and `/fr/about` 200 with the new theme, unknown page 404,
  hero through the image CDN 43 kB at 1080 px.
- Screens: `screens/restyle/` in the design folder (12 pages × 390 and 1440 px, plus English homepage,
  leadership, appointment, "coming soon", not-found, mobile menu, the "paper" theme and the demo church
  without photographs).

### Still weak or not done

- **Photographs are the limit.** The archive's largest files are 1400 px wide: the hero is soft on large
  or high-density screens. The preaching photo (960 px) is softer still, and three messages share it.
  Sunday school has no photo. Proper photographs from the church would lift the site more than any code.
- On phones the hero photograph shows clear only above the text: the scrim behind the text had to be
  dense to reach AA.
- One grainy tile photo (marriage and family) weighs 60 kB at 640 px (37 kB at 384 px); the target was 45 kB.
- The header does not mark the current page. The mobile menu does not trap focus.
- `appearance` has no editor in the CMS (loaded by the import, like `about_page` and `gallery`).
- The "paper" theme and the demo church were checked on the homepage only. Not checked: a real phone,
  Safari and Firefox (the scroll-linked header falls back to always solid there), the live address in a browser.
- Long department programmes are still long lists (now two columns on wide screens).
- Gold is this theme's accent for SLM by the owner's reference; the church's own palette had no gold
  except on its posters and the dove of its logo. To confirm with the church.

## Next tasks

1. Owner: supply logo and photos; decide who the first administrators are; confirm the name and address of the headquarters branch.
2. Connect the app to `slm-eglise` (public URL and anon key as environment variables, never in the repository); apply the storage policies.
3. Run the ten unverified flows above end to end, the sections editor included.
4. Deploy to Netlify and measure load times from Kolwezi and Lubumbashi.
5. Members, visitors and attendance; pastor's calendar and the sermon assistant follow.

## Division 02 — Church Operations, complete (released 19 December 2026, 23:45)

Built: service details (type, times, venue, leader, expected attendance), programme and templates, team assignments with the volunteer's answer in `/me`, volunteer directory, children's check-in and pickup, rooms and equipment with bookings, approval and maintenance, operational tasks, operations dashboard, attendance import by member number. Code: `src/modules/operations/`, screens under `/app/attendance/`.

Checked: `npm run check` (220 unit tests), `supabase/tests/run.sh` (1153 tests), live database compared with the tested one, screens viewed with sample data, live addresses redirect to sign-in. Not checked: any signed-in use on the live site.

Not built: offline capture, reminders, events and finance integration, printed child labels, file upload for the attendance import, editing or archiving a resource, template or volunteer profile.

Defaults awaiting the owner: holders of the 7 new permissions; 2 hours assumed for a service with no end time; 5 wrong pickup codes lock the code; release without code needs a reason and an authorised guardian; under 18 or no date of birth counts as a child; bookings are checked for overlap at approval.

## Division 03 — Pastoral Care & Discipleship, increment A (20 December 2026; NOT released)

Built and pushed, not applied to the live database, not deployed (release rule: when the division is finished).

- Migration `20261223090000_pastoral_care.sql`: prayer requests with routing, confidential pastoral cases, counselling appointments, counsellors' hours, the division's own trail (`pastoral_events`). Five permissions and the role Pastoral Counselor in `supabase/seed/01_reference.sql` (PROPOSED).
- The rule: no permission shows a case. A case is visible to its lead and to the people the lead names. Notes are read only through `read_pastoral_case()`, which writes the access log. None of these tables feeds the general audit log.
- Screens: `/app/care` (desk), `/app/care/{id}` (case file), `/me/care` (member: prayer request, appointment request). Code: `src/modules/care/`.
- Checked: `supabase/tests/run.sh` 1258 tests (105 in `care.test.sql`), `npm run check` 224 unit tests, desk and case file viewed at 390 and 1280 px with sample data. Not checked: any signed-in use; `/me/care` was not viewed.
- Not built yet: discipleship pathways, small groups, follow-up rules, dashboards (increments B and C); attachments (Storage is off); external channels and mobile app; reminders.

## Division 03 — complete (released 20 December 2026, 09:14)

Increments B and C added: discipleship pathways, small groups and referrals, follow-up rules and reminders, totals (migration `20261223100000_discipleship_groups_rules.sql`, three more permissions). Screens `/app/care/discipleship`, `/app/care/groups`, follow-up panels on `/app/care`, growth panels on `/me/care`.

Release: both Division 03 migrations applied to the live database, each in two parts (live names `pastoral_care`, `pastoral_care_functions`, `discipleship_groups_rules`, `discipleship_groups_rules_policies`); 8 permissions, the role Pastoral Counselor and its grants applied as data; Netlify deploy `6b277fefeded74e490046131`.

Checked: `supabase/tests/run.sh` 1331 tests (178 in `care.test.sql`); `npm run check` 225 unit tests; live database identical to the tested one on all fourteen fingerprints (150 functions, 210 policies, 81 tables, 358 indexes); five screens viewed with sample data at 390 and 1280 px; live addresses redirect to sign-in. Not checked: any signed-in use.

Not built: case attachments (Storage off), mobile and external channels, messages for reminders, time-based rules without an event (no scheduler), one-click case from a referral or request, editing or archiving pathways, stages and groups.

Every follow-up rule is off until switched on in `/app/care`.

## Division 13 — Pastoral leadership and planning, plain part (20 December 2026; NOT released)

Built and pushed, not applied to the live database, not deployed.

- Migration `20261224090000_pastoral_planning.sql`: pastor's calendar and delegates, year plan, preaching schedule, guest speakers, preaching invitations with history, sermon drafts with versions. New module `planning` (from the Essential plan), four permissions (PROPOSED) in `supabase/seed/01_reference.sql`.
- Screens: `/app/planning` and `/app/planning/{id}` (sermon draft). Code: `src/modules/planning/`.
- Checked: `supabase/tests/run.sh` 1405 tests (74 in `planning.test.sql`), `npm run check` 229 unit tests, both screens viewed at 390 and 1280 px with sample data. Not checked: any signed-in use.
- Not built: the sermon preparation assistant and every other AI feature of document 07 (waiting for the owner's decisions on provider, key, budget and Bible texts); reminders by message; calendar-file export; letters for invitations; editing a calendar entry or a preaching slot after creation (remove and re-create).
