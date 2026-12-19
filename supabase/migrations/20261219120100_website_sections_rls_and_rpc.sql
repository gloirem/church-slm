-- Phase 2 gaps · 02 · triggers, grants and policies for website_sections;
-- public branch listing; the caller's effective permissions.

-- ---------------------------------------------------------------------------
-- website_sections: tenant key immutable, stamping, audit — as on every table.
-- ---------------------------------------------------------------------------
create trigger website_sections_lock_tenant before update on public.website_sections
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.website_sections
  for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.website_sections
  for each row execute function app.audit();

-- ---------------------------------------------------------------------------
-- Privileges and RLS. Same pattern as website_navigation (live at once):
--   public   SELECT when is_visible, organization active, `website` in its plan;
--   staff    cms.view reads every row; cms.publish (organization scope) writes —
--            the same permission as the church public profile.
-- No DELETE privilege for API roles: a section is hidden with is_visible.
-- ---------------------------------------------------------------------------
grant all on public.website_sections to service_role;
grant select on public.website_sections to anon, authenticated;
grant insert, update on public.website_sections to authenticated;

alter table public.website_sections enable row level security;

create policy website_sections_public_select on public.website_sections
  for select to anon, authenticated
  using (is_visible and organization_id = any ((select app.public_org_ids('website'))::uuid[]));
create policy website_sections_select on public.website_sections for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('cms.view'))::uuid[]));
create policy website_sections_insert on public.website_sections for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]));
create policy website_sections_update on public.website_sections for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('cms.publish'))::uuid[]));

-- ---------------------------------------------------------------------------
-- public_branches — the places of worship a visitor may see (/branches).
--
-- `branches` itself stays closed to anon: the table also carries the internal
-- code, region, status, archive state, timezone and staff ids, and RLS cannot
-- hide columns. Why a function and not a view (same reasoning as
-- resolve_organization in Phase 1):
--   * the column list is fixed here, in one reviewed place: id, name,
--     is_headquarters, address, service_times — the fields the church fills in
--     to be shown (see the column comments in the structure migration);
--   * it answers for ONE slug the caller already knows, so nobody can list the
--     branches of every church on the platform;
--   * a view would either bypass RLS with its owner's rights or need an anon
--     policy on the whole base table (test A08 keeps `public` free of views).
-- Same public rule as the rest of the website: organization active and
-- `website` in its plan; and only branches that are active and not archived.
-- Unknown, suspended or site-less church: no row (no oracle).
-- ---------------------------------------------------------------------------
create function public.public_branches(org_slug text)
returns table (id uuid, name text, is_headquarters boolean, address text, service_times jsonb)
language sql stable security definer set search_path = '' as $$
  select b.id, b.name, b.is_headquarters, b.address, b.service_times
  from public.organizations o
  join public.branches b on b.organization_id = o.id
  where o.slug = lower(btrim(org_slug))
    and o.status = 'active'
    and app._module_enabled(o.id, 'website')
    and b.status = 'active'
    and b.archived_at is null
  order by b.is_headquarters desc, b.name, b.id
$$;
grant execute on function public.public_branches(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- my_permissions — "which permissions do I hold in this church, and where?"
--
-- So that the app stops reading role_assignments / role_permissions and
-- re-implementing the rules. Rows come from app.my_grants(), the same source
-- the policies use: assignment live and not revoked, role not archived, login
-- not suspended, organization active, module of the permission in the plan,
-- scope ceiling respected. One row per permission and scope:
--   scope_type 'organization' → the whole church (region_id, branch_id null)
--   scope_type 'region' / 'branch' → that region / branch only
-- Identity is auth.uid() — there is no way to ask about somebody else — and an
-- organization the caller holds nothing in simply returns no row. Platform
-- grants are not listed (they belong to no organization).
-- For display and navigation only: every read and write is still decided by RLS.
-- ---------------------------------------------------------------------------
create function public.my_permissions(org_id uuid)
returns table (permission_code text, scope_type text, region_id uuid, branch_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct p.code, g.scope_type, g.region_id, g.branch_id
  from public.permissions p
  cross join lateral app.my_grants(p.code) g
  where g.organization_id = org_id
  order by 1, 2, 3, 4
$$;
grant execute on function public.my_permissions(uuid) to authenticated;
