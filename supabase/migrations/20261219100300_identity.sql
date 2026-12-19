-- Phase 1 foundation · 04 · profiles (logins) and persons (humans). Design §1.6.

-- One row per login. Holds no role, organization or authorisation data.
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete restrict,
  display_name text,
  locale       text not null default 'fr' check (locale in ('fr', 'en')),
  status       text not null default 'active' check (status in ('active', 'suspended')),
  last_seen_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Every new auth user gets its profile. Only display_name and locale are read
-- from the (user-editable) sign-up metadata; nothing that carries authority.
create function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, locale)
  values (
    new.id,
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    case when new.raw_user_meta_data ->> 'locale' in ('fr', 'en')
         then new.raw_user_meta_data ->> 'locale' else 'fr' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- One row per human per organization; a person may have no login.
-- household_id and photo_document_id (design §4) arrive with their tables.
create table public.persons (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  primary_branch_id uuid not null,
  profile_id        uuid references public.profiles (id),
  person_type       text not null default 'contact'
                    check (person_type in ('member', 'visitor', 'student', 'staff', 'contact')),
  first_name        text not null check (btrim(first_name) <> ''),
  last_name         text not null check (btrim(last_name) <> ''),
  other_names       text,                                        -- e.g. postnom
  date_of_birth     date,
  gender            text check (gender in ('female', 'male')),
  email             text,
  phone             text,
  address           text,
  preferred_locale  text check (preferred_locale in ('fr', 'en')),
  archived_at       timestamptz,
  archived_by       uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  foreign key (organization_id, primary_branch_id) references public.branches (organization_id, id)
);
-- One person per login per organization.
create unique index persons_org_profile_idx on public.persons (organization_id, profile_id) where profile_id is not null;
create index persons_org_branch_idx on public.persons (organization_id, primary_branch_id);
create index persons_branch_idx     on public.persons (primary_branch_id);
create index persons_profile_idx    on public.persons (profile_id) where profile_id is not null;
-- Duplicate detection (design §4) and name search.
create index persons_email_norm_idx on public.persons (organization_id, lower(email)) where email is not null;
create index persons_phone_norm_idx on public.persons (organization_id, regexp_replace(phone, '\D', '', 'g')) where phone is not null;
create index persons_name_trgm_idx  on public.persons
  using gin ((first_name || ' ' || last_name) extensions.gin_trgm_ops);
