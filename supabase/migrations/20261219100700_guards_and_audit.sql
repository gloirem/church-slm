-- Phase 1 foundation · 08 · guard triggers and the audit trigger.
--
-- RLS decides WHICH ROWS a user may touch; it cannot say which COLUMNS may
-- change or enforce cross-row invariants. Those rules live here.
--   * Invariants (check_*) apply to every role, service_role included.
--   * Column guards (guard_*) apply to API users only — see app.is_api_user().

-- ---------------------------------------------------------------------------
-- Invariants
-- ---------------------------------------------------------------------------

-- role_permissions: tenant key mirrors the role; platform permissions live only
-- in platform roles and tenant permissions only in tenant roles.
create function app.check_role_permission() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.roles;
  v_kind text;
begin
  select * into v_role from public.roles r where r.id = new.role_id;
  select p.scope_kind into v_kind from public.permissions p where p.code = new.permission_code;
  if new.organization_id is distinct from v_role.organization_id then
    raise exception 'role_permissions.organization_id must match the role' using errcode = '23514';
  end if;
  if (v_kind = 'platform') <> (v_role.max_scope = 'platform') then
    raise exception 'permission % (% scope) cannot be part of role %', new.permission_code, v_kind, v_role.code
      using errcode = '23514';
  end if;
  return new;
end $$;

create trigger role_permissions_check before insert or update on public.role_permissions
  for each row execute function app.check_role_permission();

-- role_assignments (on insert):
--   * the role is a system role or belongs to the same organization;
--   * scope not wider than the role's max_scope; platform roles ⇔ platform scope;
--   * platform staff accounts and church accounts are kept separate: a login
--     cannot hold a platform assignment and a tenant assignment at the same
--     time. This is what makes "Super Administrator has no church content
--     access" hold even against a cooperating church administrator.
create function app.check_role_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.roles;
begin
  select * into v_role from public.roles r where r.id = new.role_id;
  if v_role.organization_id is not null and v_role.organization_id is distinct from new.organization_id then
    raise exception 'role belongs to another organization' using errcode = '23514';
  end if;
  if app.scope_rank(new.scope_type) > app.scope_rank(v_role.max_scope)
     or (new.scope_type = 'platform') <> (v_role.max_scope = 'platform') then
    raise exception 'role % cannot be assigned at % scope', v_role.code, new.scope_type using errcode = '23514';
  end if;
  if exists (
    select 1 from public.role_assignments ra
    where ra.profile_id = new.profile_id and ra.revoked_at is null
      and (ra.scope_type = 'platform') <> (new.scope_type = 'platform')
  ) then
    raise exception 'a login cannot hold platform and church assignments at the same time' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger role_assignments_check before insert on public.role_assignments
  for each row execute function app.check_role_assignment();

-- role_assignments (on update): an assignment is a fact. Only its end can be
-- edited (valid_to, revoked_at, revoked_by); a revocation is final. To change
-- role or scope, revoke and grant again — both steps are audited.
create function app.guard_role_assignment_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.organization_id, new.profile_id, new.role_id, new.scope_type, new.region_id,
      new.branch_id, new.ministry_id, new.valid_from, new.granted_by)
     is distinct from
     (old.organization_id, old.profile_id, old.role_id, old.scope_type, old.region_id,
      old.branch_id, old.ministry_id, old.valid_from, old.granted_by) then
    raise exception 'role assignments are immutable: revoke and grant again' using errcode = '42501';
  end if;
  if old.revoked_at is not null
     and (new.revoked_at, new.revoked_by, new.valid_to) is distinct from (old.revoked_at, old.revoked_by, old.valid_to) then
    raise exception 'a revoked assignment cannot be changed' using errcode = '42501';
  end if;
  if new.revoked_at is not null and old.revoked_at is null then
    new.revoked_at := now();
    new.revoked_by := coalesce((select auth.uid()), new.revoked_by);
  end if;
  return new;
end $$;

create trigger role_assignments_guard before update on public.role_assignments
  for each row execute function app.guard_role_assignment_update();

-- ---------------------------------------------------------------------------
-- Column guards (API users)
-- ---------------------------------------------------------------------------

-- organizations: a church may edit its own name, locale and timezone; status,
-- slug and base currency belong to the platform.
create function app.guard_organization_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user()
     and (new.status, new.slug, new.base_currency) is distinct from (old.status, old.slug, old.base_currency)
     and not app.has_permission('platform.tenants.manage') then
    raise exception 'status, slug and base currency are managed by the platform' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger organizations_guard before update on public.organizations
  for each row execute function app.guard_organization_update();

-- persons: the "own record" policy lets a person edit their own contact details.
-- It must not let them move themselves to another branch, re-link the login,
-- change their type or archive themselves; those need the matching permission
-- in the person's (current) branch.
create function app.guard_person_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if (new.primary_branch_id, new.profile_id, new.person_type)
       is distinct from (old.primary_branch_id, old.profile_id, old.person_type)
     and not app.has_permission('persons.edit', old.organization_id, old.primary_branch_id) then
    raise exception 'branch, login link and person type need persons.edit' using errcode = '42501';
  end if;
  if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    if not app.has_permission('persons.archive', old.organization_id, old.primary_branch_id) then
      raise exception 'archiving needs persons.archive' using errcode = '42501';
    end if;
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

