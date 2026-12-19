-- Phase 2 website and CMS · 03 · grants, row level security and policies.
-- Contract: docs/phase-2-contract.md. Design §6.2 (tier T0 public-publishable).
--
-- Two kinds of policy:
--
--   *_public_select  TO anon, authenticated — the public website. A row is
--       public when its organization is active AND the organization's plan
--       includes the table's module AND the row itself is publishable
--       (published, not archived, publish_at due — or is_visible / is_active /
--       is_public for the tables without a workflow). These are the ONLY
--       policies in the database that name `anon`, and they are SELECT only.
--
--   the rest         TO authenticated — staff, by permission and scope:
--       cms.view     read everything in scope, whatever its status
--       cms.create   add drafts; edit your OWN drafts (author)
--       cms.edit     edit ANY draft in scope (editor)
--       cms.publish  write what is live at once: navigation, service times,
--                    the public profile (those tables have no review step)
--       cms.approve / cms.publish / cms.archive drive public.set_content_status()
--       inquiries.view / inquiries.manage  contact form submissions
--
-- Content is editable only while it is a draft: what was reviewed and approved
-- is what gets published. To correct a published page: unpublish, edit, publish.
--
-- Scope, same reading as Phase 1 `settings`:
--   branch_id is null  → organization-wide content: permission at organization scope
--   branch_id not null → permission covering that branch (organization, region or branch scope)
-- The composite foreign keys guarantee that branch_id belongs to organization_id.
--
-- Module of each table: sermon_series, sermons → `sermons`; events → `events`;
-- everything else → `website`. The cms.* and inquiries.* permissions belong to
-- `website`, so staff access to every table here needs `website` as well.

-- ---------------------------------------------------------------------------
-- 1. Privileges (default deny: Phase 1 revoked the automatic grants)
-- ---------------------------------------------------------------------------
grant all on public.organization_public_profiles, public.media_assets, public.website_pages,
             public.website_navigation, public.sermon_series, public.sermons, public.announcements,
             public.events, public.service_schedules, public.contact_inquiries, public.content_revisions
  to service_role;

grant select on public.organization_public_profiles, public.media_assets, public.website_pages,
                public.website_navigation, public.sermon_series, public.sermons, public.announcements,
                public.events, public.service_schedules, public.contact_inquiries, public.content_revisions
  to authenticated;

-- The public site: read-only, and never contact_inquiries or content_revisions.
grant select on public.organization_public_profiles, public.media_assets, public.website_pages,
                public.website_navigation, public.sermon_series, public.sermons, public.announcements,
                public.events, public.service_schedules
  to anon;

grant insert, update on public.organization_public_profiles, public.media_assets, public.website_pages,
                        public.sermon_series, public.sermons, public.announcements, public.events
  to authenticated;
grant insert, update, delete on public.website_navigation, public.service_schedules to authenticated;
-- Inquiries arrive through submit_contact_inquiry() only; staff update status / handled_by.
grant update on public.contact_inquiries to authenticated;
-- content_revisions: read-only through the API (written by set_content_status()).
-- No DELETE on content: it is archived, never deleted.

-- ---------------------------------------------------------------------------
-- 2. RLS on
-- ---------------------------------------------------------------------------
alter table public.organization_public_profiles enable row level security;
alter table public.media_assets                 enable row level security;
alter table public.website_pages                enable row level security;
alter table public.website_navigation           enable row level security;
alter table public.sermon_series                enable row level security;
alter table public.sermons                      enable row level security;
alter table public.announcements                enable row level security;
alter table public.events                       enable row level security;
alter table public.service_schedules            enable row level security;
alter table public.contact_inquiries            enable row level security;
alter table public.content_revisions            enable row level security;

-- ---------------------------------------------------------------------------
-- 3. Workflow tables: the same four policies on each, generated so that the
--    five tables cannot drift apart. Per table only three things differ:
--    the module, whether there is a branch_id, and the extra public condition.
-- ---------------------------------------------------------------------------
do $do$
declare
  r record;
  v_module text;
  v_scope  text;   -- scope predicate with a %s placeholder for the permission code
begin
  for r in
    select * from (values
      ('website_pages', 'website', true,  'and (publish_at is null or publish_at <= now())'),
      ('sermon_series', 'sermons', false, ''),
      ('sermons',       'sermons', true,  ''),
      ('announcements', 'website', true,  ''),
      ('events',        'events',  true,  'and is_public')
    ) as t (tbl, module, has_branch, public_extra)
  loop
    v_module := format('organization_id = any ((select app.public_org_ids(%L))::uuid[])', r.module);
    v_scope := case when r.has_branch then
        '((branch_id is null and organization_id = any ((select app.permission_org_ids(%1$L))::uuid[]))'
        || ' or branch_id = any ((select app.branch_ids(%1$L))::uuid[]))'
      else
        'organization_id = any ((select app.permission_org_ids(%1$L))::uuid[])'
      end;

    -- Public: published, not archived, due, active organization, module in the plan.
    execute format(
      'create policy %I on public.%I for select to anon, authenticated
         using (status = ''published'' and archived_at is null %s and %s)',
      r.tbl || '_public_select', r.tbl, r.public_extra, v_module);

    -- Staff read: everything in scope, any status.
    execute format(
      'create policy %I on public.%I for select to authenticated using (%s and %s)',
      r.tbl || '_select', r.tbl, v_module, format(v_scope, 'cms.view'));

    -- Create: drafts only (app.guard_content_workflow refuses anything else as well).
    execute format(
      'create policy %I on public.%I for insert to authenticated
         with check (status = ''draft'' and %s and %s)',
      r.tbl || '_insert', r.tbl, v_module, format(v_scope, 'cms.create'));

    -- Edit: drafts only — your own (author) or any in scope (editor). WITH CHECK
    -- repeats the rule so a draft cannot be moved into a scope you do not hold.
    execute format(
      'create policy %1$I on public.%2$I for update to authenticated
         using (status = ''draft'' and %3$s
                and ((created_by = (select auth.uid()) and %4$s) or %5$s))
         with check (status = ''draft'' and %3$s
                and ((created_by = (select auth.uid()) and %4$s) or %5$s))',
      r.tbl || '_update', r.tbl, v_module, format(v_scope, 'cms.create'), format(v_scope, 'cms.edit'));
  end loop;
