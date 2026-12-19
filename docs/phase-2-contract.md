# Phase 2 contract — Website and CMS

Shared by the database and front-end work so both sides match. Change it here first.

## Conventions

- Every table: `id uuid pk`, `organization_id uuid not null`, `created_at`, `updated_at`, `created_by`, `updated_by`; `archived_at` where archiving applies.
- Bilingual fields are `jsonb` shaped `{"fr": "...", "en": "..."}`. French is the source language; a missing `en` falls back to `fr` with a one-line notice.
- `status` (type `content_status`): `draft` → `in_review` → `approved` → `published` → `archived`. A church setting `cms.skip_review` lets a publisher go straight from `draft` to `published`.
- Long text bodies are Markdown, rendered server-side and sanitised. No raw HTML from editors.
- Module code for gating: `website` (public pages, CMS). Sermons use `sermons`; events use `events`.
- Permissions: `cms.view`, `cms.create`, `cms.edit`, `cms.approve`, `cms.publish`, `cms.archive`. Authors edit only their own drafts; editors edit any draft and send to review or approve; publishers publish and archive.
- Public (anonymous) reads see only `status = 'published'` rows, not archived, with `publish_at` null or in the past, belonging to an active organization. Anonymous users never write to tables directly.

## Tables

| Table | Columns beyond the conventions |
|---|---|
| `organization_public_profiles` | `organization_id` (pk), `welcome_headline jsonb`, `welcome_message jsonb`, `pastor_name text`, `pastor_title jsonb`, `pastor_message jsonb`, `address text`, `phone text`, `whatsapp text`, `email text`, `social jsonb`, `brand_primary text`, `brand_accent text`, `logo_media_id uuid`, `hero_media_id uuid` — publicly readable for active organizations |
| `media_assets` | `branch_id`, `storage_path text`, `mime_type text`, `alt jsonb`, `width int`, `height int`, `bytes int`, `is_public bool` |
| `website_pages` | `branch_id`, `slug text`, `page_type text` (`page`, `article`), `title jsonb`, `excerpt jsonb`, `body jsonb`, `seo_title jsonb`, `seo_description jsonb`, `og_image_media_id uuid`, `noindex bool`, `status`, `publish_at timestamptz`, `published_at timestamptz` — unique `(organization_id, slug)` |
| `website_navigation` | `location text` (`header`, `footer`), `label jsonb`, `href text`, `position int`, `is_visible bool` |
| `sermon_series` | `slug text`, `title jsonb`, `description jsonb`, `status` — unique `(organization_id, slug)` |
| `sermons` | `branch_id`, `series_id`, `slug text`, `title jsonb`, `speaker_name text`, `preached_on date`, `scripture_refs text[]`, `description jsonb`, `language text` (`fr`, `en`, `other`), `video_url text`, `audio_url text`, `thumbnail_media_id uuid`, `topics text[]`, `status`, `published_at` — unique `(organization_id, slug)` |
| `announcements` | `branch_id`, `title jsonb`, `body jsonb`, `starts_at`, `ends_at`, `status` |
| `events` | `branch_id`, `slug text`, `title jsonb`, `description jsonb`, `venue text`, `starts_at`, `ends_at`, `is_public bool`, `capacity int`, `registration_open bool`, `status` — unique `(organization_id, slug)`. Registration itself is a later phase. |
| `service_schedules` | `branch_id`, `weekday smallint` (0 = Sunday), `start_time time`, `label jsonb`, `position int`, `is_active bool` — publicly readable when active |
| `contact_inquiries` | `branch_id`, `kind text` (`contact`, `visit`), `name text`, `email text`, `phone text`, `message text`, `preferred_locale text`, `consent_given bool not null`, `status text` (`new`, `in_progress`, `closed`), `handled_by uuid` |
| `content_revisions` | `entity_table text`, `entity_id uuid`, `action text`, `from_status`, `to_status`, `actor_profile_id uuid`, `snapshot jsonb` — append-only publication history |

## Functions callable by the app

| Function | Caller | Purpose |
|---|---|---|
| `resolve_organization(p_slug)` | anonymous | Exists from Phase 1. Its argument is named `p_slug` (the one function that keeps the Phase 1 prefix; an applied function is not renamed) |
| `submit_contact_inquiry(org_slug, kind, name, email, phone, message, locale, consent)` | anonymous | Validates, requires consent, inserts one inquiry, returns nothing sensitive |
| `set_content_status(entity_table, entity_id, new_status)` | signed-in | Enforces the workflow and permissions, writes `content_revisions` |

Status changes go only through `set_content_status`; direct updates to `status` are rejected.

## Public routes

