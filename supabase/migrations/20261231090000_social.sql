-- EYANO Church OS · Social department, modelled on the church's own "Social SLM" tool.
-- One social department per church: a ministry chosen in the settings. Its team
-- (the ministry's members, by role) and the holders of social.view (senior pastor)
-- are the only people who read case contents. Finance sees the money only: each aid
-- paid and countersigned becomes a journal entry on the social fund account, with a
-- case reference and no name. Contents are kept out of the general audit log.
--
-- Roles, from the tool's responsibility matrix:
--   leader, assistant ... qualify, decide aid up to the threshold, countersign, close, settings
--   secretary ........... register requests, beneficiaries, registers, partners
--   treasurer ........... pay or hand over an aid, record a disbursement without a case
--   coordinator, member, volunteer ("visitors") ... register requests, visit and assess, follow up
--   senior pastor (social.approve) ... approves aid above the threshold, for a team member,
--                                      or beyond the yearly limit of emergency aid

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create table public.social_settings (
  organization_id      uuid primary key references public.organizations (id),
  ministry_id          uuid not null,
  fund_account_id      uuid,
  threshold_usd        numeric(14, 2) not null default 300 check (threshold_usd >= 0),
  threshold_cdf        numeric(14, 2) not null default 690000 check (threshold_cdf >= 0),
  reserve_floor_usd    numeric(14, 2) not null default 300 check (reserve_floor_usd >= 0),
  max_urgent_per_year  integer not null default 2 check (max_urgent_per_year between 0 and 52),
  bereavement_scale    jsonb not null default '{"member": 300, "spouse": 250, "parent": 150}',
  fund_split           jsonb not null default '{"bereavement": 19, "medical": 29, "schooling": 9, "other": 33, "christmas": 0, "reserve": 5, "operations": 5}',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (organization_id, fund_account_id) references public.fin_accounts (organization_id, id)
);

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
create function app.social_org_ids(p_roles text[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct s.organization_id), '{}')
  from public.social_settings s
  join public.ministry_members mm on mm.ministry_id = s.ministry_id and mm.left_on is null and mm.role = any (p_roles)
  where mm.person_id = any (app.my_person_ids())
$$;
-- Reads case contents: the whole team and social.view.
create function app.social_read_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.social_org_ids(array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer']) || app.permission_org_ids('social.view')
$$;
create function app.social_lead_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.social_org_ids(array['leader', 'assistant'])
$$;
create function app.social_desk_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.social_org_ids(array['leader', 'assistant', 'secretary'])
$$;
-- Registers a request: everyone in the team but the treasurer.
create function app.social_intake_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.social_org_ids(array['leader', 'assistant', 'secretary', 'coordinator', 'member', 'volunteer'])
$$;
-- Visits, assessments and follow-ups.
create function app.social_field_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.social_org_ids(array['leader', 'assistant', 'coordinator', 'member', 'volunteer'])
$$;
create function app.social_team_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.social_org_ids(array['leader', 'assistant', 'secretary', 'treasurer', 'coordinator', 'member', 'volunteer'])
$$;
revoke all on function app.social_org_ids(text[]), app.social_read_org_ids(), app.social_lead_org_ids(), app.social_desk_org_ids(),
  app.social_intake_org_ids(), app.social_field_org_ids(), app.social_team_org_ids() from public;
grant execute on function app.social_org_ids(text[]), app.social_read_org_ids(), app.social_lead_org_ids(), app.social_desk_org_ids(),
  app.social_intake_org_ids(), app.social_field_org_ids(), app.social_team_org_ids() to authenticated;

-- Next number of a series for the year: BEN-2027-001, DOS-2027-001, AID-2027-001.
create function app.social_next(p_org uuid, p_prefix text, p_table text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_year text := to_char(current_date, 'YYYY'); n integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_org::text || p_prefix));
  execute format('select coalesce(max(substring(number from ''\d+$'')::int), 0) + 1 from public.%I where organization_id = $1 and number like $2', p_table)
    into n using p_org, p_prefix || '-' || v_year || '-%';
  return p_prefix || '-' || v_year || '-' || lpad(n::text, 3, '0');
end $$;
revoke all on function app.social_next(uuid, text, text) from public;

-- ---------------------------------------------------------------------------
-- Beneficiaries, partners
-- ---------------------------------------------------------------------------
create table public.social_beneficiaries (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  number           text not null,
  full_name        text not null check (char_length(btrim(full_name)) between 2 and 160),
  category         text not null default 'B' check (category in ('A', 'B', 'C')),
  person_id        uuid,
  team_member      boolean not null default false,
  phone            text check (phone is null or char_length(phone) <= 40),
  place            text check (place is null or char_length(place) <= 200),
  household_size   integer check (household_size between 1 and 60),
  birth_year       integer check (birth_year between 1900 and 2100),
  guardian         text check (guardian is null or char_length(guardian) <= 160),
  notes            text check (notes is null or char_length(notes) <= 2000),
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, number),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index social_beneficiaries_org_idx on public.social_beneficiaries (organization_id, full_name);

create table public.social_partners (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  name             text not null check (char_length(btrim(name)) between 1 and 160),
  kind             text not null default 'other' check (kind in ('health', 'school', 'legal', 'ngo', 'church', 'government', 'business', 'other')),
  contact          text check (contact is null or char_length(contact) <= 300),
  services         text check (services is null or char_length(services) <= 1000),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, name)
);

-- ---------------------------------------------------------------------------
-- Cases, assessments, history, follow-ups
-- ---------------------------------------------------------------------------
create table public.social_cases (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  number           text not null,
  beneficiary_id   uuid not null,
  type             text not null check (type in ('urgent', 'bereavement', 'medical', 'widow', 'orphan', 'prisoner', 'disaster', 'in_kind', 'schooling', 'livelihood')),
  priority         text not null default 'P3' check (priority in ('P1', 'P2', 'P3', 'P4')),
  status           text not null default 'registered' check (status in ('registered', 'assessed', 'in_decision', 'deferred', 'granted', 'paid', 'follow_up', 'long_term', 'closed', 'refused', 'referred')),
  summary          text not null check (char_length(btrim(summary)) between 5 and 2000),
  opened_on        date not null default current_date,
  respond_by       date,
  partner_id       uuid,
  follow_up_on     date,
  closed_on        date,
  recorded_by_name text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, number),
  foreign key (organization_id, beneficiary_id) references public.social_beneficiaries (organization_id, id),
  foreign key (organization_id, partner_id) references public.social_partners (organization_id, id)
);
create index social_cases_org_idx on public.social_cases (organization_id, status, opened_on desc);
create index social_cases_beneficiary_idx on public.social_cases (beneficiary_id);

