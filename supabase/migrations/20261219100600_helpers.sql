-- Phase 1 foundation · 07 · authorisation helpers. Design §6.1.
--
-- All helpers are STABLE SECURITY DEFINER with an empty search_path. They are
-- owned by the migration role, which owns the tables and therefore is not
-- subject to their RLS (no FORCE ROW LEVEL SECURITY anywhere) — that is what
-- lets a policy on role_assignments call them without recursion.
-- None of them takes a user id: identity always comes from auth.uid(), so a
-- caller cannot ask "what could somebody else see".
-- Policies call them as `(select app.fn(...))` so the planner evaluates them
-- once per statement (initPlan) instead of once per row.

-- Active modules of an organization. Internal: no org-membership check.
create function app._module_enabled(p_organization_id uuid, p_module_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.modules m where m.code = p_module_code and m.is_core)
      or exists (
        select 1
        from public.organization_subscriptions s
        join public.plans p         on p.id = s.plan_id and p.is_active
        join public.plan_modules pm on pm.plan_id = s.plan_id
        where s.organization_id = p_organization_id
          and pm.module_code = p_module_code
          and s.status in ('trialing', 'active')
          and s.current_period_start <= now()
          and (s.current_period_end is null or s.current_period_end > now())
      )
$$;

-- The caller's login exists and is not suspended.
create function app.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'active')
$$;

-- Core of the model. The caller's live grants of one permission:
--   * profile active; assignment not revoked and inside its validity window;
--   * role not archived; scope_ceiling respected;
--   * tenant grants only while the organization is active and the permission's
--     module is enabled by its plan.
-- Internal (not executable by API roles).
create function app.my_grants(p_permission text)
returns table (organization_id uuid, scope_type text, region_id uuid, branch_id uuid)
language sql stable security definer set search_path = '' as $$
  select ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id
  from public.role_assignments ra
  join public.profiles pr         on pr.id = ra.profile_id and pr.status = 'active'
  join public.roles r             on r.id = ra.role_id and r.archived_at is null
  join public.role_permissions rp on rp.role_id = ra.role_id and rp.permission_code = p_permission
  join public.permissions pm      on pm.code = rp.permission_code
  left join public.organizations o on o.id = ra.organization_id
  where ra.profile_id = (select auth.uid())
    and ra.revoked_at is null
    and ra.valid_from <= now()
    and (ra.valid_to is null or ra.valid_to > now())
    and (rp.scope_ceiling is null or app.scope_rank(ra.scope_type) <= app.scope_rank(rp.scope_ceiling))
    and (
      (ra.scope_type = 'platform' and pm.scope_kind = 'platform')
      or (ra.scope_type <> 'platform' and pm.scope_kind = 'tenant'
          and o.status = 'active'
          and app._module_enabled(ra.organization_id, pm.module_code))
    )
$$;

-- Organizations the caller belongs to: any live tenant assignment (the Member
-- role included) in an active organization. Platform assignments never count,
-- so platform staff have no path into church content.
create function app.org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ra.organization_id), '{}')
  from public.role_assignments ra
  join public.profiles pr      on pr.id = ra.profile_id and pr.status = 'active'
  join public.roles r          on r.id = ra.role_id and r.archived_at is null
  join public.organizations o  on o.id = ra.organization_id and o.status = 'active'
  where ra.profile_id = (select auth.uid())
    and ra.revoked_at is null
    and ra.valid_from <= now()
    and (ra.valid_to is null or ra.valid_to > now())
$$;

-- Organizations where the caller holds the permission at ORGANIZATION scope.
create function app.permission_org_ids(p_permission text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct g.organization_id), '{}')
  from app.my_grants(p_permission) g
  where g.scope_type = 'organization'
$$;

-- Regions covered: organization scope → every region; region scope → that one.
create function app.region_ids(p_permission text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct rg.id), '{}')
  from app.my_grants(p_permission) g
  join public.regions rg
    on (g.scope_type = 'organization' and rg.organization_id = g.organization_id)
    or (g.scope_type = 'region' and rg.id = g.region_id)
$$;

-- Branches covered: organization scope → every branch of the organization;
-- region scope → the region's branches; branch scope → that branch.
-- Ministry scope covers no branch. Scope expansion lives here and nowhere else.
create function app.branch_ids(p_permission text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct b.id), '{}')
  from app.my_grants(p_permission) g
  join public.branches b
    on (g.scope_type = 'organization' and b.organization_id = g.organization_id)
    or (g.scope_type = 'region' and b.region_id = g.region_id)
    or (g.scope_type = 'branch' and b.id = g.branch_id)
$$;

