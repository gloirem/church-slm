-- Phase 1 foundation · 09 · grants, row level security and policies. Design §6.
--
-- Default deny, in three layers:
--   1. table privileges: anon has none; authenticated gets only the verbs listed;
--   2. RLS enabled on every table, so a verb without a policy matches no row;
--   3. every policy is `TO authenticated` and starts from the caller's own
--      organizations / scopes as resolved by the app.* helpers.
-- service_role bypasses RLS and must only ever be used server-side.
--
-- Reading guide for the predicates:
--   (select app.org_ids())                  organizations the caller belongs to
--   (select app.permission_org_ids('x'))    … where they hold x at organization scope
--   (select app.branch_ids('x'))            branches where they hold x (scope-expanded)
--   (select app.my_person_ids())            person rows that are the caller
-- USING and WITH CHECK are both spelled out on UPDATE so a row cannot be moved
-- into a scope the caller does not control.
-- The `::uuid[]` cast after each sub-select is required: without it PostgreSQL
-- parses `= any ((select …))` as a row sub-query and compares uuid with uuid[].

-- ---------------------------------------------------------------------------
-- 1. Privileges
-- ---------------------------------------------------------------------------
revoke all on all tables    in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;

grant select on all tables in schema public to authenticated;     -- rows still filtered by RLS

grant insert, update on public.plans, public.organizations, public.organization_subscriptions,
                        public.regions, public.branches, public.persons, public.roles,
                        public.role_assignments, public.invitations to authenticated;
grant insert, update, delete on public.settings         to authenticated;
grant insert, delete         on public.plan_modules     to authenticated;
grant insert, delete         on public.role_permissions to authenticated;
grant insert                 on public.consent_records  to authenticated;
-- A login may edit only these two columns of its own profile; status is not
-- self-service (suspension is a back-office action).
grant update (display_name, locale) on public.profiles to authenticated;
-- audit_logs, access_logs, currencies, modules, permissions: read-only through the API.

-- ---------------------------------------------------------------------------
-- 2. RLS on everything
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Policies
-- ---------------------------------------------------------------------------

-- == Reference data (T0): any active login may read; only the platform writes.
create policy currencies_select on public.currencies for select to authenticated
  using ((select app.is_active()));
create policy modules_select on public.modules for select to authenticated
  using ((select app.is_active()));
create policy permissions_select on public.permissions for select to authenticated
  using ((select app.is_active()));

create policy plans_select on public.plans for select to authenticated
  using ((select app.is_active()));
create policy plans_insert on public.plans for insert to authenticated
  with check ((select app.has_permission('platform.plans.manage')));
create policy plans_update on public.plans for update to authenticated
  using ((select app.has_permission('platform.plans.manage')))
  with check ((select app.has_permission('platform.plans.manage')));

create policy plan_modules_select on public.plan_modules for select to authenticated
  using ((select app.is_active()));
create policy plan_modules_insert on public.plan_modules for insert to authenticated
  with check ((select app.has_permission('platform.plans.manage')));
create policy plan_modules_delete on public.plan_modules for delete to authenticated
  using ((select app.has_permission('platform.plans.manage')));

-- == Tenants: members see their own organization; the platform manages them.
create policy organizations_select on public.organizations for select to authenticated
  using (id = any ((select app.org_ids())::uuid[])
         or (select app.has_permission('platform.tenants.manage')));
create policy organizations_insert on public.organizations for insert to authenticated
  with check ((select app.has_permission('platform.tenants.manage')));
-- Column-level limits for the church administrator: app.guard_organization_update.
create policy organizations_update on public.organizations for update to authenticated
  using (id = any ((select app.permission_org_ids('organization.edit'))::uuid[])
         or (select app.has_permission('platform.tenants.manage')))
  with check (id = any ((select app.permission_org_ids('organization.edit'))::uuid[])
         or (select app.has_permission('platform.tenants.manage')));

create policy organization_subscriptions_select on public.organization_subscriptions for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         or (select app.has_permission('platform.tenants.manage')));
create policy organization_subscriptions_insert on public.organization_subscriptions for insert to authenticated
  with check ((select app.has_permission('platform.tenants.manage')));
create policy organization_subscriptions_update on public.organization_subscriptions for update to authenticated
  using ((select app.has_permission('platform.tenants.manage')))
  with check ((select app.has_permission('platform.tenants.manage')));

