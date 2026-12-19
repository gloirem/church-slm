# Handover — Church Platform (pilot: Salt and Light Ministries)

Last updated: 19 December 2026, 18:30 Africa/Johannesburg

Read this first in a new session, then `DEVELOPMENT_STATUS.md`, then `docs/`.

## Where everything lives

| Thing | Where |
|---|---|
| Code | GitHub `gloirem/church-slm`, branch `main` (everything pushed) |
| Database | Supabase project `slm-eglise`, id `ytqldvxqyipmexyjwfvs`, Frankfurt, PostgreSQL 17 |
| Live site | https://church-platform-slm.netlify.app (Netlify site id `1ce91da8-48ed-4bf6-b1bf-23382905ef19`) |
| Design and research documents | claude.ai project "GLOIRE AI WORKFORCE" → `workforce/projects/church-ecosystem/` (00 to 07) |
| Local settings | `.env.local` in the repo, git-ignored; values come from the Supabase project |

## Owner's decisions so far

- A product for many churches, each on a package that switches modules on and off. SLM is the pilot.
- Next.js + Supabase + Netlify. Public site style: bold cinematic (charcoal, gold accents, SLM crimson for actions).
- Legal review of data hosting: deferred by the owner.
- SLM data: fresh import from a spreadsheet, not migrated from the old app.
- AI features approved in scope: statistics, pastor's schedule and reminders, yearly plan and invitations, sermon preparation (sermon assistant to come early).
- Reuse of the existing `slm-eglise` Supabase project approved; its old e-learning and Bible-reader tables were moved to the `legacy` schema (nothing deleted) and locked away from the API.

## Done

- **Public website**: live, bilingual, SLM's real text and 31 photos. Homepage, about, nine department pages, sermons, events, gallery, visit, contact, giving information, appointment, leadership, branches, news.
- **CMS screens**: pages and articles, sermons and series, events, announcements, service times, navigation, church profile and branding, homepage sections, contact-message inbox, media library.
- **Foundation**: sign-in, churches, branches, packages, 25 roles and permissions, invitations, consent records, audit log. 30 tables, 86 policies, 535 database tests passing locally; migrations applied unchanged to the real project.

## Not done

- **Management modules**: members, visitors, attendance, ministries, finance, pastoral care, Bible reading, Academy, reports. The menu entries exist; the screens are placeholders.
- **Nothing has been exercised by a signed-in user.** No account exists on the platform yet.
- **Supabase Storage** is not switched on, so photos live with the code in `public/churches/slm/` and cannot be changed through the CMS.
- Netlify is not linked to GitHub: deploys are uploaded from the workspace.
- AI features: designed only (document 07), nothing built.

## Owner's instructions for the next session (19 Dec, 18:36)

1. **Continue with the specifications for the management app.** Build the modules properly, as documents 01 and 02 require — not as a clickable prototype. The EYANO 360 prototype method was considered and rejected for this project.
2. **The owner wants a "wow" result.**
3. **The website design still does not convince him**, after the pale version and the dark cinematic restyle. Do not restyle blind a third time. Open the next session by building two or three visibly different homepage designs for him to choose from, side by side, before touching the rest of the site.

## Immediate next steps

1. Owner creates an account in Supabase (Authentication → Users → Add user) for `gloiremaole6@gmail.com` with his own password. Then grant it SLM's Organization Administrator role and test the full cycle: sign in, edit a page, publish, see it live.
2. Build the management modules in this order, as recommended: members, attendance, visitors and follow-up, Bible reading with pastoral encouragement.
3. Outstanding from the owner: SLM's logo and higher-resolution photos (the archive's are max 1400 px, so the hero is soft on large screens); the real name of the main branch, currently "Headquarters (placeholder)"; confirmation that the gold accent is right.

## Rules to keep

- Never weaken a security policy to make a test pass; run `bash supabase/tests/run.sh` from a clean state after any database change.
- `npm run check` must pass before anything is committed.
- Touch only the `ytqldvxqyipmexyjwfvs` Supabase project; never alter `legacy`, `auth`, `storage` or `private`.
- Invent no church facts. Placeholders instead.
- No secrets in the repository.
