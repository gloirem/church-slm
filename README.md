# Church Platform — web application (Phases 1 and 2)

Multi-church platform: each church has its own public site, theme and package of
modules. Pilot church: Salt and Light Ministries (SLM), Kolwezi, DRC.
"Church Platform" is a working title, defined once in `src/config/platform.ts`.

French is the default language, English the second. The build targets
low-bandwidth Android phones first.

## Stack

Next.js 16 (App Router, Cache Components, Turbopack) · React 19 · TypeScript
(strict) · Tailwind CSS 4 · next-intl 4 (server only) · Supabase (`@supabase/ssr`)
· micromark · Vitest · Netlify. Exact versions are pinned in `package-lock.json`.

## Setup

Requires Node.js 22 or later.

```bash
npm ci
cp .env.example .env.local   # optional: leave Supabase empty for preview mode
npm run dev                  # http://localhost:3000 → redirects to /fr
```

| Script | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint` | ESLint |
| `npm run typecheck` | Route type generation, then `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run check` | Lint, typecheck, tests and build in sequence |

## Environment variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase project. When either is missing, sign-in shows "not configured" and the workspace runs in **Preview — not connected** mode. |
| `PLATFORM_ROOT_DOMAIN` | Churches are served at `{slug}.{domain}`. |
| `DEFAULT_CHURCH_SLUG` | Church for hosts that match nothing; empty means 404. |
| `PUBLIC_SITE_URL` | Public address used in canonical URLs, hreflang and share links when the church has no custom domain and `PLATFORM_ROOT_DOMAIN` is empty (for example a `*.netlify.app` address). |
| `ENABLE_DEMO_TENANT` | `true` adds a fictional church at `demo.localhost` (bracketed placeholders, different colours and package). Must be set at build time as well: churches are prerendered. |

No secret belongs in this repository. Only the public Supabase URL and anon key
are read; data access is enforced by row-level security in the database.

## Structure

```
src/
  proxy.ts                 host → church, locale prefix, staff-area guard
  app/sitemap.xml, robots.txt   one per church, chosen by the request host
  app/[church]/[locale]/
    (public)/              homepage, about, leadership, branches, ministries,
                           sermons, live, events, news, visit, contact, and
                           [slug] (CMS pages, privacy, terms, "coming soon")
    (auth)/sign-in/
    (admin)/app/           workspace shell, dashboard, module placeholders,
                           website/ (the CMS), more, design-system
  components/ui/           design-system components
  components/layout/       public header and footer, language switcher, logo,
                           sticky "Visit us" bar
  modules/website/         public site: repository, sources, mappers, forms, SEO files
  modules/cms/             website manager: access, workflow, schemas, server actions
  modules/auth, admin/     sign-in; workspace navigation
  services/supabase/       server client (user session), public client (anonymous),
                           session refresh, configuration, row types
  i18n/                    locales, request config, messages (fr.json, en.json)
  lib/                     tenant, formatting, Markdown, SEO, bilingual text, time zones
  config/platform.ts       platform working title
content/slm/               pilot church content copied from its live site
scripts/                   slm-rows.mjs (content files → database-shaped rows), build-slm-import.mjs (→ supabase/import/slm_content.sql),
                           extract-slm-archive.mjs and optimize-slm-images.mjs (former site → content files and images)
