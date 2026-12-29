-- CHURCH OS · Social department, the rest of the church's own "Social SLM" tool (file of 28 Dec 2026):
-- money received by the fund and validated by the head, room left on each heading, receipt photos,
-- a payment completed afterwards, visit sheets, partial decisions, gifts received by two people,
-- distributions of several articles, the team's confidentiality commitment, partners' agreed terms.

-- 1. New details on existing records.
alter table public.social_partners drop constraint social_partners_kind_check;
alter table public.social_partners
  add constraint social_partners_kind_check check (kind in ('health', 'school', 'legal', 'ngo', 'church', 'government', 'business', 'employment', 'other')),
  add column phone text check (phone is null or char_length(phone) <= 40),
  add column terms text check (terms is null or char_length(terms) <= 1000);

alter table public.social_aids
  add column decision         text not null default 'full' check (decision in ('full', 'partial')),
  add column requested_amount numeric(14, 2) check (requested_amount is null or requested_amount > 0),
  add column comment          text check (comment is null or char_length(comment) <= 1000),
  add column paid_to          text check (paid_to is null or char_length(paid_to) <= 160),
  add column acknowledged     boolean not null default false;

alter table public.social_cases
  add column danger_on   date,
  add column danger_note text check (danger_note is null or char_length(danger_note) <= 2000);

alter table public.social_stock_moves
  add column value_amount   numeric(14, 2) check (value_amount is null or value_amount >= 0),
  add column value_currency text check (value_currency in ('USD', 'CDF')),
  add column wish           text check (wish in ('bereavement', 'medical', 'schooling', 'other', 'christmas', 'reserve', 'operations')),
  add column receipt_given  boolean not null default false,
  add column received_with  text check (received_with is null or char_length(received_with) <= 160),
  add column household      text check (household is null or char_length(household) <= 160),
  add column batch          uuid;
create index social_stock_moves_batch_idx on public.social_stock_moves (batch) where batch is not null;

-- 2. Money received by the fund. It counts only once a leader other than its author has validated it.
create table public.social_income (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  number           text not null,
  received_on      date not null,
  currency         text not null check (currency in ('USD', 'CDF')),
  amount           numeric(14, 2) not null check (amount > 0),
  source           text not null check (source in ('offering', 'allocation', 'gift', 'collection', 'fundraising')),
  heading          text check (heading in ('bereavement', 'medical', 'schooling', 'other', 'christmas', 'reserve', 'operations')),
  note             text check (note is null or char_length(note) <= 300),
  donor            text check (donor is null or char_length(donor) <= 160),
  received_with    text check (received_with is null or char_length(received_with) <= 160),
  receipt_given    boolean not null default false,
  status           text not null default 'pending' check (status in ('pending', 'validated', 'rejected')),
  recorded_by      uuid,
  recorded_by_name text,
  decided_by       uuid,
  decided_by_name  text,
  decided_at       timestamptz,
  decision_note    text check (decision_note is null or char_length(decision_note) <= 300),
  fin_entry_id     uuid references public.fin_entries (id),
  created_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, number),
  check (decided_by is null or decided_by is distinct from recorded_by)
);
create unique index social_income_entry_once on public.social_income (fin_entry_id) where fin_entry_id is not null;
create index social_income_org_idx on public.social_income (organization_id, received_on desc);

-- 3. Visit sheets (Formulaire 2): one per visit, never changed.
create table public.social_visits (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id),
  case_id              uuid not null,
  visited_on           date not null,
  place                text not null check (place in ('home', 'hospital', 'prison', 'church', 'other')),
  visitors             text not null check (char_length(btrim(visitors)) between 2 and 300),
  observations         text not null check (char_length(btrim(observations)) between 5 and 4000),
  needs                text check (needs is null or char_length(needs) <= 2000),
  recommended_priority text not null check (recommended_priority in ('P1', 'P2', 'P3', 'P4')),
  danger               boolean not null default false,
  recorded_by          uuid,
  recorded_by_name     text,
  created_at           timestamptz not null default now(),
  foreign key (organization_id, case_id) references public.social_cases (organization_id, id)
);
create index social_visits_case_idx on public.social_visits (case_id, visited_on desc);
create index social_visits_org_idx on public.social_visits (organization_id);

-- 4. Photos of receipts, and what was changed on a payment afterwards.
create table public.social_aid_files (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  aid_id          uuid not null references public.social_aids (id),
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  data            text not null check (data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and char_length(data) <= 700000),
  added_by        uuid,
  added_by_name   text,
  created_at      timestamptz not null default now()
);
create index social_aid_files_aid_idx on public.social_aid_files (aid_id, created_at);
create index social_aid_files_org_idx on public.social_aid_files (organization_id);
create table public.social_aid_changes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  aid_id          uuid not null references public.social_aids (id),
  field           text not null check (field in ('beneficiary', 'description', 'receipt', 'paid_to', 'acknowledged')),
  old_value       text,
  new_value       text,
  changed_by      uuid,
  changed_by_name text,
  created_at      timestamptz not null default now()
);
create index social_aid_changes_aid_idx on public.social_aid_changes (aid_id, created_at);
create index social_aid_changes_org_idx on public.social_aid_changes (organization_id);