-- The tool's grid: 9 criteria scored 0 to 3, 27 points; the level follows from the total.
create table public.social_assessments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  case_id          uuid not null,
  scores           smallint[] not null check (array_length(scores, 1) = 9 and 0 <= all (scores) and 3 >= all (scores)),
  total            smallint generated always as (scores[1] + scores[2] + scores[3] + scores[4] + scores[5] + scores[6] + scores[7] + scores[8] + scores[9]) stored,
  level            text generated always as (case when scores[1] + scores[2] + scores[3] + scores[4] + scores[5] + scores[6] + scores[7] + scores[8] + scores[9] <= 8 then 'low'
                                                  when scores[1] + scores[2] + scores[3] + scores[4] + scores[5] + scores[6] + scores[7] + scores[8] + scores[9] <= 15 then 'moderate'
                                                  when scores[1] + scores[2] + scores[3] + scores[4] + scores[5] + scores[6] + scores[7] + scores[8] + scores[9] <= 21 then 'high'
                                                  else 'critical' end) stored,
  visited_on       date,
  visitors         text check (visitors is null or char_length(visitors) <= 300),
  notes            text check (notes is null or char_length(notes) <= 2000),
  assessed_by      uuid,
  assessed_by_name text,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, case_id) references public.social_cases (organization_id, id)
);
create index social_assessments_case_idx on public.social_assessments (case_id, created_at desc);

create table public.social_case_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  case_id          uuid not null,
  action           text not null check (char_length(action) between 1 and 60),
  note             text check (note is null or char_length(note) <= 1000),
  actor            uuid,
  actor_name       text,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, case_id) references public.social_cases (organization_id, id)
);
create index social_case_events_case_idx on public.social_case_events (case_id, created_at);

create table public.social_followups (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  case_id          uuid not null,
  due_on           date not null,
  done_on          date,
  note             text check (note is null or char_length(note) <= 1000),
  done_by_name     text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, case_id) references public.social_cases (organization_id, id)
);
create index social_followups_org_idx on public.social_followups (organization_id, due_on) where done_on is null;

-- ---------------------------------------------------------------------------
-- Budget, recurring needs, aids
-- ---------------------------------------------------------------------------
create table public.social_budgets (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  year             integer not null check (year between 2020 and 2100),
  total_usd        numeric(14, 2) not null default 0 check (total_usd >= 0),
  envelopes        jsonb not null default '{}',
  rate             numeric(14, 4) check (rate > 0),
  source           text check (source is null or char_length(source) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, year)
);

create table public.social_recurring (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  year             integer not null check (year between 2020 and 2100),
  label            text not null check (char_length(btrim(label)) between 1 and 160),
  heading          text not null check (heading in ('bereavement', 'medical', 'schooling', 'other', 'christmas', 'reserve', 'operations')),
  currency         text not null check (currency in ('USD', 'CDF')),
  amount           numeric(14, 2) not null check (amount > 0),
  months           smallint[] not null check (array_length(months, 1) between 1 and 12 and 1 <= all (months) and 12 >= all (months)),
  day              smallint not null default 10 check (day between 1 and 28),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, year, label)
);

create table public.social_aids (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  number              text not null,
  case_id             uuid,
  recurring_id        uuid,
  beneficiary_id      uuid,
  kind                text not null default 'cash' check (kind in ('cash', 'in_kind')),
  heading             text not null check (heading in ('bereavement', 'medical', 'schooling', 'other', 'christmas', 'reserve', 'operations')),
  currency            text check (currency in ('USD', 'CDF')),
  amount              numeric(14, 2) check (amount > 0),
  description         text not null check (char_length(btrim(description)) between 3 and 600),
  mode                text check (mode in ('provider', 'mobile_money', 'cash', 'bank', 'in_kind')),
  status              text not null check (status in ('awaiting_pastor', 'granted', 'paid', 'countersigned', 'refused', 'cancelled')),
  needs_pastor        boolean not null default false,
  decided_by          uuid,
  decided_by_name     text,
  decided_at          timestamptz,
  pastor_by           uuid,
  pastor_by_name      text,
  pastor_at           timestamptz,
  pastor_note         text check (pastor_note is null or char_length(pastor_note) <= 600),
  paid_by             uuid,
  paid_by_name        text,
  paid_on             date,
  receipt             text check (receipt is null or char_length(receipt) <= 120),
  cosigned_by         uuid,
  cosigned_by_name    text,
  cosigned_at         timestamptz,
  fin_entry_id        uuid,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  unique (organization_id, id),
  unique (organization_id, number),
  foreign key (organization_id, case_id) references public.social_cases (organization_id, id),
  foreign key (organization_id, recurring_id) references public.social_recurring (organization_id, id),
  foreign key (organization_id, beneficiary_id) references public.social_beneficiaries (organization_id, id),
  foreign key (organization_id, fin_entry_id) references public.fin_entries (organization_id, id),
  check ((kind = 'cash') = (amount is not null and currency is not null)),
  check (paid_by is null or paid_by is distinct from cosigned_by)
);
create index social_aids_org_idx on public.social_aids (organization_id, status);
create index social_aids_case_idx on public.social_aids (case_id);

-- ---------------------------------------------------------------------------
-- Registers, in-kind store
-- ---------------------------------------------------------------------------
create table public.social_register_entries (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  register         text not null check (register in ('widow', 'orphan', 'prisoner', 'chronic', 'monthly')),
  beneficiary_id   uuid not null,
  started_on       date not null default current_date,
  review_on        date,
  ended_on         date,
  exit_reason      text check (exit_reason in ('studies_done', 'improved', 'no_longer_eligible', 'healed', 'deceased', 'moved', 'helped_elsewhere', 'other')),
  notes            text check (notes is null or char_length(notes) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, beneficiary_id) references public.social_beneficiaries (organization_id, id),
  check ((ended_on is null) = (exit_reason is null)),
  check (ended_on is null or ended_on >= started_on)
);
create unique index social_register_current_idx on public.social_register_entries (register, beneficiary_id) where ended_on is null;
create index social_register_org_idx on public.social_register_entries (organization_id, register);