`/`, `/about`, `/leadership`, `/branches`, `/ministries`, `/sermons`, `/sermons/[slug]`, `/live`, `/events`, `/events/[slug]`, `/news`, `/news/[slug]`, `/visit`, `/contact`, `/privacy`, `/terms`, plus any published `website_pages` slug. `/giving`, `/prayer`, `/academy`, `/bible-reading` show an honest "coming soon" page until their modules ship.

## Admin routes

`/app/website` (overview), `/app/website/pages`, `/app/website/navigation`, `/app/website/sermons`, `/app/website/events`, `/app/website/announcements`, `/app/website/service-times`, `/app/website/sections` (homepage sections), `/app/website/profile` (church public profile and branding), `/app/website/inquiries`, `/app/website/media`.

## As built in the database (19 December 2026)

Differences from the contract above; names are unchanged.

- The five workflow tables also carry `published_at` and `archived_at`; `media_assets` has `archived_at`; `content_revisions` has `branch_id` and no `updated_at` / `updated_by`.
- Content is editable only while it is a draft. Editing one's own draft needs `cms.create`.
- Navigation, service times and the church public profile need `cms.publish`.
- A published event is public only when `is_public` is true.
- Function arguments use the contract names without a prefix (`org_slug`, `kind`, `entity_table`, …). Exception: `resolve_organization(p_slug)` and `accept_invitation(p_token)` from Phase 1 keep their prefix; call them with those names.
- Enquiries need `inquiries.view` or `inquiries.manage`.
- Storage policies are written but not applied or tested: `supabase/storage/storage_policies.NOT_APPLIED.sql`.
- Row types for the app: `supabase/types/database.ts` (hand-built; replace with generated types once the online project exists).

## Gaps closed (19 December 2026, migrations `20261219120000` and `20261219120100`)

Found while building the front end; nothing applied earlier was renamed or removed.

| Object | What was added |
|---|---|
| `website_sections` (new table) | `code text`, `content jsonb`, `position int`, `is_visible bool` — unique `(organization_id, code)`. One row per homepage section and church. Codes used by the app: `hero`, `about`, `vision`, `mission`, `departments`, `magazine`, `closing_call`, `footer`. No workflow: live at once, like navigation. Public read when `is_visible` (active organization, `website` in the plan); staff read with `cms.view`; insert and update with `cms.publish` at organization scope; no delete (hide instead). |
| `organization_public_profiles` | `address_i18n jsonb`, `landmark jsonb`, `pastor_name_i18n jsonb` (bilingual). `address` and `pastor_name` stay as the language-neutral fallback. |
| `service_schedules` | `end_time time` (optional, later than `start_time`). |
| `events` | `is_all_day bool` (default false): dates are shown without times. |
| `public_branches(org_slug)` | anonymous. Returns `id, name, is_headquarters, address, service_times` of the active, non-archived branches of an active organization with the `website` module, headquarters first. The `branches` table stays closed to visitors. |
| `my_permissions(org_id)` | signed-in. Returns `permission_code, scope_type, region_id, branch_id`: the caller's effective permissions in that organization (same rules as the policies). For display only. |

Shape of `website_sections.content` per code (bilingual texts are `{"fr", "en"}`), defined and validated in `src/modules/website/sections.ts`:

| Code | Content |
|---|---|
| `hero` | `eyebrow`, `actions[]` (three button labels). The hero headline and message are `welcome_headline` / `welcome_message` of the public profile. |
| `about` | `church_description` |
| `vision` | `eyebrow`, `headline`, `text` |
| `mission` | `eyebrow`, `headline`, `intro`, `pillars[] {title, text}`, `values {fr: string[], en: string[]}` |
| `departments` | `headline`, `intro`, `items[] {name, text}` |
| `magazine` | `name` (plain text), `description`, `issues[] {number, date "YYYY-MM", title}` |
| `closing_call` | `eyebrow`, `headline` |
| `footer` | `tagline`, `verse`, `city` |

Pastors' names and title are on the public profile (`pastor_name_i18n`, `pastor_title`).

## Phase 2b additions (19 December 2026, migration `20261219130000`)

| Object | What was added |
|---|---|
| `media_assets` | `static_path text` — interim: a file under `/churches/{slug}/` deployed with the site; when set, the site serves it instead of the Storage URL. Back office only. |
| `events` | `image_media_id uuid` (poster or photo). |
| `service_schedules` | `is_main bool` (default true): false for weekly gatherings that are not main services. |
| `website_sections` codes | `about_page` and `gallery` (no CMS editor yet). `departments.items[]` gain `kind`, `when`, `page` (slug of a published page), `image` (media id); `magazine.issues[]` gain `subtitle`, `summary`, `image`; `magazine.note`. Shapes: `src/modules/website/sections.ts`. |
| `organization_public_profiles.social` | key `maps` (link used for directions). |
| Routes | `/gallery`. `/giving` shows a published page with that slug (information only) instead of "coming soon". A page whose slug a department card points at is shown as that department's page. |
