-- Phase 1 foundation · 05 · permissions, roles, assignments, invitations. Design §4, §5.

-- Catalogue of `domain.action` codes. Each permission belongs to a module, which
-- is how a plan switches features off: a permission of a disabled module is
-- simply not effective (see app.my_grants).
create table public.permissions (
  code        text primary key check (code ~ '^[a-z_]+(\.[a-z_]+)+$'),
  scope_kind  text not null check (scope_kind in ('platform', 'tenant')),
  module_code text not null references public.modules (code),
  description jsonb,
  created_at  timestamptz not null default now()
);
create index permissions_module_idx on public.permissions (module_code);

-- organization_id null = system role (shared, read-only to tenants).
-- max_scope = widest scope at which the role may be assigned.
create table public.roles (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id),
  code            text not null check (code ~ '^[a-z][a-z0-9_]*$'),
  name            jsonb not null,
  is_system       boolean not null default false,
  max_scope       text not null check (max_scope in ('platform', 'organization', 'region', 'branch', 'ministry')),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique nulls not distinct (organization_id, code),
  unique (organization_id, id),
  check (is_system = (organization_id is null)),
  check (is_system or max_scope <> 'platform')
);

-- organization_id is denormalised from the role (null for system roles) so the
-- policy needs no join; consistency for the null case is checked by trigger.
-- scope_ceiling (optional) = the permission is effective only when the role is
-- assigned at this scope or narrower.
create table public.role_permissions (
  role_id         uuid not null references public.roles (id) on delete cascade,
  organization_id uuid,
  permission_code text not null references public.permissions (code),
  scope_ceiling   text check (scope_ceiling in ('organization', 'region', 'branch', 'ministry')),
  created_at      timestamptz not null default now(),
  created_by      uuid,
  primary key (role_id, permission_code),
  foreign key (organization_id, role_id) references public.roles (organization_id, id)
);
create index role_permissions_org_idx        on public.role_permissions (organization_id);
create index role_permissions_permission_idx on public.role_permissions (permission_code);

-- Who holds which role at which scope. The single source of truth for
-- authorisation (never the JWT), so a revocation applies to the next query.
-- ministry_id is a plain uuid until the ministries table exists.
create table public.role_assignments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id),     -- null only for platform scope
  profile_id      uuid not null references public.profiles (id),
  role_id         uuid not null references public.roles (id),
  scope_type      text not null check (scope_type in ('platform', 'organization', 'region', 'branch', 'ministry')),
  region_id       uuid,
  branch_id       uuid,
  ministry_id     uuid,
  valid_from      timestamptz not null default now(),
  valid_to        timestamptz,
  granted_by      uuid references public.profiles (id),
  revoked_at      timestamptz,
  revoked_by      uuid references public.profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, region_id) references public.regions  (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (valid_to is null or valid_to > valid_from),
  -- exactly the key matching scope_type is set
  constraint role_assignments_scope_keys check (
    (organization_id is null) = (scope_type = 'platform')
    and (region_id   is not null) = (scope_type = 'region')
    and (branch_id   is not null) = (scope_type = 'branch')
    and (ministry_id is not null) = (scope_type = 'ministry')
  )
);
create unique index role_assignments_live_idx on public.role_assignments (
  profile_id, role_id, scope_type,
  coalesce(organization_id, '00000000-0000-0000-0000-000000000000'),
  coalesce(region_id,       '00000000-0000-0000-0000-000000000000'),
  coalesce(branch_id,       '00000000-0000-0000-0000-000000000000'),
  coalesce(ministry_id,     '00000000-0000-0000-0000-000000000000')
) where revoked_at is null;
create index role_assignments_profile_live_idx on public.role_assignments (profile_id) where revoked_at is null;
create index role_assignments_org_idx    on public.role_assignments (organization_id);
create index role_assignments_region_idx on public.role_assignments (region_id) where region_id is not null;
create index role_assignments_branch_idx on public.role_assignments (branch_id) where branch_id is not null;
create index role_assignments_role_idx   on public.role_assignments (role_id);

-- Invited users awaiting activation. Only a SHA-256 hash of the token is stored;
-- the raw token travels in the invitation e-mail and is redeemed through
-- public.accept_invitation().
create table public.invitations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  email           text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role_id         uuid not null references public.roles (id),
  scope_type      text not null check (scope_type in ('organization', 'region', 'branch')),
  region_id       uuid,
  branch_id       uuid,
  person_id       uuid,                                          -- optional: link the new login to this person
  token_hash      text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status          text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  expires_at      timestamptz not null default now() + interval '7 days',
  invited_by      uuid references public.profiles (id),
  accepted_by     uuid references public.profiles (id),
  accepted_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, region_id) references public.regions  (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons  (organization_id, id),
  constraint invitations_scope_keys check (
    (region_id is not null) = (scope_type = 'region')
    and (branch_id is not null) = (scope_type = 'branch')
  )
);
create index invitations_org_idx    on public.invitations (organization_id);
create index invitations_region_idx on public.invitations (region_id) where region_id is not null;
create index invitations_branch_idx on public.invitations (branch_id) where branch_id is not null;
create index invitations_email_idx  on public.invitations (email) where status = 'pending';
create index invitations_inviter_idx on public.invitations (invited_by);