-- Person rows that are the caller (one per organization at most).
create function app.my_person_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.id), '{}')
  from public.persons p
  where p.profile_id = (select auth.uid())
    and p.archived_at is null
    and p.organization_id = any (app.org_ids())
$$;

-- Does the caller hold the permission at a scope that covers the target?
--   has_permission(code)                          → platform scope
--   has_permission(code, org)                     → organization scope of org
--   has_permission(code, org, branch)             → any scope covering the branch
--   has_permission(code, org, null, region)       → any scope covering the region
create function app.has_permission(
  p_permission text,
  p_organization_id uuid default null,
  p_branch_id uuid default null,
  p_region_id uuid default null
) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when p_organization_id is null then
      exists (select 1 from app.my_grants(p_permission) g where g.scope_type = 'platform')
    when p_branch_id is not null then
      exists (select 1 from public.branches b
              where b.id = p_branch_id and b.organization_id = p_organization_id
                and b.id = any (app.branch_ids(p_permission)))
    when p_region_id is not null then
      exists (select 1 from public.regions rg
              where rg.id = p_region_id and rg.organization_id = p_organization_id
                and rg.id = any (app.region_ids(p_permission)))
    else p_organization_id = any (app.permission_org_ids(p_permission))
  end
$$;

-- Module switch for policies. Answers only for the caller's own organizations,
-- so it cannot be used to probe another church's plan.
create function app.is_module_enabled(p_organization_id uuid, p_module_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_organization_id = any (app.org_ids())
     and app._module_enabled(p_organization_id, p_module_code)
$$;

-- May the caller hand out this role at this scope? (design §4 role_assignments,
-- test plan 26–27). All of:
--   * the role exists, is not archived, is a system role or belongs to the org;
--   * the scope is not wider than the role's max_scope, and platform roles are
--     only ever assigned at platform scope (and vice versa);
--   * the caller holds access.manage (platform.access.manage) covering the scope;
--   * the caller holds, covering that same scope, EVERY permission of the role —
--     nobody can give away more than they have.
-- Ministry scope is covered by organization-scope grants only for now.
-- Self-assignment is excluded in the policies, not here.
create function app.can_grant(
  p_role_id uuid, p_organization_id uuid, p_scope_type text, p_region_id uuid, p_branch_id uuid
) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.roles r
    where r.id = p_role_id
      and r.archived_at is null
      and (r.organization_id is null or r.organization_id = p_organization_id)
      and app.scope_rank(p_scope_type) <= app.scope_rank(r.max_scope)
      and (p_scope_type = 'platform') = (r.max_scope = 'platform')
      and (p_organization_id is null) = (p_scope_type = 'platform')
      and app.has_permission(
            case when p_scope_type = 'platform' then 'platform.access.manage' else 'access.manage' end,
            p_organization_id, p_branch_id, p_region_id)
      and not exists (
        select 1 from public.role_permissions rp
        where rp.role_id = r.id
          and not app.has_permission(rp.permission_code, p_organization_id, p_branch_id, p_region_id)
      )
  )
$$;

-- Tenant bootstrap: a platform administrator may invite the FIRST Organization
-- Administrator of an organization that nobody administers yet. It is the only
-- way platform staff touch tenant access, it is audited, and it stops working
-- as soon as the organization has any assignment.
create function app.is_bootstrap_invite(p_role_id uuid, p_organization_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_permission('platform.tenants.manage')
     and exists (select 1 from public.roles r
                 where r.id = p_role_id and r.is_system and r.code = 'organization_administrator')
     and not exists (select 1 from public.role_assignments ra
                     where ra.organization_id = p_organization_id and ra.revoked_at is null)
     and not exists (select 1 from public.invitations i
                     where i.organization_id = p_organization_id and i.status = 'pending' and i.expires_at > now())
$$;

-- Logins the caller may see by name: those holding an assignment inside the
-- caller's access.view scope.
create function app.visible_profile_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct ra.profile_id), '{}')
  from public.role_assignments ra
  where (ra.scope_type in ('organization', 'ministry')
         and ra.organization_id = any (app.permission_org_ids('access.view')))
     or ra.region_id = any (app.region_ids('access.view'))
     or ra.branch_id = any (app.branch_ids('access.view'))
$$;

-- API roles may call only what policies and guard triggers need.
grant execute on function
  app.is_active(),
  app.org_ids(),
  app.permission_org_ids(text),
  app.region_ids(text),
  app.branch_ids(text),
  app.my_person_ids(),
  app.has_permission(text, uuid, uuid, uuid),
  app.is_module_enabled(uuid, text),
  app.can_grant(uuid, uuid, text, uuid, uuid),
  app.is_bootstrap_invite(uuid, uuid),
  app.visible_profile_ids()
to authenticated;
