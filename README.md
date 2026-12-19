# Church Platform — web foundation (Phase 1)

Multi-church platform: each church has its own public site, theme and package of
modules. Pilot church: Salt and Light Ministries (SLM), Kolwezi, DRC.
"Church Platform" is a working title, defined once in `src/config/platform.ts`.

French is the default language, English the second. The build targets
low-bandwidth Android phones first.

## Stack

Next.js 16 (App Router, Cache Components, Turbopack) · React 19 · TypeScript
(strict) · Tailwind CSS 4 · next-intl 4 (server only) · Supabase (`@supabase/ssr`)
· Vitest · Netlify. Exact versions are pinned in `package-lock.json`.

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
| `ENABLE_DEMO_TENANT` | `true` adds a fictional church at `demo.localhost` (bracketed placeholders, different colours and package). |

No secret belongs in this repository. Only the public Supabase URL and anon key
are read; data access is enforced by row-level security in the database.

## Structure

```
src/
  proxy.ts                 host → church, locale prefix, staff-area guard
  app/[church]/[locale]/
    (public)/              homepage, about, sermons, events, visit, contact
    (auth)/sign-in/
    (admin)/app/           workspace shell, dashboard, module placeholders,
                           more, design-system (component reference)
  components/ui/           design-system components
  components/layout/       public header and footer, language switcher, logo
  modules/                 website, auth, admin (UI, schemas, rules per module)
  services/supabase/       server client, session refresh, configuration
  i18n/                    locales, request config, messages (fr.json, en.json)
  lib/                     tenant (churches, packages, theme), formatting, routing
  config/platform.ts       platform working title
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

**Content rule:** the SLM entry contains only what the owner confirmed (name,
city). Address, service times, leaders, phone numbers and giving details stay
empty until the church supplies them; the site then shows a neutral
"not yet published" line. Never fill these with invented values.

### Design system ("Warm Paper")

Tokens live in `src/app/globals.css` as a Tailwind theme. Churches may override
only the brand slots (`--brand-primary`, `--brand-accent`; hover and soft tints
are derived, and a colour that fails AA contrast with white text is darkened —
`src/lib/tenant/theme.ts`). Neutrals, semantic colours, type, spacing and radius
are fixed. All components and states are shown at `/fr/app/design-system`.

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
Membership of the signed-in user in the current church, roles and scopes are
not checked yet: that depends on the database schema.

## Deployment

See `netlify.toml`. Items marked "verify at deploy" there have not been tested
on Netlify.