create table public.social_stock_items (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  name             text not null check (char_length(btrim(name)) between 1 and 120),
  unit             text not null default 'pièce' check (char_length(btrim(unit)) between 1 and 30),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, name)
);
create table public.social_stock_moves (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  item_id          uuid not null,
  direction        text not null check (direction in ('in', 'out')),
  quantity         numeric(12, 2) not null check (quantity > 0),
  moved_on         date not null default current_date,
  donor            text check (donor is null or char_length(donor) <= 160),
  beneficiary_id   uuid,
  case_id          uuid,
  acknowledged     boolean not null default false,
  note             text check (note is null or char_length(note) <= 300),
  recorded_by_name text,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  foreign key (organization_id, item_id) references public.social_stock_items (organization_id, id),
  foreign key (organization_id, beneficiary_id) references public.social_beneficiaries (organization_id, id),
  foreign key (organization_id, case_id) references public.social_cases (organization_id, id),
  check (direction = 'out' or (beneficiary_id is null and case_id is null))
);
create index social_stock_moves_item_idx on public.social_stock_moves (item_id);

-- ---------------------------------------------------------------------------
-- Triggers: tenant lock, stamps, audit without contents, append-only history
-- ---------------------------------------------------------------------------
create trigger social_settings_lock_tenant before update on public.social_settings for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.social_settings for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.social_settings for each row execute function app.audit();
do $$
declare t text;
begin
  foreach t in array array['social_beneficiaries', 'social_partners', 'social_cases', 'social_followups', 'social_budgets', 'social_recurring',
                           'social_aids', 'social_register_entries', 'social_stock_items'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  foreach t in array array['social_settings', 'social_beneficiaries', 'social_partners', 'social_cases', 'social_assessments', 'social_case_events', 'social_followups',
                           'social_budgets', 'social_recurring', 'social_aids', 'social_register_entries', 'social_stock_items', 'social_stock_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
-- The audit log keeps who changed what and when; names, situations and notes stay out of it.
create trigger audit after insert or update or delete on public.social_beneficiaries for each row execute function app.audit('full_name', 'phone', 'place', 'guardian', 'notes', 'birth_year', 'household_size');
create trigger audit after insert or update or delete on public.social_partners for each row execute function app.audit();
create trigger audit after insert or update or delete on public.social_cases for each row execute function app.audit('summary');
create trigger audit after insert or update or delete on public.social_assessments for each row execute function app.audit('scores', 'notes', 'visitors');
create trigger audit after insert or update or delete on public.social_followups for each row execute function app.audit('note');
create trigger audit after insert or update or delete on public.social_budgets for each row execute function app.audit();
create trigger audit after insert or update or delete on public.social_recurring for each row execute function app.audit();
create trigger audit after insert or update or delete on public.social_aids for each row execute function app.audit('description', 'pastor_note');
create trigger audit after insert or update or delete on public.social_register_entries for each row execute function app.audit('notes');
create trigger audit after insert or update or delete on public.social_stock_items for each row execute function app.audit();
create trigger audit after insert or update or delete on public.social_stock_moves for each row execute function app.audit('donor', 'note');
create trigger social_assessments_lock_tenant before update on public.social_assessments for each row execute function app.lock_tenant_key();
create trigger social_case_events_lock_tenant before update on public.social_case_events for each row execute function app.lock_tenant_key();
create trigger social_stock_moves_lock_tenant before update on public.social_stock_moves for each row execute function app.lock_tenant_key();
create trigger social_assessments_append_only before update or delete on public.social_assessments for each row execute function app.append_only();
create trigger social_case_events_append_only before update or delete on public.social_case_events for each row execute function app.append_only();
create trigger social_stock_moves_append_only before update or delete on public.social_stock_moves for each row execute function app.append_only();

-- Numbers, names of the writer, and the first state of a record are set by the database.
create function app.social_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'social_beneficiaries' then
    new.number := app.social_next(new.organization_id, 'BEN', 'social_beneficiaries');
  elsif tg_table_name = 'social_cases' then
    new.number := app.social_next(new.organization_id, 'DOS', 'social_cases');
    new.status := 'registered';
    new.opened_on := coalesce(new.opened_on, current_date);
    if new.opened_on > current_date then raise exception 'a request cannot be dated in the future' using errcode = '23514'; end if;
    new.respond_by := new.opened_on + case new.priority when 'P1' then 1 when 'P2' then 3 when 'P3' then 14 else 30 end;
    new.recorded_by_name := app.my_name();
    new.partner_id := null; new.follow_up_on := null; new.closed_on := null;
  elsif tg_table_name = 'social_assessments' then
    new.assessed_by := (select auth.uid()); new.assessed_by_name := app.my_name();
  elsif tg_table_name = 'social_stock_moves' then
    new.recorded_by_name := app.my_name();
    if new.direction = 'out' and new.quantity > (select coalesce(sum(case when m.direction = 'in' then m.quantity else -m.quantity end), 0)
                                                 from public.social_stock_moves m where m.item_id = new.item_id) then
      raise exception 'not enough in store' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger social_beneficiaries_number before insert on public.social_beneficiaries for each row execute function app.social_before_insert();
create trigger social_cases_number before insert on public.social_cases for each row execute function app.social_before_insert();
create trigger social_assessments_author before insert on public.social_assessments for each row execute function app.social_before_insert();
create trigger social_stock_moves_check before insert on public.social_stock_moves for each row execute function app.social_before_insert();

-- A follow-up visit is signed with the visitor's own name, and not dated in the future.
create function app.social_followup_done() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.done_on is not null and old.done_on is null then
    new.done_on := least(new.done_on, current_date);
    new.done_by_name := app.my_name();
  elsif new.done_on is distinct from old.done_on or new.done_by_name is distinct from old.done_by_name then
    raise exception 'a follow-up visit, once recorded, is not changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger social_followups_done before update on public.social_followups for each row execute function app.social_followup_done();
revoke all on function app.social_followup_done() from public;

create function app.social_event(p_case uuid, p_action text, p_note text) returns void
language sql security definer set search_path = '' as $$
  insert into public.social_case_events (organization_id, case_id, action, note, actor, actor_name)
  select c.organization_id, c.id, p_action, nullif(left(btrim(coalesce(p_note, '')), 1000), ''), (select auth.uid()), app.my_name()
  from public.social_cases c where c.id = p_case
$$;
revoke all on function app.social_event(uuid, text, text) from public;

create function app.social_after_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'social_cases' then
    perform app.social_event(new.id, 'registered', null);
  elsif tg_table_name = 'social_assessments' then
    perform set_config('app.social_flow', 'on', true);
    update public.social_cases set status = 'assessed' where id = new.case_id and status in ('registered', 'deferred');
    perform set_config('app.social_flow', 'off', true);
    perform app.social_event(new.case_id, 'assessed', new.total || '/27');
  end if;
  return null;
end $$;
create trigger social_cases_registered after insert on public.social_cases for each row execute function app.social_after_change();
create trigger social_assessments_case after insert on public.social_assessments for each row execute function app.social_after_change();

-- Cases and aids change state only through the functions below.
create function app.guard_social_case() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.social_flow', true), '') <> 'on'
     and (new.status, new.priority, new.partner_id, new.follow_up_on, new.closed_on, new.number, new.respond_by, new.opened_on, new.beneficiary_id)
         is distinct from (old.status, old.priority, old.partner_id, old.follow_up_on, old.closed_on, old.number, old.respond_by, old.opened_on, old.beneficiary_id) then
    raise exception 'a case changes state through its own actions' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger social_cases_guard before update on public.social_cases for each row execute function app.guard_social_case();
revoke all on function app.social_before_insert(), app.social_after_change(), app.guard_social_case() from public;

-- ---------------------------------------------------------------------------
-- Row rules
-- ---------------------------------------------------------------------------
create policy social_settings_select on public.social_settings for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('ministries.manage'))::uuid[]));

