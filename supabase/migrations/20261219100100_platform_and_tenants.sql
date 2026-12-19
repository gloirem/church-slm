-- Phase 1 foundation · 02 · platform reference data and the tenant root.
-- Common columns: id, created_at, updated_at, created_by, updated_by (stamped by
-- app.stamp). created_by/updated_by deliberately carry no foreign key: audit_logs
-- is the authoritative trail and a key would get in the way of account erasure.

create table public.currencies (
  code        text primary key check (code ~ '^[A-Z]{3}$'),      -- ISO 4217
  name        jsonb not null,                                    -- {"fr": …, "en": …}
  minor_units smallint not null default 2 check (minor_units between 0 and 4),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Functional modules a plan can switch on. `is_core` modules are always on,
-- so a lapsed subscription never locks a church out of its own structure,
-- access administration and audit trail.
create table public.modules (
  code       text primary key check (code ~ '^[a-z][a-z0-9_]*$'),
  name       jsonb not null,
  is_core    boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.plans (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique check (code ~ '^[a-z][a-z0-9_]*$'),
  name             jsonb not null,
  description      jsonb,
  price_amount     numeric(12,2) check (price_amount >= 0),      -- null = not priced yet
  price_currency   text references public.currencies (code),
  billing_interval text check (billing_interval in ('month', 'year')),
  is_active        boolean not null default true,
  sort_order       int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  check ((price_amount is null) = (price_currency is null))
);

create table public.plan_modules (
  plan_id     uuid not null references public.plans (id) on delete cascade,
  module_code text not null references public.modules (code),
  created_at  timestamptz not null default now(),
  primary key (plan_id, module_code)
);
create index plan_modules_module_code_idx on public.plan_modules (module_code);

-- Tenant root. Never deleted; a church is switched off with status = 'suspended'.
create table public.organizations (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (btrim(name) <> ''),
  slug           text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  default_locale text not null check (default_locale in ('fr', 'en')),
  timezone       text not null,                                  -- IANA name, e.g. Africa/Lubumbashi
  base_currency  text not null references public.currencies (code),
  status         text not null default 'active' check (status in ('active', 'suspended')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  created_by     uuid,
  updated_by     uuid
);

-- Organization → plan. History is kept: a plan change closes one row and opens
-- another; at most one row per organization is live at a time.
create table public.organization_subscriptions (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id),
  plan_id              uuid not null references public.plans (id),
  status               text not null check (status in ('trialing', 'active', 'past_due', 'cancelled', 'expired')),
  current_period_start timestamptz not null default now(),
  current_period_end   timestamptz,                              -- null = open-ended
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  check (current_period_end is null or current_period_end > current_period_start)
);
create unique index organization_subscriptions_one_live_idx
  on public.organization_subscriptions (organization_id) where status in ('trialing', 'active');
create index organization_subscriptions_org_idx  on public.organization_subscriptions (organization_id);
create index organization_subscriptions_plan_idx on public.organization_subscriptions (plan_id);
