-- Seed 01 · reference data every environment needs (idempotent: safe to re-run).
-- Apply after the migrations. Policies refer to the permission codes below, so
-- production needs this file too (see supabase/README.md).

-- ---------------------------------------------------------------------------
-- Currencies (DRC first market)
-- ---------------------------------------------------------------------------
insert into public.currencies (code, name, minor_units) values
  ('USD', '{"fr": "Dollar américain", "en": "US dollar"}', 2),
  ('CDF', '{"fr": "Franc congolais",  "en": "Congolese franc"}', 2)
on conflict (code) do update set name = excluded.name, minor_units = excluded.minor_units;

-- ---------------------------------------------------------------------------
-- Modules. `core` is always on. Only core, people, custom_roles and multi_site
-- gate anything in Phase 1; the others are listed so plans can be described now.
-- ---------------------------------------------------------------------------
insert into public.modules (code, name, is_core) values
  ('core',          '{"fr": "Socle",                     "en": "Core"}',              true),
  ('people',        '{"fr": "Personnes et membres",      "en": "People and membership"}', false),
  ('custom_roles',  '{"fr": "Rôles personnalisés",       "en": "Custom roles"}',      false),
  ('multi_site',    '{"fr": "Régions et multi-sites",    "en": "Regions and multi-site"}', false),
  ('attendance',    '{"fr": "Présences",                 "en": "Attendance"}',        false),
  ('website',       '{"fr": "Site web",                  "en": "Website"}',           false),
  ('ministries',    '{"fr": "Ministères",                "en": "Ministries"}',        false),
  ('events',        '{"fr": "Événements",                "en": "Events"}',            false),
  ('communication', '{"fr": "Communication",             "en": "Communication"}',     false),
  ('bible_reading', '{"fr": "Lecture biblique",          "en": "Bible reading"}',     false),
  ('finance',       '{"fr": "Finances",                  "en": "Finance"}',           false),
  ('pastoral',      '{"fr": "Accompagnement pastoral",   "en": "Pastoral care"}',     false),
  ('academy',       '{"fr": "Académie",                  "en": "Academy"}',           false),
  ('hr',            '{"fr": "Ressources humaines",       "en": "Human resources"}',   false)
on conflict (code) do update set name = excluded.name, is_core = excluded.is_core;

-- ---------------------------------------------------------------------------
-- Permission catalogue (Phase 1 tables only; later phases add their own).
-- ---------------------------------------------------------------------------
insert into public.permissions (code, scope_kind, module_code, description) values
  ('platform.tenants.manage', 'platform', 'core', '{"en": "Create, suspend and subscribe organizations"}'),
  ('platform.plans.manage',   'platform', 'core', '{"en": "Manage plans and their modules"}'),
  ('platform.access.manage',  'platform', 'core', '{"en": "Grant and revoke platform roles"}'),
  ('platform.audit.view',     'platform', 'core', '{"en": "Read platform-level audit events"}'),
  ('organization.edit',       'tenant',   'core', '{"en": "Edit the organization name, locale and timezone"}'),
  ('structure.manage',        'tenant',   'core', '{"en": "Manage regions and branches"}'),
  ('settings.view',           'tenant',   'core', '{"en": "Read settings"}'),
  ('settings.manage',         'tenant',   'core', '{"en": "Change settings"}'),
  ('access.view',             'tenant',   'core', '{"en": "See who holds which role"}'),
  ('access.manage',           'tenant',   'core', '{"en": "Invite users, grant and revoke roles"}'),
  ('audit.view',              'tenant',   'core', '{"en": "Read the audit and access logs"}'),
  ('roles.manage',            'tenant',   'custom_roles', '{"en": "Create and edit custom roles"}'),
  ('persons.view',            'tenant',   'people', '{"en": "See person records"}'),
  ('persons.create',          'tenant',   'people', '{"en": "Add person records"}'),
  ('persons.edit',            'tenant',   'people', '{"en": "Edit person records, branch and login link"}'),
  ('persons.archive',         'tenant',   'people', '{"en": "Archive and restore person records"}'),
  ('persons.export',          'tenant',   'people', '{"en": "Export person records (enforced by the export function, not by RLS)"}'),
  ('consent.view',            'tenant',   'people', '{"en": "See consent records"}'),
  ('consent.record',          'tenant',   'people', '{"en": "Record consent given or withdrawn"}')