-- == Structure (T1): visible to the whole organization; managed at organization
-- scope. Regions and any branch other than the headquarters need the
-- `multi_site` module of the organization's plan.
create policy regions_select on public.regions for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy regions_insert on public.regions for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('structure.manage'))::uuid[])
              and app.is_module_enabled(organization_id, 'multi_site'));
create policy regions_update on public.regions for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('structure.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('structure.manage'))::uuid[])
              and app.is_module_enabled(organization_id, 'multi_site'));

create policy branches_select on public.branches for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy branches_insert on public.branches for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('structure.manage'))::uuid[])
              and (is_headquarters or app.is_module_enabled(organization_id, 'multi_site')));
create policy branches_update on public.branches for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('structure.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('structure.manage'))::uuid[])
              and (is_headquarters or app.is_module_enabled(organization_id, 'multi_site')));

-- == Settings (T1): organization-wide rows need the permission at organization
-- scope; branch rows need it for that branch.
create policy settings_select on public.settings for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and ((branch_id is null and organization_id = any ((select app.permission_org_ids('settings.view'))::uuid[]))
              or branch_id = any ((select app.branch_ids('settings.view'))::uuid[])));
create policy settings_insert on public.settings for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and ((branch_id is null and organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]))
              or branch_id = any ((select app.branch_ids('settings.manage'))::uuid[])));
create policy settings_update on public.settings for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and ((branch_id is null and organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]))
              or branch_id = any ((select app.branch_ids('settings.manage'))::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and ((branch_id is null and organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]))
              or branch_id = any ((select app.branch_ids('settings.manage'))::uuid[])));
create policy settings_delete on public.settings for delete to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and ((branch_id is null and organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]))
              or branch_id = any ((select app.branch_ids('settings.manage'))::uuid[])));

-- == Profiles (T2): own row, plus logins inside the caller's access.view scope.
-- A suspended login sees nothing at all, its own profile included.
create policy profiles_select on public.profiles for select to authenticated
  using ((select app.is_active())
         and (id = (select auth.uid()) or id = any ((select app.visible_profile_ids())::uuid[])));
create policy profiles_update on public.profiles for update to authenticated
  using ((select app.is_active()) and id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- == Persons (T2): tenant isolation + branch scope, or own record.
-- Column limits for the own-record path: app.guard_person_update.
create policy persons_select on public.persons for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (primary_branch_id = any ((select app.branch_ids('persons.view'))::uuid[])
              or id = any ((select app.my_person_ids())::uuid[])));
create policy persons_insert on public.persons for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and primary_branch_id = any ((select app.branch_ids('persons.create'))::uuid[]));
create policy persons_update on public.persons for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (primary_branch_id = any ((select app.branch_ids('persons.edit'))::uuid[])
              or id = any ((select app.my_person_ids())::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[])
         and (primary_branch_id = any ((select app.branch_ids('persons.edit'))::uuid[])
              or id = any ((select app.my_person_ids())::uuid[])));
-- No DELETE policy: persons are archived or anonymised, never deleted (design §7.4).

-- == Roles (T1): system roles are readable by everyone and writable by no one
-- through the API. Custom roles belong to one organization and need
-- roles.manage there (module `custom_roles`).
create policy roles_select on public.roles for select to authenticated
  using ((select app.is_active())
         and (organization_id is null or organization_id = any ((select app.org_ids())::uuid[])));
create policy roles_insert on public.roles for insert to authenticated
  with check (not is_system
              and organization_id = any ((select app.permission_org_ids('roles.manage'))::uuid[]));
create policy roles_update on public.roles for update to authenticated
  using (not is_system
         and organization_id = any ((select app.permission_org_ids('roles.manage'))::uuid[]))
  with check (not is_system
         and organization_id = any ((select app.permission_org_ids('roles.manage'))::uuid[]));

-- A custom role may only contain permissions its editor holds at organization
-- scope — so editing a role can never give anyone (the editor included) more
-- than the editor already has. Platform permissions fail this test by
-- construction (they are never held at organization scope).
create policy role_permissions_select on public.role_permissions for select to authenticated
  using ((select app.is_active())
         and (organization_id is null or organization_id = any ((select app.org_ids())::uuid[])));
create policy role_permissions_insert on public.role_permissions for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('roles.manage'))::uuid[])
              and app.has_permission(permission_code, organization_id));
create policy role_permissions_delete on public.role_permissions for delete to authenticated
  using (organization_id = any ((select app.permission_org_ids('roles.manage'))::uuid[]));

