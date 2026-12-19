-- =============================================================================
--  NOT APPLIED AUTOMATICALLY.  NOT TESTED.  DO NOT MOVE INTO migrations/ AS IS.
-- =============================================================================
-- Intended Storage buckets and `storage.objects` policies for Phase 2 media.
-- This file lives outside supabase/migrations and supabase/seed on purpose: the
-- local test cluster has no `storage` schema, so nothing below has ever run.
--
-- VERIFY AGAINST CURRENT SUPABASE DOCS before applying, line by line:
--   * the columns of storage.buckets (public, file_size_limit, allowed_mime_types)
--     and whether buckets should be created by SQL at all, or with the dashboard /
--     `supabase/config.toml` [storage.buckets.*];
--   * the helper storage.foldername(name) (returns the path segments as text[]);
--   * that a PUBLIC bucket serves objects by URL to anyone WITHOUT a select policy,
--     and that a select policy on a public bucket only adds the ability to LIST;
--   * which role owns storage.objects and whether the migration role may create
--     policies on it;
--   * that policy expressions may call functions of schema `app` (the Storage API
--     runs as `authenticated` / `anon`, like the Data API);
--   * upsert / overwrite needs SELECT + UPDATE in addition to INSERT;
--   * signed-URL behaviour for the private bucket (a URL already issued probably
--     stays valid until it expires even if access is revoked — design §7.1).
--
-- Design (02-database-security.md §7.1)
--   public-media   public bucket: files of the public website only.
--   org-files      private bucket: everything else a church uploads in Phase 2
--                  (drafts' attachments, originals). Served by short-lived signed
--                  URLs created server-side after a permission check.
--   Path:  {organization_id}/{branch_id | 'hq'}/{entity}/{entity_id}/{uuid}.{ext}
--   The FIRST segment is the tenant. public.media_assets.storage_path stores the
--   same path and its check constraint enforces the same first segment.
--
-- What the database cannot guarantee, to handle in the upload code:
--   * a public file is public the moment it is uploaded, whatever
--     media_assets.is_public or the page status says — so only upload to
--     public-media what may be seen; keep work in progress in org-files;
--   * deleting / archiving a media_assets row does not delete the object;
--   * the declared MIME type is the client's claim: re-check server-side.
-- =============================================================================

-- ---- buckets ----------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('public-media', 'public-media', true,  10485760,   -- 10 MB — PROPOSED limit
     array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']),
  ('org-files',    'org-files',    false, 26214400,   -- 25 MB — PROPOSED limit
     array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif',
           'application/pdf', 'audio/mpeg', 'audio/mp4', 'audio/ogg'])
on conflict (id) do nothing;
-- No SVG and no HTML in either list (script execution from the storage origin).
-- Video stays on an external host (design §7.1): no video type is allowed.

-- ---- helper expressions used below ------------------------------------------
--   (storage.foldername(name))[1]   organization id, as text
--   (storage.foldername(name))[2]   branch id as text, or 'hq' for organization-wide
-- Scope rule, same as the tables: 'hq' needs the permission at organization
-- scope; a branch folder needs it for that branch.

-- ---- public-media ------------------------------------------------------------
-- Read by URL needs no policy (public bucket). No select policy for anon: a
-- visitor must not be able to LIST a church's files.
create policy "public-media: staff list their organization's files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'public-media'
    and (
      ((storage.foldername(name))[2] = 'hq'
        and (storage.foldername(name))[1] in (select o::text from unnest((select app.permission_org_ids('cms.view'))::uuid[]) o))
      or (storage.foldername(name))[2] in (select b::text from unnest((select app.branch_ids('cms.view'))::uuid[]) b)
    )
  );

create policy "public-media: staff with cms.create upload into their scope"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'public-media'
    and (
      ((storage.foldername(name))[2] = 'hq'
        and (storage.foldername(name))[1] in (select o::text from unnest((select app.permission_org_ids('cms.create'))::uuid[]) o))
      or ((storage.foldername(name))[2] in (select b::text from unnest((select app.branch_ids('cms.create'))::uuid[]) b)
          -- the branch must belong to the organization named in the first segment
          and exists (select 1 from public.branches br
                      where br.id::text = (storage.foldername(name))[2]
                        and br.organization_id::text = (storage.foldername(name))[1]))
    )
  );

-- Replacing or removing a public file changes the live site: publisher only.
create policy "public-media: publishers replace files in their scope"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'public-media'
    and (
      ((storage.foldername(name))[2] = 'hq'
        and (storage.foldername(name))[1] in (select o::text from unnest((select app.permission_org_ids('cms.publish'))::uuid[]) o))
      or (storage.foldername(name))[2] in (select b::text from unnest((select app.branch_ids('cms.publish'))::uuid[]) b)
    )
  )
  with check (
    bucket_id = 'public-media'
    and (
      ((storage.foldername(name))[2] = 'hq'
        and (storage.foldername(name))[1] in (select o::text from unnest((select app.permission_org_ids('cms.publish'))::uuid[]) o))
      or (storage.foldername(name))[2] in (select b::text from unnest((select app.branch_ids('cms.publish'))::uuid[]) b)
    )
  );

create policy "public-media: publishers delete files in their scope"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'public-media'
    and (
      ((storage.foldername(name))[2] = 'hq'
        and (storage.foldername(name))[1] in (select o::text from unnest((select app.permission_org_ids('cms.publish'))::uuid[]) o))
      or (storage.foldername(name))[2] in (select b::text from unnest((select app.branch_ids('cms.publish'))::uuid[]) b)
    )
  );

-- ---- org-files (private) ------------------------------------------------------
-- Nothing for anon. Read = cms.view in scope (this is also what lets a signed-in
-- staff member create a signed URL); write = cms.create; delete = cms.archive.
create policy "org-files: staff read files in their scope"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'org-files'
    and (
      ((storage.foldername(name))[2] = 'hq'
        and (storage.foldername(name))[1] in (select o::text from unnest((select app.permission_org_ids('cms.view'))::uuid[]) o))
      or (storage.foldername(name))[2] in (select b::text from unnest((select app.branch_ids('cms.view'))::uuid[]) b)
    )
  );

create policy "org-files: staff with cms.create upload into their scope"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'org-files'
    and (
      ((storage.foldername(name))[2] = 'hq'
        and (storage.foldername(name))[1] in (select o::text from unnest((select app.permission_org_ids('cms.create'))::uuid[]) o))
      or ((storage.foldername(name))[2] in (select b::text from unnest((select app.branch_ids('cms.create'))::uuid[]) b)
          and exists (select 1 from public.branches br
                      where br.id::text = (storage.foldername(name))[2]
                        and br.organization_id::text = (storage.foldername(name))[1]))
    )
  );

create policy "org-files: staff with cms.archive delete files in their scope"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'org-files'
    and (
      ((storage.foldername(name))[2] = 'hq'
        and (storage.foldername(name))[1] in (select o::text from unnest((select app.permission_org_ids('cms.archive'))::uuid[]) o))
      or (storage.foldername(name))[2] in (select b::text from unnest((select app.branch_ids('cms.archive'))::uuid[]) b)
    )
  );

-- No UPDATE policy on org-files: a private file is replaced by uploading a new
-- object under a new uuid, so that an approved revision never changes silently.

-- Tests to write once a real project exists (design §8 test 24):
--   * an org2 user uploads to / lists / signs a URL for an org1 path  → denied
--   * anon lists public-media and org-files                            → denied
--   * a B1 author uploads under the B2 folder or under hq              → denied
--   * a path whose branch folder belongs to another organization      → denied