on conflict (code) do update
  set scope_kind = excluded.scope_kind, module_code = excluded.module_code, description = excluded.description;

-- ---------------------------------------------------------------------------
-- System roles. 8 of the 25 roles of the design (§5.1): the ones whose
-- permissions exist in Phase 1. The other 17 (finance, ministry, pastoral, HR,
-- academy, website, small-group, volunteer, student) are added together with
-- their domain tables, because a role without permissions would only be noise.
-- ---------------------------------------------------------------------------
insert into public.roles (organization_id, code, name, is_system, max_scope) values
  (null, 'super_administrator',        '{"fr": "Super administrateur",          "en": "Super Administrator"}',        true, 'platform'),
  (null, 'organization_administrator', '{"fr": "Administrateur de l''organisation", "en": "Organization Administrator"}', true, 'organization'),
  (null, 'senior_pastor',              '{"fr": "Pasteur principal",             "en": "Senior Pastor"}',              true, 'organization'),
  (null, 'headquarters_administrator', '{"fr": "Administrateur du siège",       "en": "Headquarters Administrator"}', true, 'organization'),
  (null, 'regional_overseer',          '{"fr": "Superviseur régional",          "en": "Regional Overseer"}',          true, 'region'),
  (null, 'branch_pastor',              '{"fr": "Pasteur de branche",            "en": "Branch Pastor"}',              true, 'branch'),
  (null, 'branch_administrator',       '{"fr": "Administrateur de branche",     "en": "Branch Administrator"}',       true, 'branch'),
  (null, 'member',                     '{"fr": "Membre",                        "en": "Member"}',                     true, 'organization')
on conflict (organization_id, code) do update set name = excluded.name, max_scope = excluded.max_scope;