create trigger persons_guard before update on public.persons
  for each row execute function app.guard_person_update();

-- invitations: through the API an invitation can only be revoked while pending.
-- Acceptance happens in public.accept_invitation() (SECURITY DEFINER).
create function app.guard_invitation_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() and not (
       old.status = 'pending' and new.status = 'revoked'
       and (to_jsonb(new) - array['status', 'updated_at', 'updated_by'])
         = (to_jsonb(old) - array['status', 'updated_at', 'updated_by'])
     ) then
    raise exception 'an invitation can only be revoked while pending' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger invitations_guard before update on public.invitations
  for each row execute function app.guard_invitation_update();

-- Tenant key is immutable on every organization-owned table.
create trigger regions_lock_tenant          before update on public.regions          for each row execute function app.lock_tenant_key();
create trigger branches_lock_tenant         before update on public.branches         for each row execute function app.lock_tenant_key();
create trigger settings_lock_tenant         before update on public.settings         for each row execute function app.lock_tenant_key();
create trigger persons_lock_tenant          before update on public.persons          for each row execute function app.lock_tenant_key();
create trigger roles_lock_tenant            before update on public.roles            for each row execute function app.lock_tenant_key();
create trigger invitations_lock_tenant      before update on public.invitations      for each row execute function app.lock_tenant_key();
create trigger subscriptions_lock_tenant    before update on public.organization_subscriptions for each row execute function app.lock_tenant_key();

-- ---------------------------------------------------------------------------
-- Stamping (created_by / updated_by / updated_at). Named zz_* so it fires after
-- the guards (triggers fire in name order) and its values cannot be overridden.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in
    select c.table_name from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format(
      'create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
end $$;
-- role_permissions has created_by but no updated_at.
create trigger zz_stamp before insert on public.role_permissions
  for each row execute function app.stamp();

-- ---------------------------------------------------------------------------
-- Audit trail (design §7.2)
-- ---------------------------------------------------------------------------

-- Client address as forwarded by the API gateway; null when absent or malformed.
create function app.request_header(p_name text) returns text
language plpgsql stable set search_path = '' as $$
begin
  return nullif(current_setting('request.headers', true), '')::jsonb ->> p_name;
exception when others then
  return null;
end $$;

create function app.request_ip() returns inet
language plpgsql stable set search_path = '' as $$
begin
  return nullif(btrim(split_part(app.request_header('x-forwarded-for'), ',', 1)), '')::inet;
exception when others then
  return null;
end $$;

-- Generic row audit. Trigger arguments = column names never to be copied into
-- the log (secrets). UPDATE stores only the columns that changed, which keeps
-- duplicated personal data to a minimum; no-op updates are not logged.
create function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_hidden  text[] := tg_argv::text[] || array['updated_at', 'updated_by'];
  v_old     jsonb  := case when tg_op <> 'INSERT' then to_jsonb(old) - v_hidden end;
  v_new     jsonb  := case when tg_op <> 'DELETE' then to_jsonb(new) - v_hidden end;
  v_row     jsonb  := coalesce(v_new, v_old);
  v_changed text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into v_changed
    from jsonb_each(v_new) n
    where n.value is distinct from v_old -> n.key;
    if v_changed is null then return null; end if;
    select jsonb_object_agg(k, v_old -> k), jsonb_object_agg(k, v_new -> k)
      into v_old, v_new
    from unnest(v_changed) k;
  end if;

  insert into public.audit_logs (
    organization_id, actor_profile_id, action, table_name, row_id,
    changed_columns, old_values, new_values, request_id, ip)
  values (
    case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid
         else (v_row ->> 'organization_id')::uuid end,
    (select auth.uid()), tg_op, tg_table_name, (v_row ->> 'id')::uuid,
    v_changed, v_old, v_new, app.request_header('x-request-id'), app.request_ip());
  return null;
end $$;

create trigger audit after insert or update or delete on public.plans                      for each row execute function app.audit();
create trigger audit after insert or update or delete on public.plan_modules               for each row execute function app.audit();
create trigger audit after insert or update or delete on public.organizations              for each row execute function app.audit();
create trigger audit after insert or update or delete on public.organization_subscriptions for each row execute function app.audit();
create trigger audit after insert or update or delete on public.regions                    for each row execute function app.audit();
create trigger audit after insert or update or delete on public.branches                   for each row execute function app.audit();
create trigger audit after insert or update or delete on public.settings                   for each row execute function app.audit();
create trigger audit after insert or update or delete on public.profiles                   for each row execute function app.audit('last_seen_at');
create trigger audit after insert or update or delete on public.persons                    for each row execute function app.audit();
create trigger audit after insert or update or delete on public.roles                      for each row execute function app.audit();
create trigger audit after insert or update or delete on public.role_permissions           for each row execute function app.audit();
create trigger audit after insert or update or delete on public.role_assignments           for each row execute function app.audit();
create trigger audit after insert or update or delete on public.invitations                for each row execute function app.audit('token_hash');
create trigger audit after insert                     on public.consent_records            for each row execute function app.audit();

grant execute on function app.request_header(text), app.request_ip() to authenticated;
