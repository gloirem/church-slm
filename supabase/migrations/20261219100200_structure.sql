-- Phase 1 foundation · 03 · regions, branches, settings.
-- unique (organization_id, id) on each parent is what the composite tenant
-- foreign keys of child tables point at (design §1.1): a child row can never
-- reference a parent that belongs to another organization.

create table public.regions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name            text not null check (btrim(name) <> ''),
  code            text not null,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, code)
);

create table public.branches (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  region_id       uuid,
  name            text not null check (btrim(name) <> ''),
  code            text not null,
  is_headquarters boolean not null default false,
  timezone        text,                                          -- null = organization timezone
  status          text not null default 'active' check (status in ('active', 'inactive')),
  address         text,                                          -- public fields, filled in by the church
  service_times   jsonb,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, code),
  foreign key (organization_id, region_id) references public.regions (organization_id, id)
);
create unique index branches_one_headquarters_idx on public.branches (organization_id) where is_headquarters;
create index branches_org_region_idx on public.branches (organization_id, region_id);
create index branches_region_idx     on public.branches (region_id);

-- Key/value configuration. branch_id null = organization-wide.
create table public.settings (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid,
  key             text not null check (key ~ '^[a-z][a-z0-9_.]*$'),
  value           jsonb not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique nulls not distinct (organization_id, branch_id, key),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index settings_branch_idx on public.settings (branch_id);