-- Role → permissions, from the default matrix (design §5.2) restricted to
-- Phase 1 domains. The seed is authoritative for system roles: rows missing
-- from the list are removed, new ones added, unchanged ones left alone (so a
-- re-run writes nothing to the audit log).
--   * Super Administrator: platform permissions only — no church content.
--   * Member: no permission at all. The assignment makes the login part of the
--     organization; access to its own record comes from the own-record policies.
--   * Only the Organization Administrator can grant roles (matrix "Users …M").
with wanted (role_code, permission_code) as (values
  ('super_administrator', 'platform.tenants.manage'),
  ('super_administrator', 'platform.plans.manage'),
  ('super_administrator', 'platform.access.manage'),
  ('super_administrator', 'platform.audit.view'),

  ('organization_administrator', 'organization.edit'),
  ('organization_administrator', 'structure.manage'),
  ('organization_administrator', 'settings.view'),
  ('organization_administrator', 'settings.manage'),
  ('organization_administrator', 'access.view'),
  ('organization_administrator', 'access.manage'),
  ('organization_administrator', 'audit.view'),
  ('organization_administrator', 'roles.manage'),
  ('organization_administrator', 'persons.view'),
  ('organization_administrator', 'persons.create'),
  ('organization_administrator', 'persons.edit'),
  ('organization_administrator', 'persons.archive'),
  ('organization_administrator', 'persons.export'),
  ('organization_administrator', 'consent.view'),
  ('organization_administrator', 'consent.record'),

  ('senior_pastor', 'settings.view'),
  ('senior_pastor', 'access.view'),
  ('senior_pastor', 'persons.view'),
  ('senior_pastor', 'persons.export'),
  ('senior_pastor', 'consent.view'),

  ('headquarters_administrator', 'settings.view'),
  ('headquarters_administrator', 'access.view'),
  ('headquarters_administrator', 'persons.view'),
  ('headquarters_administrator', 'persons.create'),
  ('headquarters_administrator', 'persons.edit'),
  ('headquarters_administrator', 'persons.archive'),
  ('headquarters_administrator', 'consent.view'),
  ('headquarters_administrator', 'consent.record'),

  ('regional_overseer', 'access.view'),
  ('regional_overseer', 'persons.view'),
  ('regional_overseer', 'consent.view'),

  ('branch_pastor', 'access.view'),
  ('branch_pastor', 'persons.view'),
  ('branch_pastor', 'persons.create'),
  ('branch_pastor', 'persons.edit'),
  ('branch_pastor', 'consent.view'),
  ('branch_pastor', 'consent.record'),

  ('branch_administrator', 'settings.view'),
  ('branch_administrator', 'settings.manage'),
  ('branch_administrator', 'access.view'),
  ('branch_administrator', 'persons.view'),
  ('branch_administrator', 'persons.create'),
  ('branch_administrator', 'persons.edit'),
  ('branch_administrator', 'persons.archive'),
  ('branch_administrator', 'persons.export'),
  ('branch_administrator', 'consent.view'),
  ('branch_administrator', 'consent.record')
),
removed as (
  delete from public.role_permissions rp
  using public.roles r
  where r.id = rp.role_id and r.is_system
    and not exists (select 1 from wanted w where w.role_code = r.code and w.permission_code = rp.permission_code)
)
insert into public.role_permissions (role_id, organization_id, permission_code)
select r.id, null, w.permission_code
from wanted w
join public.roles r on r.is_system and r.code = w.role_code
on conflict (role_id, permission_code) do nothing;

-- ---------------------------------------------------------------------------
-- Plans — PROPOSED. Neutral codes, NOT PRICED (price_* stay null) and the
-- module split below is a working proposal for the owner to confirm, not a
-- commercial decision. Each plan includes everything of the one before it.
-- ---------------------------------------------------------------------------
insert into public.plans (code, name, description, sort_order) values
  ('entry',     '{"fr": "Entry",     "en": "Entry"}',     '{"en": "PROPOSED — unpriced"}', 10),
  ('essential', '{"fr": "Essential", "en": "Essential"}', '{"en": "PROPOSED — unpriced"}', 20),
  ('growth',    '{"fr": "Growth",    "en": "Growth"}',    '{"en": "PROPOSED — unpriced"}', 30),
  ('network',   '{"fr": "Network",   "en": "Network"}',   '{"en": "PROPOSED — unpriced"}', 40)
on conflict (code) do update
  set name = excluded.name, description = excluded.description, sort_order = excluded.sort_order;

with wanted (module_code, from_sort_order) as (values
  -- PROPOSED mapping: module, first plan (by sort_order) that includes it
  ('core',          10), ('people',        10), ('attendance',    10), ('website',       10),
  ('ministries',    20), ('events',        20), ('communication', 20), ('bible_reading', 20),
  ('finance',       30), ('pastoral',      30), ('academy',       30), ('custom_roles',  30),
  ('multi_site',    40), ('hr',            40)
),
target as (
  select p.id as plan_id, w.module_code
  from wanted w
  join public.plans p on p.code in ('entry', 'essential', 'growth', 'network') and p.sort_order >= w.from_sort_order
),
removed as (
  delete from public.plan_modules pm
  using public.plans p
  where p.id = pm.plan_id and p.code in ('entry', 'essential', 'growth', 'network')
    and not exists (select 1 from target t where t.plan_id = pm.plan_id and t.module_code = pm.module_code)
)
insert into public.plan_modules (plan_id, module_code)
select plan_id, module_code from target
on conflict (plan_id, module_code) do nothing;