public/churches/slm/       INTERIM: the pilot's optimised photos, until Supabase Storage is live (DEVELOPMENT_STATUS.md)
docs/phase-2-contract.md   contract shared with the database workstream
docs/public-site-design.md design of the public website (theme "cinematic")
supabase/                  database (owned by the database workstream)
```

### Multi-church routing

The architecture document lays routes out under `app/[locale]`. This build adds
a leading `[church]` segment that never appears in the URL: `src/proxy.ts`
resolves the church from the host and rewrites `/fr/about` to the internal
`/slm/fr/about`. Public pages are therefore prerendered once per church and
language instead of being rendered on every request. A request that already
contains a slug (`/slm/fr`) is treated as an unknown page.

Host resolution order: custom domain → `{slug}.{PLATFORM_ROOT_DOMAIN}` →
`{slug}.localhost` → local host (pilot church) → `DEFAULT_CHURCH_SLUG` → 404.
A church slug must not equal a locale code (`fr`, `en`).

### Churches, packages and modules

`src/lib/tenant/churches.ts` holds the seed. A church's package
(`src/lib/tenant/packages.ts`) decides which modules exist for it;
`isModuleEnabled(church, module)` gates navigation, pages and routes. The tiers
are the working proposal from the business strategy and await a decision.

**Content rule:** nothing about a church is invented. The pilot's public
content is `content/slm/site-content.json`, copied from its live website; a
field the file or the database does not contain shows a neutral
"not yet published" line. The demo church uses bracketed placeholders only.

### Website and CMS (Phase 2)

**Where content comes from.** Pages never query a backend directly: they call
`src/modules/website/repository.ts`, which reads rows through a `ContentSource`
(`sources/types.ts`) and maps them to plain objects (`mappers.ts`).

| Situation | Source |
|---|---|
| Supabase variables set | `sources/supabase.ts`. Visitors: an anonymous client without cookies, so row-level security shows published content only. Staff: the signed-in user's own session. No service-role key exists anywhere in the app. |
| Supabase variables absent (today) | `sources/memory.ts` over a dataset shaped like database rows: the pilot's content file (`sources/slm.ts`) or the demo fixtures (`sources/demo.ts`). The staff area stays in "Preview — not connected" mode and every write is refused. |

Homepage sections (hero eyebrow and buttons, church description, vision,
mission and values, departments, magazine, closing call, footer) are rows of
`website_sections`, read through `getSections`; their shapes are in
`modules/website/sections.ts`. Address, landmark and pastors' names are
bilingual fields of the public profile; `/branches` reads `public_branches`.
The file source builds rows of exactly the same shape from the content file,
and `scripts/build-slm-import.mjs` generates `supabase/import/slm_content.sql`
from that file with the same mapping (a unit test compares the two), so the
site is the same with and without a database.

**Caching.** Repository functions are `"use cache"` functions tagged
`site:{church}`, refreshed in the background every five minutes (which is also
what makes a scheduled page appear). Every CMS write calls `updateTag`, so staff
see their change at once. Lists driven by the URL (`/sermons`, `/news`) render
per request inside `<Suspense>`; staff screens are never prerendered.

**Bilingual content.** `src/lib/i18n-text.ts`: the requested language, else the
other one with a one-line notice. French text written by a church gets
non-breaking spaces before `: ; ? !`.

**Markdown.** Long texts are Markdown, rendered on the server by
[`micromark`](https://github.com/micromark/micromark) in `src/lib/markdown.ts`.
Reasons for the choice: it is the small CommonMark tokenizer underneath
`remark` and `mdast` (maintained by the unified collective, no native code);
it is safe by default — raw HTML is escaped and `javascript:`, `data:` and
`vbscript:` URLs are dropped unless two "dangerous" options are switched on,
which this code never does — so no separate sanitiser and no DOM emulation are
needed; and it runs only on the server, so it adds nothing to the browser. The
editor preview calls the same function through a server action. Tests in
`markdown.test.ts` pin the escaping.

**SEO.** `src/lib/seo.ts` builds each page's title, description, canonical URL,
`hreflang` alternates (fr, en, x-default), Open Graph and Twitter tags from CMS
fields with fallbacks, and JSON-LD (`Church`/`Organization`, `Event`, `Article`,
`VideoObject`) only from data that exists. `/sitemap.xml` and `/robots.txt` are
served per host and leave out `noindex` pages and the staff area.

**404.** With Cache Components the prerendered shell is sent first with status
200, so `notFound()` inside a page cannot set the status
(`node_modules/next/dist/docs/app/api-reference/file-conventions/loading.md`,
"Status codes"). The proxy therefore checks content slugs (`/{slug}`,
`/sermons/{slug}`, `/events/{slug}`, `/news/{slug}`) before rendering
(`modules/website/content-lookup.ts`) and rewrites an unknown one to a
not-found route: a real HTTP 404, as for unknown staff routes. Only "found"
answers are remembered (five minutes); if the database cannot be reached the
page decides, as before.

**Forms.** Contact and visit forms (`inquiry-form.tsx`, zod + react-hook-form)
call `submit_contact_inquiry` through a server action; "sent" appears only after
the database confirmed. Without a database the form says so and stays disabled.

**CMS** (`/app/website/…`). Every write is a server action in
`modules/cms/actions.ts`: zod validation, the church taken from the request
host, the signed-in user's own client, and success reported only when the
database returned the written row. `ActionForm` shows "saving", then "saved" or
"not saved" with the reason, and keeps what was typed. The interface hides
actions the user's permissions do not cover (`workflow.ts` mirrors
`set_content_status`); the database decides. Status changes go only through
`set_content_status`. `/app/website/series` (sermon series) is an addition to
the contract's route list: the sermon filter needs it. `/app/website/sections`
edits the homepage sections: one form per section, generated from
`modules/cms/section-forms.ts`, live at once like the profile.

### Design

**Public website: theme "cinematic"** (dark, photo-led; `docs/public-site-design.md` has the palette with
measured contrast, type, layout, motion and theming). The public layout carries `theme-cinematic` or
`theme-paper`; the class re-points the neutral scale, accent and link colour in `src/app/globals.css`, so
components are written once against tokens. Per church, from the database: brand colours, logo and
homepage photo (public profile) and the section `appearance` (theme, the photograph of each homepage
section and of each page header). A church without photographs gets its colours as gradients.

**Staff area: "Warm Paper"**, unchanged. Churches may override only the brand slots (`--brand-primary`,
`--brand-accent`; hover and soft tints are derived, a primary that fails AA with white text is darkened,
and the accent gets one shade for light surfaces and one for dark — `src/lib/tenant/theme.ts`). All
staff components and states are shown at `/fr/app/design-system`.

### Text and formats

Every user-facing string is in `src/i18n/messages/`; a test keeps French and
English keys identical and checks French spacing before `: ; ? !`. Client
components receive their labels as props, so no message catalogue is shipped to
the browser. Dates, times and money follow the design document
(`src/lib/format.ts`): day-first dates, 24-hour time, ISO currency codes
(`1 250,00 USD`, `CDF 2,500,000`).

### Authentication

Sign-in and sign-out are server actions (`src/modules/auth/actions.ts`), so the
Supabase client library is never downloaded by the browser. With Supabase
configured, the proxy redirects anonymous requests for `/app` to sign-in and the
workspace layout checks the session again on the server before rendering.
The website manager asks the database which permissions the signed-in user
holds in the current church (`my_permissions`, `modules/cms/access.ts`) to
decide what to show; other modules do not check roles yet. None of this has
run from the app against a real Supabase project.

## Deployment

See `netlify.toml`. Items marked "verify at deploy" there have not been tested
on Netlify.