-- 5. Who has signed the confidentiality commitment and the code of conduct.
create table public.social_commitments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  person_id        uuid not null,
  signed_on        date not null default current_date,
  in_person        boolean not null,
  recorded_by      uuid,
  recorded_by_name text,
  created_at       timestamptz not null default now(),
  unique (organization_id, person_id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);

do $$ declare t text; begin
  foreach t in array array['social_income', 'social_visits', 'social_aid_files', 'social_aid_changes', 'social_commitments'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (organization_id = any ((select app.social_read_org_ids())::uuid[]))', t || '_select', t);
  end loop;
  foreach t in array array['social_visits', 'social_aid_files', 'social_aid_changes'] loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function app.append_only()', t || '_append_only', t);
  end loop;
end $$;
create trigger audit after insert or update or delete on public.social_income for each row execute function app.audit('note', 'donor', 'received_with', 'decision_note');
create trigger audit after insert or update or delete on public.social_visits for each row execute function app.audit('observations', 'needs', 'visitors');
create trigger audit after insert or update or delete on public.social_aid_files for each row execute function app.audit('data', 'name');
create trigger audit after insert or update or delete on public.social_commitments for each row execute function app.audit();
-- The new private details stay out of the audit trail too.
drop trigger audit on public.social_aids;
create trigger audit after insert or update or delete on public.social_aids for each row execute function app.audit('description', 'pastor_note', 'comment', 'paid_to');
drop trigger audit on public.social_cases;
create trigger audit after insert or update or delete on public.social_cases for each row execute function app.audit('summary', 'danger_on', 'danger_note');
drop trigger audit on public.social_stock_moves;
create trigger audit after insert or update or delete on public.social_stock_moves for each row execute function app.audit('donor', 'note', 'household', 'received_with');
create policy social_visits_insert on public.social_visits for insert to authenticated with check (organization_id = any ((select app.social_field_org_ids())::uuid[]));
grant insert on public.social_visits to authenticated;

-- A visit is signed, may change the priority of the case, and raises the alarm when someone is in danger.
create function app.social_visit_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.social_cases;
begin
  select * into c from public.social_cases where id = new.case_id;
  if c.status in ('closed', 'refused', 'referred') then raise exception 'this case is closed' using errcode = '23514'; end if;
  if new.visited_on > current_date then raise exception 'a visit cannot be dated in the future' using errcode = '23514'; end if;
  if new.visited_on < c.opened_on then raise exception 'a visit cannot come before the request' using errcode = '23514'; end if;
  new.recorded_by := (select auth.uid()); new.recorded_by_name := app.my_name();
  return new;
end $$;
create function app.social_visit_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.social_cases;
begin
  select * into c from public.social_cases where id = new.case_id for update;
  perform set_config('app.social_flow', 'on', true);
  if new.recommended_priority <> c.priority then
    update public.social_cases set priority = new.recommended_priority,
      respond_by = c.opened_on + case new.recommended_priority when 'P1' then 1 when 'P2' then 3 when 'P3' then 14 else 30 end where id = c.id;
    perform app.social_event(c.id, 'priority', c.priority || ' → ' || new.recommended_priority);
  end if;
  if new.danger then update public.social_cases set danger_on = new.visited_on, danger_note = left(new.observations, 2000) where id = c.id; end if;
  perform set_config('app.social_flow', 'off', true);
  perform app.social_event(c.id, case when new.danger then 'visited_danger' else 'visited' end, null);
  return null;
end $$;
create trigger social_visits_before before insert on public.social_visits for each row execute function app.social_visit_before();
create trigger social_visits_after after insert on public.social_visits for each row execute function app.social_visit_after();
revoke all on function app.social_visit_before(), app.social_visit_after() from public;

-- The danger flag changes only through a visit, or when the pastor or a leader says it is dealt with.
create or replace function app.guard_social_case() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.social_flow', true), '') <> 'on'
     and (new.status, new.priority, new.partner_id, new.follow_up_on, new.closed_on, new.number, new.respond_by, new.opened_on, new.beneficiary_id, new.danger_on, new.danger_note)
         is distinct from (old.status, old.priority, old.partner_id, old.follow_up_on, old.closed_on, old.number, old.respond_by, old.opened_on, old.beneficiary_id, old.danger_on, old.danger_note) then
    raise exception 'a case changes state through its own actions' using errcode = '42501';
  end if;
  return new;
end $$;
create function public.social_clear_danger(p_case uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.social_cases;
begin
  select * into c from public.social_cases where id = p_case for update;
  if not found or not (c.organization_id = any (app.social_lead_org_ids() || app.permission_org_ids('social.approve'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.danger_on is null then raise exception 'no danger is reported' using errcode = '23514'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'say what was done' using errcode = '23514'; end if;
  perform set_config('app.social_flow', 'on', true);
  update public.social_cases set danger_on = null, danger_note = null where id = c.id;
  perform set_config('app.social_flow', 'off', true);
  perform app.social_event(c.id, 'danger_cleared', p_note);
end $$;

-- 6. The room left on a heading: its share of what came in (or what was given for it), less what was paid on it.
create function app.social_available(p_org uuid) returns table (heading text, currency text, amount numeric)
language sql stable security definer set search_path = '' as $$
  with s as (select fund_account_id, fund_split from public.social_settings where organization_id = p_org),
       h as (select unnest(array['bereavement', 'medical', 'schooling', 'other', 'christmas', 'reserve', 'operations']) as heading),
       c as (select unnest(array['USD', 'CDF']) as currency),
       e as (select x.currency, x.amount, x.direction, i.heading as given_for, a.heading as paid_on
             from public.fin_entries x join s on x.account_id = s.fund_account_id
             left join public.social_income i on i.fin_entry_id = x.id
             left join public.social_aids a on a.fin_entry_id = x.id
             where x.status = 'validated')
  select h.heading, c.currency,
    coalesce((select sum(case
        when e.direction = 'in' and e.given_for = h.heading then e.amount
        when e.direction = 'in' and e.given_for is null then e.amount * coalesce((s.fund_split ->> h.heading)::numeric, 0) / 100
        when e.direction = 'out' and e.paid_on = h.heading then -e.amount
        when e.direction = 'out' and e.paid_on is null then -e.amount * coalesce((s.fund_split ->> h.heading)::numeric, 0) / 100
        else 0 end) from e, s where e.currency = c.currency), 0)
    - coalesce((select sum(a.amount) from public.social_aids a where a.organization_id = p_org and a.kind = 'cash' and a.status = 'paid' and a.heading = h.heading and a.currency = c.currency), 0)
  from h, c
$$;
revoke all on function app.social_available(uuid) from public;
create function app.social_check_heading(p_org uuid, p_heading text, p_currency text, p_amount numeric) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select v.amount from app.social_available(p_org) v where v.heading = p_heading and v.currency = p_currency) < p_amount - 0.005 then
    raise exception 'insufficient balance on this heading' using errcode = 'P0001';
  end if;
end $$;
revoke all on function app.social_check_heading(uuid, text, text, numeric) from public;

-- What the fund page shows: room by heading, what the year brought to each, entries made in finance directly.
create function public.social_fund(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (select * from public.social_settings where organization_id = p_organization_id and p_organization_id = any (app.social_read_org_ids())),
       e as (select x.*, i.heading as given_for, i.id as income_id, i.source as income_source, a.id as aid_id
             from public.fin_entries x join s on x.account_id = s.fund_account_id
             left join public.social_income i on i.fin_entry_id = x.id
             left join public.social_aids a on a.fin_entry_id = x.id
             where x.status = 'validated')
  select case when not exists (select 1 from s) then null else jsonb_build_object(
    'available', (select jsonb_object_agg(k.heading, k.v) from (select v.heading, jsonb_object_agg(v.currency, round(v.amount, 2)) as v from app.social_available(p_organization_id) v group by v.heading) k),
    'received', (select coalesce(jsonb_object_agg(h.heading, round(h.usd, 2)), '{}'::jsonb) from (
        select k.heading, sum(app.fin_usd(p_organization_id, e.amount, e.currency, e.entry_date)
                              * case when e.given_for = k.heading then 1 when e.given_for is null then coalesce((s.fund_split ->> k.heading)::numeric, 0) / 100 else 0 end) as usd
        from e, s, (select jsonb_object_keys(s2.fund_split) as heading from s s2) k
        where e.direction = 'in' and extract(year from e.entry_date) = p_year group by k.heading) h),
    'allocation_usd', (select coalesce(round(sum(app.fin_usd(p_organization_id, e.amount, e.currency, e.entry_date)), 2), 0) from e
                       where e.income_source = 'allocation' and extract(year from e.entry_date) = p_year),
    'journal', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'on', e.entry_date, 'direction', e.direction, 'currency', e.currency, 'amount', e.amount, 'label', coalesce(e.category, e.item_label)) order by e.entry_date desc), '[]'::jsonb)
                from e where e.income_id is null and e.aid_id is null and extract(year from e.entry_date) = p_year)
  ) end
$$;

create function app.social_open_income(p_org uuid, p_on date, p_currency text, p_amount numeric, p_source text, p_heading text, p_note text, p_donor text, p_with text, p_receipt boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if coalesce(p_on, current_date) > current_date then raise exception 'money received cannot be dated in the future' using errcode = '23514'; end if;
  insert into public.social_income (organization_id, number, received_on, currency, amount, source, heading, note, donor, received_with, receipt_given, recorded_by, recorded_by_name)
  values (p_org, app.social_next(p_org, 'ENT', 'social_income'), coalesce(p_on, current_date), p_currency, round(p_amount, 2), p_source, p_heading, nullif(btrim(coalesce(p_note, '')), ''),
          nullif(btrim(coalesce(p_donor, '')), ''), nullif(btrim(coalesce(p_with, '')), ''), coalesce(p_receipt, false), (select auth.uid()), app.my_name())
  returning id into v_id;
  return v_id;
end $$;
revoke all on function app.social_open_income(uuid, date, text, numeric, text, text, text, text, text, boolean) from public;
create function public.social_record_income(p_organization_id uuid, p_on date, p_currency text, p_amount numeric, p_source text, p_heading text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_organization_id = any (app.social_org_ids(array['treasurer', 'leader', 'assistant']))) then raise exception 'not allowed' using errcode = '42501'; end if;
  return app.social_open_income(p_organization_id, p_on, p_currency, p_amount, p_source, p_heading, p_note, null, null, false);
end $$;

-- A leader who did not record it validates it. It then enters the finance journal on the fund's account.
-- The yearly allocation is the exception: finance has already transferred it, so it is matched to that transfer
-- and never counted twice.
create function public.social_decide_income(p_income uuid, p_validate boolean, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
declare i public.social_income; s public.social_settings; acc public.fin_accounts; v_entry uuid; v_label text; v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  select * into i from public.social_income where id = p_income for update;
  if not found or not (i.organization_id = any (app.social_lead_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if i.status <> 'pending' then raise exception 'already decided' using errcode = '23514'; end if;
  if i.recorded_by = (select auth.uid()) then raise exception 'the person who recorded it does not validate it' using errcode = '42501'; end if;
  if not p_validate then
    if v_note is null then raise exception 'give the reason' using errcode = '23514'; end if;
    update public.social_income set status = 'rejected', decided_by = (select auth.uid()), decided_by_name = app.my_name(), decided_at = now(), decision_note = v_note where id = i.id;
    return 'rejected';
  end if;
  select * into s from public.social_settings where organization_id = i.organization_id;
  select * into acc from public.fin_accounts where id = s.fund_account_id;
  if not found then raise exception 'finance has not chosen the social fund account' using errcode = '23514'; end if;
  if i.source = 'allocation' then
    select e.id into v_entry from public.fin_entries e
    where e.account_id = acc.id and e.direction = 'in' and e.status = 'validated' and e.currency = i.currency and e.amount = i.amount
      and e.entry_date between i.received_on - 45 and i.received_on + 45 and not exists (select 1 from public.social_income x where x.fin_entry_id = e.id)
    order by abs(e.entry_date - i.received_on), e.created_at limit 1;
    if v_entry is null then return 'no_transfer'; end if;
  else
    if app.fin_month_closed(i.organization_id, i.received_on) then raise exception 'this month is closed in finance' using errcode = '23514'; end if;
    v_label := case i.source when 'offering' then 'Offrande sociale mensuelle' when 'gift' then 'Don spécifique' when 'collection' then 'Collecte spéciale' else 'Levée de fonds' end;
    perform set_config('app.fin_import', 'on', true);
    insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, item_label, note, status,
                                    entered_by, entered_by_name, validated_by, validated_by_name, validated_at, source)
    values (i.organization_id, acc.branch_id, acc.id, i.received_on, 'in', i.currency, i.amount, v_label, v_label, 'Fonds social ' || i.number, 'validated',
            i.recorded_by, i.recorded_by_name, (select auth.uid()), app.my_name(), now(), 'app')
    returning id into v_entry;
    perform set_config('app.fin_import', 'off', true);
  end if;
  update public.social_income set status = 'validated', decided_by = (select auth.uid()), decided_by_name = app.my_name(), decided_at = now(), decision_note = v_note, fin_entry_id = v_entry where id = i.id;
  return 'validated';
end $$;

-- 7. Payments: who received it, the signed acknowledgement, and the room on the heading.
drop function public.social_pay_aid(uuid, date, text, text);
create function public.social_pay_aid(p_aid uuid, p_paid_on date, p_mode text, p_receipt text, p_acknowledged boolean default false, p_paid_to text default null) returns void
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
    perform app.social_check_heading(a.organization_id, a.heading, a.currency, a.amount);
  end if;
  update public.social_aids set status = 'paid', paid_by = (select auth.uid()), paid_by_name = app.my_name(), paid_on = coalesce(p_paid_on, current_date),
    mode = coalesce(p_mode, mode), receipt = nullif(left(btrim(coalesce(p_receipt, '')), 120), ''), acknowledged = coalesce(p_acknowledged, false),
    paid_to = nullif(left(btrim(coalesce(p_paid_to, '')), 160), '') where id = a.id;
  if a.case_id is not null then
    perform set_config('app.social_flow', 'on', true);
    update public.social_cases set status = 'paid' where id = a.case_id;
    perform set_config('app.social_flow', 'off', true);
    perform app.social_event(a.case_id, 'paid', p_mode);
  end if;
end $$;

drop function public.social_record_disbursement(uuid, uuid, uuid, text, text, numeric, text, text, date, text, date);
create function public.social_record_disbursement(p_organization_id uuid, p_recurring uuid, p_beneficiary uuid, p_heading text, p_currency text, p_amount numeric,
  p_description text, p_mode text, p_paid_on date, p_receipt text, p_due_on date default null, p_acknowledged boolean default false, p_paid_to text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.social_settings; r public.social_recurring; v_id uuid;
begin
  if not (p_organization_id = any (app.social_org_ids(array['treasurer']))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_paid_on, current_date) > current_date then raise exception 'a payment cannot be dated in the future' using errcode = '23514'; end if;
  if p_recurring is not null then
    select * into r from public.social_recurring where id = p_recurring and organization_id = p_organization_id;
    if not found then raise exception 'unknown recurring need' using errcode = '23503'; end if;
  end if;
  if p_due_on is not null and (r.id is null or extract(year from p_due_on) <> r.year or extract(month from p_due_on)::integer <> all (r.months)) then
    raise exception 'this date is not in the schedule' using errcode = '23514';
  end if;
  select * into s from public.social_settings where organization_id = p_organization_id;
  if s.fund_account_id is null then raise exception 'finance has not chosen the social fund account' using errcode = '23514'; end if;
  -- A one-off aid above the threshold goes through a case.
  if p_recurring is null and p_amount > (case p_currency when 'USD' then s.threshold_usd else s.threshold_cdf end) then
    raise exception 'above the threshold, open a case' using errcode = '23514';
  end if;
  if app.fin_balance(s.fund_account_id, p_currency) < p_amount then raise exception 'insufficient balance' using errcode = 'P0001'; end if;
  perform app.social_check_heading(p_organization_id, p_heading, p_currency, p_amount);
  insert into public.social_aids (organization_id, number, recurring_id, due_on, beneficiary_id, kind, heading, currency, amount, description, mode, status,
                                  decided_by, decided_by_name, decided_at, paid_by, paid_by_name, paid_on, receipt, acknowledged, paid_to)
  values (p_organization_id, app.social_next(p_organization_id, 'AID', 'social_aids'), p_recurring, p_due_on, p_beneficiary, 'cash', p_heading, p_currency, p_amount,
          btrim(p_description), p_mode, 'paid', (select auth.uid()), app.my_name(), now(), (select auth.uid()), app.my_name(), coalesce(p_paid_on, current_date),
          nullif(left(btrim(coalesce(p_receipt, '')), 120), ''), coalesce(p_acknowledged, false), nullif(left(btrim(coalesce(p_paid_to, '')), 160), ''))
  returning id into v_id;
  return v_id;
end $$;

-- A payment left unfinished is completed by the treasurer or a leader; the earlier value stays written.
create function public.social_complete_payment(p_aid uuid, p_beneficiary uuid, p_description text, p_receipt text, p_paid_to text, p_acknowledged boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare a public.social_aids; n integer := 0; v_desc text := btrim(coalesce(p_description, '')); v_receipt text := nullif(left(btrim(coalesce(p_receipt, '')), 120), '');
  v_to text := nullif(left(btrim(coalesce(p_paid_to, '')), 160), ''); r record;
begin
  select * into a from public.social_aids where id = p_aid for update;
  if not found or not (a.organization_id = any (app.social_org_ids(array['treasurer', 'leader', 'assistant']))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status not in ('paid', 'countersigned') then raise exception 'this aid is not paid' using errcode = '23514'; end if;
  if char_length(v_desc) < 10 then raise exception 'say what it was for' using errcode = '23514'; end if;
  if a.case_id is not null and p_beneficiary is distinct from a.beneficiary_id then raise exception 'the beneficiary is the one of the case' using errcode = '23514'; end if;
  if p_beneficiary is not null and not exists (select 1 from public.social_beneficiaries b where b.id = p_beneficiary and b.organization_id = a.organization_id) then
    raise exception 'unknown beneficiary' using errcode = '23503';
  end if;
  for r in select * from (values
      ('beneficiary', a.beneficiary_id::text, coalesce(p_beneficiary, a.beneficiary_id)::text),
      ('description', a.description, left(v_desc, 600)),
      ('receipt', a.receipt, coalesce(v_receipt, a.receipt)),
      ('paid_to', a.paid_to, coalesce(v_to, a.paid_to)),
      ('acknowledged', a.acknowledged::text, (a.acknowledged or coalesce(p_acknowledged, false))::text)) as v(field, was, now_is)
    where v.was is distinct from v.now_is
  loop
    insert into public.social_aid_changes (organization_id, aid_id, field, old_value, new_value, changed_by, changed_by_name)
    values (a.organization_id, a.id, r.field, r.was, r.now_is, (select auth.uid()), app.my_name());
    n := n + 1;
  end loop;
  update public.social_aids set beneficiary_id = coalesce(p_beneficiary, a.beneficiary_id), description = left(v_desc, 600), receipt = coalesce(v_receipt, a.receipt),
    paid_to = coalesce(v_to, a.paid_to), acknowledged = a.acknowledged or coalesce(p_acknowledged, false) where id = a.id;
  return n;
end $$;

create function public.social_attach_receipt(p_aid uuid, p_name text, p_data text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.social_aids; v_id uuid;
begin
  select * into a from public.social_aids where id = p_aid for update;
  if not found or not (a.organization_id = any (app.social_org_ids(array['treasurer', 'leader', 'assistant']))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status not in ('paid', 'countersigned') then raise exception 'this aid is not paid' using errcode = '23514'; end if;
  if (select count(*) from public.social_aid_files f where f.aid_id = a.id) >= 4 then raise exception 'too many files' using errcode = '23514'; end if;
  insert into public.social_aid_files (organization_id, aid_id, name, data, added_by, added_by_name)
  values (a.organization_id, a.id, left(coalesce(nullif(btrim(coalesce(p_name, '')), ''), 'Reçu'), 80), p_data, (select auth.uid()), app.my_name()) returning id into v_id;
  return v_id;
end $$;

-- 8. A decision may grant part of what was asked, with a comment.
create function public.social_decide_aid(p_case uuid, p_kind text, p_heading text, p_currency text, p_amount numeric, p_mode text, p_description text,
  p_partial boolean, p_requested numeric, p_comment text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_partial and p_kind = 'cash' and (p_requested is null or p_requested <= p_amount) then raise exception 'a partial aid is below what was asked' using errcode = '23514'; end if;
  v_id := public.social_propose_aid(p_case, p_kind, p_heading, p_currency, p_amount, p_mode, p_description);
  update public.social_aids set decision = case when p_partial then 'partial' else 'full' end, requested_amount = case when p_kind = 'cash' then p_requested end,
    comment = nullif(left(btrim(coalesce(p_comment, '')), 1000), '') where id = v_id;
  return v_id;
end $$;

-- The pastor has the same choices: grant, grant part of it, put off for missing papers, refuse, or refer.
create function public.social_pastor_decide(p_aid uuid, p_outcome text, p_amount numeric, p_note text, p_partner uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare a public.social_aids; v text;
begin
  if p_outcome not in ('full', 'partial', 'deferred', 'refused', 'referred') then raise exception 'unknown decision' using errcode = '23514'; end if;
  select * into a from public.social_aids where id = p_aid for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_outcome = 'partial' and (a.kind <> 'cash' or p_amount is null or p_amount <= 0 or p_amount >= a.amount) then raise exception 'a partial aid is below what was asked' using errcode = '23514'; end if;
  if p_outcome = 'referred' and not exists (select 1 from public.social_partners x where x.id = p_partner and x.organization_id = a.organization_id) then raise exception 'choose the partner' using errcode = '23514'; end if;
  v := public.social_pastor_decision(p_aid, p_outcome in ('full', 'partial'), p_note);
  if p_outcome = 'partial' then
    update public.social_aids set decision = 'partial', requested_amount = coalesce(requested_amount, amount), amount = round(p_amount, 2) where id = a.id;
  elsif p_outcome in ('deferred', 'referred') and a.case_id is not null then
    perform set_config('app.social_flow', 'on', true);
    update public.social_cases set status = p_outcome, partner_id = case when p_outcome = 'referred' then p_partner else partner_id end, closed_on = case when p_outcome = 'referred' then current_date end where id = a.case_id;
    perform set_config('app.social_flow', 'off', true);
    perform app.social_event(a.case_id, p_outcome, p_note);
  end if;
  return v;
end $$;

-- 9. Gifts, received by two people. Goods enter the store; money waits for a leader's validation.
create function public.social_receive_gift(p_organization_id uuid, p_on date, p_kind text, p_donor text, p_item text, p_unit text, p_quantity numeric, p_expires_on date,
  p_value numeric, p_currency text, p_wish text, p_receipt_given boolean, p_received_with text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_item uuid; v_id uuid; v_donor text := coalesce(nullif(btrim(coalesce(p_donor, '')), ''), 'Anonyme');
begin
  if not (p_organization_id = any (app.social_team_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if nullif(btrim(coalesce(p_received_with, '')), '') is null then raise exception 'a gift is received by two people' using errcode = '23514'; end if;
  if coalesce(p_on, current_date) > current_date then raise exception 'a gift cannot be dated in the future' using errcode = '23514'; end if;
  if p_kind = 'cash' then
    if p_value is null or p_value <= 0 then raise exception 'amount' using errcode = '23514'; end if;
    return app.social_open_income(p_organization_id, p_on, p_currency, p_value, 'gift', p_wish, p_note, v_donor, p_received_with, p_receipt_given);
  elsif p_kind <> 'goods' then raise exception 'unknown kind' using errcode = '23514';
  end if;
  if nullif(btrim(coalesce(p_item, '')), '') is null or p_quantity is null or p_quantity <= 0 then raise exception 'article and quantity' using errcode = '23514'; end if;
  perform pg_advisory_xact_lock(hashtext(p_organization_id::text || 'social_items'));
  select i.id into v_item from public.social_stock_items i where i.organization_id = p_organization_id and lower(i.name) = lower(btrim(p_item)) order by i.created_at limit 1;
  if v_item is null then
    insert into public.social_stock_items (organization_id, name, unit) values (p_organization_id, btrim(p_item), coalesce(nullif(btrim(coalesce(p_unit, '')), ''), 'pièces')) returning id into v_item;
  end if;
  insert into public.social_stock_moves (organization_id, item_id, direction, quantity, moved_on, donor, expires_on, value_amount, value_currency, wish, receipt_given, received_with, note)
  values (p_organization_id, v_item, 'in', p_quantity, coalesce(p_on, current_date), v_donor, p_expires_on, p_value, case when p_value is not null then p_currency end, p_wish,
          coalesce(p_receipt_given, false), btrim(p_received_with), nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Several articles handed over at once, to a registered person or to a household that is not.
create function public.social_distribute(p_organization_id uuid, p_on date, p_beneficiary uuid, p_household text, p_items jsonb, p_acknowledged boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_batch uuid := gen_random_uuid(); r record; v_house text := nullif(btrim(coalesce(p_household, '')), '');
begin
  if not (p_organization_id = any (app.social_team_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_on, current_date) > current_date then raise exception 'a distribution cannot be dated in the future' using errcode = '23514'; end if;
  if (p_beneficiary is null) = (v_house is null) then raise exception 'one person or one household' using errcode = '23514'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 12 then raise exception 'choose the articles' using errcode = '23514'; end if;
  for r in select (x ->> 'item')::uuid as item, sum((x ->> 'quantity')::numeric) as quantity from jsonb_array_elements(p_items) x group by 1 order by 1 loop
    perform 1 from public.social_stock_items i where i.id = r.item and i.organization_id = p_organization_id for update;
    if not found then raise exception 'unknown article' using errcode = '23503'; end if;
    insert into public.social_stock_moves (organization_id, item_id, direction, quantity, moved_on, beneficiary_id, household, acknowledged, batch)
    values (p_organization_id, r.item, 'out', r.quantity, coalesce(p_on, current_date), p_beneficiary, v_house, coalesce(p_acknowledged, false), v_batch);
  end loop;
  return v_batch;
end $$;
-- A movement of the store is never rewritten; the one thing that may come later is the signed receipt.
create function app.social_moves_frozen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and not old.acknowledged and new.acknowledged and to_jsonb(new) - 'acknowledged' = to_jsonb(old) - 'acknowledged' then return new; end if;
  raise exception 'social_stock_moves is append-only (% rejected)', tg_op using errcode = '42501';
end $$;
revoke all on function app.social_moves_frozen() from public;
drop trigger social_stock_moves_append_only on public.social_stock_moves;
create trigger social_stock_moves_append_only before update or delete on public.social_stock_moves for each row execute function app.social_moves_frozen();
create function public.social_acknowledge(p_batch uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.social_stock_moves m set acknowledged = true where m.batch = p_batch and not m.acknowledged and m.organization_id = any (app.social_team_org_ids());
  get diagnostics n = row_count;
  if n = 0 then raise exception 'not allowed' using errcode = '42501'; end if;
  return n;
end $$;

-- 10. The team, and who has signed.
create function app.social_team_people(p_org uuid) returns table (person_id uuid, name text, phone text, role text, profile_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.id, concat_ws(' ', p.first_name, p.last_name), p.phone, mm.role, p.profile_id
  from public.social_settings s join public.ministry_members mm on mm.ministry_id = s.ministry_id and mm.left_on is null
  join public.persons p on p.id = mm.person_id and p.archived_at is null where s.organization_id = p_org
  union
  select p.id, concat_ws(' ', p.first_name, p.last_name), p.phone, case rp.permission_code when 'social.manage' then 'leader' else 'treasurer' end, p.profile_id
  from public.role_assignments ra join public.role_permissions rp on rp.role_id = ra.role_id and rp.permission_code in ('social.manage', 'social.treasury')
  join public.roles ro on ro.id = ra.role_id and ro.archived_at is null
  join public.persons p on p.profile_id = ra.profile_id and p.organization_id = ra.organization_id and p.archived_at is null
  where ra.organization_id = p_org and ra.scope_type = 'organization' and ra.revoked_at is null and ra.valid_from <= now() and (ra.valid_to is null or ra.valid_to > now())
    and exists (select 1 from public.social_settings s where s.organization_id = p_org)
$$;
revoke all on function app.social_team_people(uuid) from public;
create function public.social_team(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not (p_organization_id = any (app.social_read_org_ids())) then null else coalesce((
    select jsonb_agg(jsonb_build_object('person_id', t.person_id, 'name', t.name, 'phone', t.phone, 'roles', t.roles, 'me', t.me, 'signed_on', c.signed_on, 'in_person', c.in_person, 'recorded_by', c.recorded_by_name) order by t.name)
    from (select x.person_id, x.name, x.phone, jsonb_agg(distinct x.role) as roles, bool_or(x.profile_id = (select auth.uid())) as me from app.social_team_people(p_organization_id) x group by 1, 2, 3) t
    left join public.social_commitments c on c.organization_id = p_organization_id and c.person_id = t.person_id), '[]'::jsonb) end
$$;
-- Each person signs for himself; a leader may also record a commitment signed on paper, or withdraw one.
create function public.social_commit(p_organization_id uuid, p_person uuid, p_signed boolean, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare t record; v_lead boolean := p_organization_id = any (app.social_lead_org_ids()); v_me boolean;
begin
  select x.* into t from app.social_team_people(p_organization_id) x where x.person_id = p_person limit 1;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  v_me := t.profile_id is not distinct from (select auth.uid());
  if not (v_lead or (v_me and p_signed)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not p_signed then
    delete from public.social_commitments where organization_id = p_organization_id and person_id = p_person;
    return;
  end if;
  if coalesce(p_on, current_date) > current_date then raise exception 'not in the future' using errcode = '23514'; end if;
  insert into public.social_commitments (organization_id, person_id, signed_on, in_person, recorded_by, recorded_by_name)
  values (p_organization_id, p_person, case when v_me then current_date else coalesce(p_on, current_date) end, v_me, (select auth.uid()), app.my_name())
  on conflict (organization_id, person_id) do nothing;
end $$;

-- 11. The social card on the finance overview: totals only, never a name or a case.
create function public.social_totals(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not (p_organization_id = any (app.permission_org_ids('finance.view'))) or not exists (select 1 from public.social_settings s where s.organization_id = p_organization_id) then null else jsonb_build_object(
    'budget_usd', (select b.total_usd from public.social_budgets b where b.organization_id = p_organization_id and b.year = p_year),
    'spent_usd', (select coalesce(round(sum(app.fin_usd(a.organization_id, a.amount, a.currency, a.paid_on)), 2), 0) from public.social_aids a
                  where a.organization_id = p_organization_id and a.kind = 'cash' and a.status in ('paid', 'countersigned') and extract(year from a.paid_on) = p_year),
    'payments', (select count(*) from public.social_aids a where a.organization_id = p_organization_id and a.kind = 'cash' and a.status in ('paid', 'countersigned') and extract(year from a.paid_on) = p_year),
    'by_heading', (select coalesce(jsonb_object_agg(x.heading, x.usd), '{}'::jsonb) from (select a.heading, round(sum(app.fin_usd(a.organization_id, a.amount, a.currency, a.paid_on)), 2) as usd from public.social_aids a
                  where a.organization_id = p_organization_id and a.kind = 'cash' and a.status in ('paid', 'countersigned') and extract(year from a.paid_on) = p_year group by a.heading) x),
    'fund_account', (select f.name from public.social_settings s join public.fin_accounts f on f.id = s.fund_account_id where s.organization_id = p_organization_id),
    'balance_usd', (select app.fin_balance(s.fund_account_id, 'USD') from public.social_settings s where s.organization_id = p_organization_id and s.fund_account_id is not null),
    'balance_cdf', (select app.fin_balance(s.fund_account_id, 'CDF') from public.social_settings s where s.organization_id = p_organization_id and s.fund_account_id is not null)
  ) end
$$;

do $$ declare f text; begin
  foreach f in array array['social_clear_danger(uuid, text)', 'social_fund(uuid, integer)', 'social_record_income(uuid, date, text, numeric, text, text, text)', 'social_decide_income(uuid, boolean, text)',
    'social_pay_aid(uuid, date, text, text, boolean, text)', 'social_record_disbursement(uuid, uuid, uuid, text, text, numeric, text, text, date, text, date, boolean, text)',
    'social_complete_payment(uuid, uuid, text, text, text, boolean)', 'social_attach_receipt(uuid, text, text)', 'social_decide_aid(uuid, text, text, text, numeric, text, text, boolean, numeric, text)', 'social_pastor_decide(uuid, text, numeric, text, uuid)',
    'social_receive_gift(uuid, date, text, text, text, text, numeric, date, numeric, text, text, boolean, text, text)', 'social_distribute(uuid, date, uuid, text, jsonb, boolean)', 'social_acknowledge(uuid)',
    'social_team(uuid)', 'social_commit(uuid, uuid, boolean, date)', 'social_totals(uuid, integer)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