end $do$;

-- ---------------------------------------------------------------------------
-- 4. Tables without a workflow
-- ---------------------------------------------------------------------------

-- == organization_public_profiles: public for an active organization with the
-- website module; written by a publisher at organization scope (it is live at once).
create policy organization_public_profiles_public_select on public.organization_public_profiles
  for select to anon, authenticated
  using (organization_id = any ((select app.public_org_ids('website'))::uuid[]));
create policy organization_public_profiles_insert on public.organization_public_profiles
  for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]));
create policy organization_public_profiles_update on public.organization_public_profiles
  for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]));

-- == website_navigation: public when visible; organization scope only.
create policy website_navigation_public_select on public.website_navigation
  for select to anon, authenticated
  using (is_visible and organization_id = any ((select app.public_org_ids('website'))::uuid[]));
create policy website_navigation_select on public.website_navigation for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('cms.view'))::uuid[]));
create policy website_navigation_insert on public.website_navigation for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]));
create policy website_navigation_update on public.website_navigation for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]));
create policy website_navigation_delete on public.website_navigation for delete to authenticated
  using (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]));

-- == service_schedules: public when active; organization-wide or per branch.
create policy service_schedules_public_select on public.service_schedules
  for select to anon, authenticated
  using (is_active and organization_id = any ((select app.public_org_ids('website'))::uuid[]));
create policy service_schedules_select on public.service_schedules for select to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.view'))::uuid[]))
         or branch_id = any ((select app.branch_ids('cms.view'))::uuid[]));
create policy service_schedules_insert on public.service_schedules for insert to authenticated
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]))
              or branch_id = any ((select app.branch_ids('cms.publish'))::uuid[]));
create policy service_schedules_update on public.service_schedules for update to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]))
         or branch_id = any ((select app.branch_ids('cms.publish'))::uuid[]))
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]))
         or branch_id = any ((select app.branch_ids('cms.publish'))::uuid[]));
create policy service_schedules_delete on public.service_schedules for delete to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]))
         or branch_id = any ((select app.branch_ids('cms.publish'))::uuid[]));

-- == media_assets: the row is public when flagged public and not archived (the
-- file itself is governed by the storage policies). Uploaders manage their own
-- rows; editors any row in scope. No DELETE: archive (archived_at).
create policy media_assets_public_select on public.media_assets
  for select to anon, authenticated
  using (is_public and archived_at is null
         and organization_id = any ((select app.public_org_ids('website'))::uuid[]));
create policy media_assets_select on public.media_assets for select to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.view'))::uuid[]))
         or branch_id = any ((select app.branch_ids('cms.view'))::uuid[]));
create policy media_assets_insert on public.media_assets for insert to authenticated
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.create'))::uuid[]))
              or branch_id = any ((select app.branch_ids('cms.create'))::uuid[]));
create policy media_assets_update on public.media_assets for update to authenticated
  using ((created_by = (select auth.uid())
          and ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.create'))::uuid[]))
               or branch_id = any ((select app.branch_ids('cms.create'))::uuid[])))
         or (branch_id is null and organization_id = any ((select app.permission_org_ids('cms.edit'))::uuid[]))
         or branch_id = any ((select app.branch_ids('cms.edit'))::uuid[]))
  with check ((created_by = (select auth.uid())
          and ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.create'))::uuid[]))
               or branch_id = any ((select app.branch_ids('cms.create'))::uuid[])))
         or (branch_id is null and organization_id = any ((select app.permission_org_ids('cms.edit'))::uuid[]))
         or branch_id = any ((select app.branch_ids('cms.edit'))::uuid[]));

-- == contact_inquiries (personal data): never public, never anon. Read needs
-- inquiries.view, follow-up needs inquiries.manage, both scoped like content.
-- No INSERT policy and no INSERT privilege: submit_contact_inquiry() only.
create policy contact_inquiries_select on public.contact_inquiries for select to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('inquiries.view'))::uuid[]))
         or branch_id = any ((select app.branch_ids('inquiries.view'))::uuid[]));
create policy contact_inquiries_update on public.contact_inquiries for update to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('inquiries.manage'))::uuid[]))
         or branch_id = any ((select app.branch_ids('inquiries.manage'))::uuid[]))
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('inquiries.manage'))::uuid[]))
         or branch_id = any ((select app.branch_ids('inquiries.manage'))::uuid[]));

-- == content_revisions: readable by staff who can see the content; no write
-- policy at all (and the append-only triggers refuse UPDATE/DELETE to everyone).
create policy content_revisions_select on public.content_revisions for select to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('cms.view'))::uuid[]))
         or branch_id = any ((select app.branch_ids('cms.view'))::uuid[]));