create policy social_beneficiaries_select on public.social_beneficiaries for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));
create policy social_beneficiaries_insert on public.social_beneficiaries for insert to authenticated
  with check (organization_id = any ((select app.social_intake_org_ids())::uuid[]));
create policy social_beneficiaries_update on public.social_beneficiaries for update to authenticated
  using (organization_id = any ((select app.social_desk_org_ids())::uuid[])) with check (organization_id = any ((select app.social_desk_org_ids())::uuid[]));

create policy social_partners_select on public.social_partners for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));
create policy social_partners_insert on public.social_partners for insert to authenticated
  with check (organization_id = any ((select app.social_desk_org_ids())::uuid[]));
create policy social_partners_update on public.social_partners for update to authenticated
  using (organization_id = any ((select app.social_desk_org_ids())::uuid[])) with check (organization_id = any ((select app.social_desk_org_ids())::uuid[]));

create policy social_cases_select on public.social_cases for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));
create policy social_cases_insert on public.social_cases for insert to authenticated
  with check (organization_id = any ((select app.social_intake_org_ids())::uuid[]));
create policy social_cases_update on public.social_cases for update to authenticated
  using (organization_id = any ((select app.social_lead_org_ids())::uuid[])) with check (organization_id = any ((select app.social_lead_org_ids())::uuid[]));

create policy social_assessments_select on public.social_assessments for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));
create policy social_assessments_insert on public.social_assessments for insert to authenticated
  with check (organization_id = any ((select app.social_field_org_ids())::uuid[])
              and exists (select 1 from public.social_cases c where c.id = case_id and c.status not in ('closed', 'refused', 'referred')));

create policy social_case_events_select on public.social_case_events for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));

create policy social_followups_select on public.social_followups for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));
create policy social_followups_insert on public.social_followups for insert to authenticated
  with check (organization_id = any ((select app.social_field_org_ids())::uuid[]));
create policy social_followups_update on public.social_followups for update to authenticated
  using (organization_id = any ((select app.social_field_org_ids())::uuid[])) with check (organization_id = any ((select app.social_field_org_ids())::uuid[]));

create policy social_budgets_select on public.social_budgets for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('finance.view'))::uuid[]));
create policy social_budgets_insert on public.social_budgets for insert to authenticated
  with check (organization_id = any ((select app.social_lead_org_ids())::uuid[]));
create policy social_budgets_update on public.social_budgets for update to authenticated
  using (organization_id = any ((select app.social_lead_org_ids())::uuid[])) with check (organization_id = any ((select app.social_lead_org_ids())::uuid[]));
create policy social_recurring_select on public.social_recurring for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('finance.view'))::uuid[]));
create policy social_recurring_insert on public.social_recurring for insert to authenticated
  with check (organization_id = any ((select app.social_lead_org_ids())::uuid[]));
create policy social_recurring_update on public.social_recurring for update to authenticated
  using (organization_id = any ((select app.social_lead_org_ids())::uuid[])) with check (organization_id = any ((select app.social_lead_org_ids())::uuid[]));
create policy social_recurring_delete on public.social_recurring for delete to authenticated
  using (organization_id = any ((select app.social_lead_org_ids())::uuid[]) and not exists (select 1 from public.social_aids a where a.recurring_id = social_recurring.id));

create policy social_aids_select on public.social_aids for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));

create policy social_register_select on public.social_register_entries for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));
create policy social_register_insert on public.social_register_entries for insert to authenticated
  with check (organization_id = any ((select app.social_desk_org_ids())::uuid[]));
create policy social_register_update on public.social_register_entries for update to authenticated
  using (organization_id = any ((select app.social_desk_org_ids())::uuid[])) with check (organization_id = any ((select app.social_desk_org_ids())::uuid[]));

create policy social_stock_items_select on public.social_stock_items for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));
create policy social_stock_items_insert on public.social_stock_items for insert to authenticated
  with check (organization_id = any ((select app.social_team_org_ids())::uuid[]));
create policy social_stock_moves_select on public.social_stock_moves for select to authenticated
  using (organization_id = any ((select app.social_read_org_ids())::uuid[]));
create policy social_stock_moves_insert on public.social_stock_moves for insert to authenticated
  with check (organization_id = any ((select app.social_team_org_ids())::uuid[]));

grant insert, update on public.social_beneficiaries, public.social_partners, public.social_cases, public.social_followups, public.social_budgets,
  public.social_recurring, public.social_register_entries to authenticated;
grant insert on public.social_assessments, public.social_stock_items, public.social_stock_moves to authenticated;
grant delete on public.social_recurring to authenticated;