-- == Role assignments (T3).
-- Read: your own, and those inside your access.view scope.
create policy role_assignments_select on public.role_assignments for select to authenticated
  using ((select app.is_active())
         and (profile_id = (select auth.uid())
              or (scope_type in ('organization', 'ministry')
                  and organization_id = any ((select app.permission_org_ids('access.view'))::uuid[]))
              or region_id = any ((select app.region_ids('access.view'))::uuid[])
              or branch_id = any ((select app.branch_ids('access.view'))::uuid[])
              or (scope_type = 'platform' and (select app.has_permission('platform.access.manage')))));
-- Write: never for yourself; only roles you could hold yourself, at scopes you
-- administer (app.can_grant). UPDATE is limited to ending an assignment by
-- app.guard_role_assignment_update. No DELETE: history is kept.
create policy role_assignments_insert on public.role_assignments for insert to authenticated
  with check (profile_id <> (select auth.uid())
              and granted_by = (select auth.uid())
              and revoked_at is null
              and app.can_grant(role_id, organization_id, scope_type, region_id, branch_id));
create policy role_assignments_update on public.role_assignments for update to authenticated
  using (profile_id <> (select auth.uid())
         and app.can_grant(role_id, organization_id, scope_type, region_id, branch_id))
  with check (profile_id <> (select auth.uid())
         and app.can_grant(role_id, organization_id, scope_type, region_id, branch_id));

-- == Invitations (T2): an invitation is a deferred role assignment, so the same
-- rule applies, plus the one-off tenant bootstrap by the platform.
create policy invitations_select on public.invitations for select to authenticated
  using ((select app.is_active())
         and (invited_by = (select auth.uid())
              or (scope_type = 'organization'
                  and organization_id = any ((select app.permission_org_ids('access.view'))::uuid[]))
              or region_id = any ((select app.region_ids('access.view'))::uuid[])
              or branch_id = any ((select app.branch_ids('access.view'))::uuid[])));
-- Linking the future login to a person (person_id) hands that login the
-- person's own-record access, so it needs persons.edit for that person.
create policy invitations_insert on public.invitations for insert to authenticated
  with check (invited_by = (select auth.uid())
              and status = 'pending'
              and accepted_by is null and accepted_at is null
              and expires_at <= now() + interval '30 days'
              and ((app.can_grant(role_id, organization_id, scope_type, region_id, branch_id)
                    and (person_id is null
                         or exists (select 1 from public.persons p
                                    where p.id = invitations.person_id and p.profile_id is null
                                      and p.primary_branch_id = any ((select app.branch_ids('persons.edit'))::uuid[]))))
                   or (scope_type = 'organization' and person_id is null
                       and app.is_bootstrap_invite(role_id, organization_id))));
-- Revocation only (app.guard_invitation_update).
create policy invitations_update on public.invitations for update to authenticated
  using ((select app.is_active())
         and (invited_by = (select auth.uid())
              or app.can_grant(role_id, organization_id, scope_type, region_id, branch_id)))
  with check (invited_by = (select auth.uid())
              or app.can_grant(role_id, organization_id, scope_type, region_id, branch_id));

-- == Consent (T2, append-only): the person themself, or staff with the consent
-- permission in the person's branch. The EXISTS runs under the caller's own
-- persons policy, so consent staff must also be allowed to see the person.
create policy consent_records_select on public.consent_records for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (person_id = any ((select app.my_person_ids())::uuid[])
              or exists (select 1 from public.persons p
                         where p.id = consent_records.person_id
                           and p.primary_branch_id = any ((select app.branch_ids('consent.view'))::uuid[]))));
create policy consent_records_insert on public.consent_records for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and recorded_by = (select auth.uid())
              and (person_id = any ((select app.my_person_ids())::uuid[])
                   or exists (select 1 from public.persons p
                              where p.id = consent_records.person_id
                                and p.primary_branch_id = any ((select app.branch_ids('consent.record'))::uuid[]))));

-- == Audit and access logs (T3): read-only. A church sees its own trail with
-- audit.view; platform staff see platform events only (organization_id null).
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('audit.view'))::uuid[])
         or (organization_id is null and (select app.has_permission('platform.audit.view'))));
create policy access_logs_select on public.access_logs for select to authenticated
  using ((select app.is_active())
         and (profile_id = (select auth.uid())
              or organization_id = any ((select app.permission_org_ids('audit.view'))::uuid[])
              or (organization_id is null and (select app.has_permission('platform.audit.view')))));