-- ---------------------------------------------------------------------------
-- Set-up and settings
-- ---------------------------------------------------------------------------
-- Which ministry is the social department, and which finance account is its fund.
create function public.social_setup(p_organization_id uuid, p_ministry uuid, p_account uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_organization_id = any (app.permission_org_ids('ministries.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.ministries m where m.id = p_ministry and m.organization_id = p_organization_id and m.status = 'active') then
    raise exception 'unknown ministry' using errcode = '23503';
  end if;
  if p_account is not null then
    if not (p_organization_id = any (app.permission_org_ids('finance.manage'))) then raise exception 'only finance chooses the fund account' using errcode = '42501'; end if;
    if not exists (select 1 from public.fin_accounts a where a.id = p_account and a.organization_id = p_organization_id and a.archived_at is null and a.kind <> 'project') then
      raise exception 'unknown account' using errcode = '23503';
    end if;
  end if;
  insert into public.social_settings (organization_id, ministry_id, fund_account_id) values (p_organization_id, p_ministry, p_account)
  on conflict (organization_id) do update set ministry_id = excluded.ministry_id,
    fund_account_id = case when p_account is null then public.social_settings.fund_account_id else excluded.fund_account_id end;
end $$;

create function public.social_save_settings(p_organization_id uuid, p_threshold_usd numeric, p_threshold_cdf numeric, p_reserve_floor_usd numeric,
  p_max_urgent integer, p_bereavement jsonb, p_split jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_sum numeric;
begin
  if not (p_organization_id = any (app.social_lead_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  select sum((value)::numeric) into v_sum from jsonb_each_text(p_split)
  where key in ('bereavement', 'medical', 'schooling', 'other', 'christmas', 'reserve', 'operations');
  if coalesce(v_sum, 0) <> 100 or (select count(*) from jsonb_object_keys(p_split)) <> 7 then
    raise exception 'the fund split must total 100 %%' using errcode = '23514';
  end if;
  update public.social_settings set threshold_usd = p_threshold_usd, threshold_cdf = p_threshold_cdf, reserve_floor_usd = p_reserve_floor_usd,
    max_urgent_per_year = p_max_urgent, bereavement_scale = p_bereavement, fund_split = p_split
  where organization_id = p_organization_id;
end $$;

-- Brings in the settings, the budget years with their recurring needs, and the partners of the tool's file.
-- Running it twice changes nothing more. People and cases are not brought in by this function.
create function public.social_import(p_organization_id uuid, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  heads constant jsonb := '{"deces": "bereavement", "medical": "medical", "scolaire": "schooling", "autres": "other", "noel": "christmas", "reserve": "reserve", "fonct": "operations"}';
  v_split jsonb := '{}'; k text; v text; y text; b jsonb; r jsonb; env jsonb; n_years integer := 0; n_rec integer := 0; n_part integer := 0; p jsonb;
begin
  if not (p_organization_id = any (app.social_lead_org_ids()) or p_organization_id = any (app.permission_org_ids('ministries.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.social_settings where organization_id = p_organization_id) then
    raise exception 'choose the social department first' using errcode = '23514';
  end if;
  if jsonb_typeof(p_state -> 'rep') = 'object' then
    for k, v in select * from jsonb_each_text(p_state -> 'rep') loop
      if heads ? k then v_split := v_split || jsonb_build_object(heads ->> k, v::numeric); end if;
    end loop;
  end if;
  update public.social_settings s set
    threshold_usd = coalesce((p_state #>> '{seuils,USD,0}')::numeric, s.threshold_usd),
    threshold_cdf = coalesce((p_state #>> '{seuils,CDF,0}')::numeric, s.threshold_cdf),
    reserve_floor_usd = coalesce((p_state ->> 'plancher')::numeric, s.reserve_floor_usd),
    max_urgent_per_year = coalesce((p_state ->> 'maxUrg')::integer, s.max_urgent_per_year),
    bereavement_scale = case when jsonb_typeof(p_state -> 'bareme') = 'object'
                             then jsonb_build_object('member', coalesce((p_state #>> '{bareme,membre}')::numeric, 0), 'spouse', coalesce((p_state #>> '{bareme,conjoint}')::numeric, 0),
                                                     'parent', coalesce((p_state #>> '{bareme,parent}')::numeric, 0))
                             else s.bereavement_scale end,
    fund_split = case when (select count(*) from jsonb_object_keys(v_split)) = 7 then v_split else s.fund_split end
  where s.organization_id = p_organization_id;
  if jsonb_typeof(p_state -> 'budgets') = 'object' then
    for y, b in select * from jsonb_each(p_state -> 'budgets') loop
      continue when y !~ '^\d{4}$';
      env := '{}';
      if jsonb_typeof(b -> 'env') = 'object' then
        for k, v in select * from jsonb_each_text(b -> 'env') loop
          if heads ? k then env := env || jsonb_build_object(heads ->> k, round(v::numeric, 2)); end if;
        end loop;
      end if;
      insert into public.social_budgets (organization_id, year, total_usd, envelopes, rate, source)
      values (p_organization_id, y::integer, coalesce((b ->> 'total')::numeric, 0), env, (b ->> 'taux')::numeric, left(b ->> 'source', 300))
      on conflict (organization_id, year) do update set total_usd = excluded.total_usd, envelopes = excluded.envelopes, rate = excluded.rate, source = excluded.source;
      n_years := n_years + 1;
      if jsonb_typeof(b -> 'rec') = 'array' then
        for r in select * from jsonb_array_elements(b -> 'rec') loop
          continue when not (heads ? (r ->> 'poste')) or coalesce((r ->> 'montant')::numeric, 0) <= 0 or (r ->> 'devise') not in ('USD', 'CDF');
          insert into public.social_recurring (organization_id, year, label, heading, currency, amount, months, day)
          values (p_organization_id, y::integer, left(btrim(r ->> 'label'), 160), heads ->> (r ->> 'poste'), r ->> 'devise', (r ->> 'montant')::numeric,
                  (select array_agg(m::smallint order by m::smallint) from jsonb_array_elements_text(r -> 'mois') m), least(28, greatest(1, coalesce((r ->> 'jour')::integer, 10))))
          on conflict (organization_id, year, label) do nothing;
          if found then n_rec := n_rec + 1; end if;
        end loop;
      end if;
    end loop;
  end if;
  if jsonb_typeof(p_state -> 'partners') = 'array' then
    for p in select * from jsonb_array_elements(p_state -> 'partners') loop
      continue when coalesce(btrim(coalesce(p ->> 'nom', p ->> 'name')), '') = '';
      insert into public.social_partners (organization_id, name, contact, services)
      values (p_organization_id, left(btrim(coalesce(p ->> 'nom', p ->> 'name')), 160), left(p ->> 'contact', 300), left(coalesce(p ->> 'services', p ->> 'domaine'), 1000))
      on conflict (organization_id, name) do nothing;
      if found then n_part := n_part + 1; end if;
    end loop;
  end if;
  return jsonb_build_object('budget_years', n_years, 'recurring', n_rec, 'partners', n_part,
    'people_in_file', coalesce(jsonb_array_length(p_state -> 'benef'), 0), 'cases_in_file', coalesce(jsonb_array_length(p_state -> 'dossiers'), 0));
end $$;

-- ---------------------------------------------------------------------------
-- The case flow
-- ---------------------------------------------------------------------------
-- Leaders set the priority; the deadline to answer follows from it.
create function public.social_qualify(p_case uuid, p_priority text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.social_cases;
begin
  select * into c from public.social_cases where id = p_case for update;
  if not found or not (c.organization_id = any (app.social_lead_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_priority not in ('P1', 'P2', 'P3', 'P4') then raise exception 'unknown priority' using errcode = '23514'; end if;
  perform set_config('app.social_flow', 'on', true);
  update public.social_cases set priority = p_priority, respond_by = c.opened_on + case p_priority when 'P1' then 1 when 'P2' then 3 when 'P3' then 14 else 30 end where id = c.id;
  perform set_config('app.social_flow', 'off', true);
  perform app.social_event(c.id, 'priority', p_priority);
end $$;

-- Leaders move a case by hand: defer for missing documents, refuse, refer to a partner, long-term support, close.
create function public.social_set_status(p_case uuid, p_status text, p_note text, p_partner uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.social_cases;
begin
  select * into c from public.social_cases where id = p_case for update;
  if not found or not (c.organization_id = any (app.social_lead_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_status not in ('deferred', 'refused', 'referred', 'long_term', 'closed', 'follow_up') then raise exception 'not a status set by hand' using errcode = '23514'; end if;
  if c.status in ('closed', 'refused', 'referred') then raise exception 'this case is closed' using errcode = '23514'; end if;
  if p_status in ('deferred', 'refused', 'closed') and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  if p_status = 'referred' and not exists (select 1 from public.social_partners x where x.id = p_partner and x.organization_id = c.organization_id) then
    raise exception 'choose the partner' using errcode = '23514';
  end if;
  if p_status in ('deferred', 'refused') and exists (select 1 from public.social_aids a where a.case_id = c.id and a.status in ('granted', 'paid', 'awaiting_pastor')) then
    raise exception 'an aid is under way on this case' using errcode = '23514';
  end if;
  if p_status = 'closed' and exists (select 1 from public.social_aids a where a.case_id = c.id and a.status in ('granted', 'paid', 'awaiting_pastor')) then
    raise exception 'an aid is under way on this case' using errcode = '23514';
  end if;
  perform set_config('app.social_flow', 'on', true);
  update public.social_cases set status = p_status,
    partner_id = case when p_status = 'referred' then p_partner else partner_id end,
    closed_on = case when p_status in ('closed', 'refused', 'referred') then current_date end,
    follow_up_on = case when p_status = 'follow_up' then coalesce(follow_up_on, current_date + 30) else follow_up_on end
  where id = c.id;
  perform set_config('app.social_flow', 'off', true);
  perform app.social_event(c.id, p_status, p_note);
end $$;

-- A leader decides the aid. Up to the threshold the leader's decision stands; above it,
-- for a member of the team, or beyond the yearly limit of emergency aid, the senior pastor approves too.
-- The person who assessed the case does not decide on it.
create function public.social_propose_aid(p_case uuid, p_kind text, p_heading text, p_currency text, p_amount numeric, p_mode text, p_description text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.social_cases; s public.social_settings; ben public.social_beneficiaries; v_pastor boolean; v_id uuid; v_urgent integer;
begin
  select * into c from public.social_cases where id = p_case for update;
  if not found or not (c.organization_id = any (app.social_lead_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status not in ('registered', 'assessed', 'deferred', 'follow_up', 'long_term') then raise exception 'this case is not waiting for a decision' using errcode = '23514'; end if;
  if exists (select 1 from public.social_aids a where a.case_id = c.id and a.status in ('awaiting_pastor', 'granted', 'paid')) then
    raise exception 'an aid is already under way on this case' using errcode = '23514';
  end if;
  if exists (select 1 from public.social_assessments x where x.case_id = c.id and x.assessed_by = (select auth.uid())) then
    raise exception 'the person who assessed the case does not decide on it' using errcode = '42501';
  end if;
  if p_kind = 'cash' and (p_amount is null or p_amount <= 0 or p_currency not in ('USD', 'CDF')) then raise exception 'amount and currency' using errcode = '23514'; end if;
  select * into s from public.social_settings where organization_id = c.organization_id;
  select * into ben from public.social_beneficiaries where id = c.beneficiary_id;
  select count(*) into v_urgent from public.social_aids a join public.social_cases x on x.id = a.case_id
  where x.beneficiary_id = c.beneficiary_id and x.type = 'urgent' and a.status in ('granted', 'paid', 'countersigned')
    and extract(year from a.created_at) = extract(year from current_date);
  v_pastor := ben.team_member
    or (p_kind = 'cash' and p_amount > case p_currency when 'USD' then s.threshold_usd else s.threshold_cdf end)
    or (c.type = 'urgent' and v_urgent >= s.max_urgent_per_year);
  insert into public.social_aids (organization_id, number, case_id, beneficiary_id, kind, heading, currency, amount, description, mode, status, needs_pastor,
                                  decided_by, decided_by_name, decided_at)
  values (c.organization_id, app.social_next(c.organization_id, 'AID', 'social_aids'), c.id, c.beneficiary_id, p_kind, p_heading,
          case when p_kind = 'cash' then p_currency end, case when p_kind = 'cash' then p_amount end, btrim(p_description), p_mode,
          case when v_pastor then 'awaiting_pastor' else 'granted' end, v_pastor, (select auth.uid()), app.my_name(), now())
  returning id into v_id;
  perform set_config('app.social_flow', 'on', true);
  update public.social_cases set status = case when v_pastor then 'in_decision' else 'granted' end where id = c.id;
  perform set_config('app.social_flow', 'off', true);
  perform app.social_event(c.id, case when v_pastor then 'aid_to_pastor' else 'aid_granted' end,
                           case when p_kind = 'cash' then p_amount || ' ' || p_currency else 'en nature' end);
  return v_id;
end $$;

create function public.social_pastor_decision(p_aid uuid, p_approve boolean, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare a public.social_aids;
begin
  select * into a from public.social_aids where id = p_aid for update;
  if not found or not (a.organization_id = any (app.permission_org_ids('social.approve'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status <> 'awaiting_pastor' then raise exception 'this aid is not waiting for the pastor' using errcode = '23514'; end if;
  if a.decided_by = (select auth.uid()) then raise exception 'the person who decided does not approve as well' using errcode = '42501'; end if;
  if exists (select 1 from public.social_assessments x where x.case_id = a.case_id and x.assessed_by = (select auth.uid())) then
    raise exception 'the person who assessed the case does not decide on it' using errcode = '42501';
  end if;
  if not p_approve and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  update public.social_aids set status = case when p_approve then 'granted' else 'refused' end, pastor_by = (select auth.uid()), pastor_by_name = app.my_name(),
    pastor_at = now(), pastor_note = nullif(left(btrim(coalesce(p_note, '')), 600), '') where id = a.id;
  if a.case_id is not null then
    perform set_config('app.social_flow', 'on', true);
    update public.social_cases set status = case when p_approve then 'granted' else 'assessed' end where id = a.case_id;
    perform set_config('app.social_flow', 'off', true);
    perform app.social_event(a.case_id, case when p_approve then 'pastor_approved' else 'pastor_refused' end, p_note);
  end if;
  return case when p_approve then 'granted' else 'refused' end;
end $$;

-- The social treasurer pays (or hands over) a granted aid.
create function public.social_pay_aid(p_aid uuid, p_paid_on date, p_mode text, p_receipt text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.social_aids; s public.social_settings;
begin
  select * into a from public.social_aids where id = p_aid for update;
  if not found or not (a.organization_id = any (app.social_org_ids(array['treasurer']))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status <> 'granted' then raise exception 'this aid is not granted' using errcode = '23514'; end if;
  if coalesce(p_paid_on, current_date) > current_date then raise exception 'a payment cannot be dated in the future' using errcode = '23514'; end if;
  if a.kind = 'cash' then
    select * into s from public.social_settings where organization_id = a.organization_id;
    if s.fund_account_id is null then raise exception 'finance has not chosen the social fund account' using errcode = '23514'; end if;
    if app.fin_balance(s.fund_account_id, a.currency) < a.amount then raise exception 'insufficient balance' using errcode = 'P0001'; end if;
  end if;
  update public.social_aids set status = 'paid', paid_by = (select auth.uid()), paid_by_name = app.my_name(), paid_on = coalesce(p_paid_on, current_date),
    mode = coalesce(p_mode, mode), receipt = nullif(left(btrim(coalesce(p_receipt, '')), 120), '') where id = a.id;
  if a.case_id is not null then
    perform set_config('app.social_flow', 'on', true);
    update public.social_cases set status = 'paid' where id = a.case_id;
    perform set_config('app.social_flow', 'off', true);
    perform app.social_event(a.case_id, 'paid', p_mode);
  end if;
end $$;

-- A disbursement without a case (a recurring need, a one-off aid): recorded by the treasurer, countersigned by a leader.
create function public.social_record_disbursement(p_organization_id uuid, p_recurring uuid, p_beneficiary uuid, p_heading text, p_currency text, p_amount numeric,
  p_description text, p_mode text, p_paid_on date, p_receipt text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.social_settings; v_id uuid;
begin
  if not (p_organization_id = any (app.social_org_ids(array['treasurer']))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_paid_on, current_date) > current_date then raise exception 'a payment cannot be dated in the future' using errcode = '23514'; end if;
  select * into s from public.social_settings where organization_id = p_organization_id;
  if s.fund_account_id is null then raise exception 'finance has not chosen the social fund account' using errcode = '23514'; end if;
  if app.fin_balance(s.fund_account_id, p_currency) < p_amount then raise exception 'insufficient balance' using errcode = 'P0001'; end if;
  insert into public.social_aids (organization_id, number, recurring_id, beneficiary_id, kind, heading, currency, amount, description, mode, status,
                                  decided_by, decided_by_name, decided_at, paid_by, paid_by_name, paid_on, receipt)
  values (p_organization_id, app.social_next(p_organization_id, 'AID', 'social_aids'), p_recurring, p_beneficiary, 'cash', p_heading, p_currency, p_amount,
          btrim(p_description), p_mode, 'paid', (select auth.uid()), app.my_name(), now(), (select auth.uid()), app.my_name(), coalesce(p_paid_on, current_date),
          nullif(left(btrim(coalesce(p_receipt, '')), 120), ''))
  returning id into v_id;
  return v_id;
end $$;

-- A leader who did not pay countersigns. Cash then enters the finance journal on the social fund
-- account, validated, with the aid's number and no name; the case moves to follow-up in 30 days.
create function public.social_cosign_aid(p_aid uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.social_aids; s public.social_settings; acc public.fin_accounts; v_entry uuid; v_ref text;
begin
  select * into a from public.social_aids where id = p_aid for update;
  if not found or not (a.organization_id = any (app.social_lead_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status <> 'paid' then raise exception 'this aid is not paid' using errcode = '23514'; end if;
  if a.paid_by = (select auth.uid()) then raise exception 'the person who paid does not countersign' using errcode = '42501'; end if;
  if a.kind = 'cash' then
    select * into s from public.social_settings where organization_id = a.organization_id;
    select * into acc from public.fin_accounts where id = s.fund_account_id;
    if not found then raise exception 'finance has not chosen the social fund account' using errcode = '23514'; end if;
    if app.fin_month_closed(a.organization_id, a.paid_on) then raise exception 'this month is closed in finance' using errcode = '23514'; end if;
    if app.fin_balance(acc.id, a.currency) < a.amount then raise exception 'insufficient balance' using errcode = 'P0001'; end if;
    v_ref := coalesce((select c.number from public.social_cases c where c.id = a.case_id), 'sans dossier');
    perform set_config('app.fin_import', 'on', true);
    insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, rubric, item_label, note, status,
                                    entered_by, entered_by_name, validated_by, validated_by_name, validated_at, source)
    values (a.organization_id, acc.branch_id, acc.id, a.paid_on, 'out', a.currency, a.amount, 'Assistance sociale', 'social', 'Aide sociale ' || a.number,
            'Aide sociale ' || a.number || ' (' || v_ref || ')', 'validated', a.paid_by, a.paid_by_name, (select auth.uid()), app.my_name(), now(), 'app')
    returning id into v_entry;
    perform set_config('app.fin_import', 'off', true);
  end if;
  update public.social_aids set status = 'countersigned', cosigned_by = (select auth.uid()), cosigned_by_name = app.my_name(), cosigned_at = now(), fin_entry_id = v_entry
  where id = a.id;
  if a.case_id is not null then
    perform set_config('app.social_flow', 'on', true);
    update public.social_cases set status = 'follow_up', follow_up_on = a.paid_on + 30 where id = a.case_id;
    perform set_config('app.social_flow', 'off', true);
    insert into public.social_followups (organization_id, case_id, due_on) values (a.organization_id, a.case_id, a.paid_on + 30);
    perform app.social_event(a.case_id, 'countersigned', null);
  end if;
  return v_entry;
end $$;

create function public.social_cancel_aid(p_aid uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.social_aids;
begin
  select * into a from public.social_aids where id = p_aid for update;
  if not found or not (a.organization_id = any (app.social_lead_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status not in ('awaiting_pastor', 'granted') then raise exception 'this aid can no longer be cancelled' using errcode = '23514'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  update public.social_aids set status = 'cancelled', pastor_note = coalesce(pastor_note, left(btrim(p_note), 600)) where id = a.id;
  if a.case_id is not null then
    perform set_config('app.social_flow', 'on', true);
    update public.social_cases set status = 'assessed' where id = a.case_id;
    perform set_config('app.social_flow', 'off', true);
    perform app.social_event(a.case_id, 'aid_cancelled', p_note);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Dashboard
-- ---------------------------------------------------------------------------
create function public.social_dashboard(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.social_settings where organization_id = p_organization_id and p_organization_id = any (app.social_read_org_ids())),
       spent as (select a.heading, sum(case when a.currency = 'USD' then a.amount else app.fin_usd(a.organization_id, a.amount, a.currency, a.paid_on) end) as usd, count(*) as n
                 from public.social_aids a where a.organization_id = p_organization_id and a.status = 'countersigned' and a.kind = 'cash' and extract(year from a.paid_on) = p_year
                 group by a.heading),
       income as (select coalesce(sum(app.fin_usd(e.organization_id, e.amount, e.currency, e.entry_date)), 0) as usd
                  from public.fin_entries e, s where e.account_id = s.fund_account_id and e.direction = 'in' and e.status = 'validated' and extract(year from e.entry_date) = p_year)
  select case when not exists (select 1 from s) then null else jsonb_build_object(
    'my_roles', (select coalesce(jsonb_agg(distinct mm.role), '[]'::jsonb) from public.ministry_members mm, s where mm.ministry_id = s.ministry_id and mm.left_on is null and mm.person_id = any (app.my_person_ids())),
    'can_approve', p_organization_id = any (app.permission_org_ids('social.approve')),
    'fund_account', (select a.name from public.fin_accounts a, s where a.id = s.fund_account_id),
    'balance_usd', (select app.fin_balance(s.fund_account_id, 'USD') from s where s.fund_account_id is not null),
    'balance_cdf', (select app.fin_balance(s.fund_account_id, 'CDF') from s where s.fund_account_id is not null),
    'income_usd', (select usd from income),
    'spent', (select coalesce(jsonb_object_agg(heading, jsonb_build_object('usd', round(usd, 2), 'n', n)), '{}'::jsonb) from spent),
    'budget', (select jsonb_build_object('total_usd', b.total_usd, 'envelopes', b.envelopes, 'source', b.source) from public.social_budgets b where b.organization_id = p_organization_id and b.year = p_year),
    'cases_by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from public.social_cases where organization_id = p_organization_id group by status) x),
    'cases_by_type', (select coalesce(jsonb_object_agg(type, n), '{}'::jsonb) from (select type, count(*) n from public.social_cases where organization_id = p_organization_id and extract(year from opened_on) = p_year group by type) x),
    'cases_by_level', (select coalesce(jsonb_object_agg(level, n), '{}'::jsonb) from (
                         select l.level, count(*) n from (select distinct on (x.case_id) x.level from public.social_assessments x
                                                          where x.organization_id = p_organization_id order by x.case_id, x.created_at desc) l group by l.level) y),
    'late', (select count(*) from public.social_cases where organization_id = p_organization_id and status in ('registered', 'assessed', 'in_decision', 'deferred') and respond_by < current_date),
    'followups_due', (select count(*) from public.social_followups where organization_id = p_organization_id and done_on is null and due_on <= current_date + 7),
    'aids_awaiting_pastor', (select count(*) from public.social_aids where organization_id = p_organization_id and status = 'awaiting_pastor'),
    'aids_to_pay', (select count(*) from public.social_aids where organization_id = p_organization_id and status = 'granted'),
    'aids_to_cosign', (select count(*) from public.social_aids where organization_id = p_organization_id and status = 'paid'),
    'registers', (select coalesce(jsonb_object_agg(register, n), '{}'::jsonb) from (select register, count(*) n from public.social_register_entries where organization_id = p_organization_id and ended_on is null group by register) x),
    'reviews_due', (select count(*) from public.social_register_entries where organization_id = p_organization_id and ended_on is null and review_on <= current_date),
    'beneficiaries', (select count(*) from public.social_beneficiaries where organization_id = p_organization_id and archived_at is null),
    'settings', (select jsonb_build_object('threshold_usd', threshold_usd, 'threshold_cdf', threshold_cdf, 'reserve_floor_usd', reserve_floor_usd, 'max_urgent_per_year', max_urgent_per_year,
                                            'bereavement_scale', bereavement_scale, 'fund_split', fund_split, 'ministry_id', ministry_id, 'fund_account_id', fund_account_id) from s)
  ) end
$$;

revoke all on function public.social_setup(uuid, uuid, uuid), public.social_save_settings(uuid, numeric, numeric, numeric, integer, jsonb, jsonb), public.social_import(uuid, jsonb),
  public.social_qualify(uuid, text), public.social_set_status(uuid, text, text, uuid), public.social_propose_aid(uuid, text, text, text, numeric, text, text),
  public.social_pastor_decision(uuid, boolean, text), public.social_pay_aid(uuid, date, text, text),
  public.social_record_disbursement(uuid, uuid, uuid, text, text, numeric, text, text, date, text), public.social_cosign_aid(uuid), public.social_cancel_aid(uuid, text),
  public.social_dashboard(uuid, integer) from public, anon;
grant execute on function public.social_setup(uuid, uuid, uuid), public.social_save_settings(uuid, numeric, numeric, numeric, integer, jsonb, jsonb), public.social_import(uuid, jsonb),
  public.social_qualify(uuid, text), public.social_set_status(uuid, text, text, uuid), public.social_propose_aid(uuid, text, text, text, numeric, text, text),
  public.social_pastor_decision(uuid, boolean, text), public.social_pay_aid(uuid, date, text, text),
  public.social_record_disbursement(uuid, uuid, uuid, text, text, numeric, text, text, date, text), public.social_cosign_aid(uuid), public.social_cancel_aid(uuid, text),
  public.social_dashboard(uuid, integer) to authenticated;
