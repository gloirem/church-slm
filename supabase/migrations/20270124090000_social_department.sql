-- CHURCH OS · Social department, completed from the church's own "Social SLM"
-- tool (file of 20 Dec 2026): roles that lead it without a member record, the
-- payment schedule of the recurring needs, registers with criteria, reviews and
-- a monthly audit, procedure steps, on-call weeks, monthly statement, report.

-- 1. Leading the department or keeping its fund can also be given as a role.
create or replace function app.social_org_ids(p_roles text[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct x.org), '{}') from (
    select s.organization_id as org
    from public.social_settings s
    join public.ministry_members mm on mm.ministry_id = s.ministry_id and mm.left_on is null and mm.role = any (p_roles)
    where mm.person_id = any (app.my_person_ids())
    union all
    select s.organization_id from public.social_settings s
    where ('leader' = any (p_roles) and s.organization_id = any (app.permission_org_ids('social.manage')))
       or ('treasurer' = any (p_roles) and s.organization_id = any (app.permission_org_ids('social.treasury')))
  ) x
$$;

-- 2. More about people and requests.
alter table public.social_beneficiaries
  add column sex      text check (sex in ('F', 'M')),
  add column family   text check (family is null or char_length(family) <= 200),
  add column school   text check (school is null or char_length(school) <= 200),
  add column sponsor  text check (sponsor is null or char_length(sponsor) <= 160),
  add column facility text check (facility is null or char_length(facility) <= 200);
alter table public.social_cases
  add column reported_by text check (reported_by is null or char_length(reported_by) <= 160),
  add column details     jsonb not null default '{}' check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 6000),
  add column steps       jsonb not null default '{}' check (jsonb_typeof(steps) = 'object' and pg_column_size(steps) <= 6000);
alter table public.social_stock_moves add column expires_on date;

-- A step of the written procedure, done or reopened by anyone in the team.
create function public.social_tick_step(p_case uuid, p_step integer, p_label text, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.social_cases;
begin
  select * into c from public.social_cases where id = p_case for update;
  if not found or not (c.organization_id = any (app.social_team_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_step not between 0 and 20 or c.status in ('closed', 'refused', 'referred') then raise exception 'this step cannot change' using errcode = '23514'; end if;
  update public.social_cases set steps = case when p_done then steps || jsonb_build_object(p_step::text, jsonb_build_object('by', app.my_name(), 'on', current_date)) else steps - p_step::text end
   where id = c.id;
  perform app.social_event(c.id, case when p_done then 'step_done' else 'step_reopened' end, left(p_label, 200));
end $$;

-- 3. Recurring needs: who they are for, and each due date paid once.
alter table public.social_recurring add column beneficiary_ids uuid[] not null default '{}' check (cardinality(beneficiary_ids) <= 200);
alter table public.social_aids add column due_on date;
create unique index social_aids_due_once on public.social_aids (recurring_id, due_on) where due_on is not null and status not in ('refused', 'cancelled');

drop function public.social_record_disbursement(uuid, uuid, uuid, text, text, numeric, text, text, date, text);
create function public.social_record_disbursement(p_organization_id uuid, p_recurring uuid, p_beneficiary uuid, p_heading text, p_currency text, p_amount numeric,
  p_description text, p_mode text, p_paid_on date, p_receipt text, p_due_on date default null) returns uuid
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
  if app.fin_balance(s.fund_account_id, p_currency) < p_amount then raise exception 'insufficient balance' using errcode = 'P0001'; end if;
  insert into public.social_aids (organization_id, number, recurring_id, due_on, beneficiary_id, kind, heading, currency, amount, description, mode, status,
                                  decided_by, decided_by_name, decided_at, paid_by, paid_by_name, paid_on, receipt)
  values (p_organization_id, app.social_next(p_organization_id, 'AID', 'social_aids'), p_recurring, p_due_on, p_beneficiary, 'cash', p_heading, p_currency, p_amount,
          btrim(p_description), p_mode, 'paid', (select auth.uid()), app.my_name(), now(), (select auth.uid()), app.my_name(), coalesce(p_paid_on, current_date),
          nullif(left(btrim(coalesce(p_receipt, '')), 120), ''))
  returning id into v_id;
  return v_id;
end $$;

-- A leader refuses a disbursement without a case (wrong entry, no agreement): it never reaches the journal.
create function public.social_refuse_payment(p_aid uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.social_aids;
begin
  select * into a from public.social_aids where id = p_aid for update;
  if not found or not (a.organization_id = any (app.social_lead_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status <> 'paid' or a.case_id is not null then raise exception 'this payment cannot be refused' using errcode = '23514'; end if;
  if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  update public.social_aids set status = 'refused', pastor_note = left(btrim(p_note), 600) where id = a.id;
end $$;

-- 4. Registers: the tool's nine categories, with criteria, a review at the end of each period and a monthly audit.
alter table public.social_register_entries drop constraint social_register_entries_register_check;
alter table public.social_register_entries
  add constraint social_register_entries_register_check
    check (register in ('widow', 'orphan', 'prisoner', 'chronic', 'monthly', 'schooling', 'bereavement', 'christmas', 'other')),
  add column criteria         smallint[] not null default '{}',
  add column reviewed_on      date,
  add column reviewed_by_name text;

create table public.social_register_reviews (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  entry_id         uuid not null references public.social_register_entries (id),
  kept             boolean not null,
  next_review_on   date,
  exit_reason      text,
  criteria         smallint[] not null default '{}',
  note             text check (note is null or char_length(note) <= 1000),
  reviewed_by      uuid,
  reviewed_by_name text,
  created_at       timestamptz not null default now()
);
create index social_register_reviews_entry_idx on public.social_register_reviews (entry_id, created_at desc);
create index social_register_reviews_org_idx on public.social_register_reviews (organization_id);

create table public.social_register_audits (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  month            date not null check (extract(day from month) = 1),
  entries          integer not null,
  done_by          uuid,
  done_by_name     text,
  created_at       timestamptz not null default now(),
  unique (organization_id, month)
);

create function public.social_review_register(p_entry uuid, p_keep boolean, p_months integer, p_criteria smallint[], p_reason text, p_note text) returns date
language plpgsql security definer set search_path = '' as $$
declare e public.social_register_entries; v_next date;
begin
  select * into e from public.social_register_entries where id = p_entry for update;
  if not found or not (e.organization_id = any (app.social_desk_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.ended_on is not null then raise exception 'already left' using errcode = '23514'; end if;
  if p_keep then
    if coalesce(cardinality(p_criteria), 0) = 0 then raise exception 'no criterion is met' using errcode = '23514'; end if;
    if p_months is null or p_months not between 1 and 24 then raise exception 'choose a period' using errcode = '23514'; end if;
    v_next := (greatest(coalesce(e.review_on, current_date), current_date) + make_interval(months => p_months))::date;
    update public.social_register_entries set review_on = v_next, criteria = p_criteria, reviewed_on = current_date, reviewed_by_name = app.my_name() where id = e.id;
  else
    update public.social_register_entries set ended_on = greatest(current_date, started_on), exit_reason = p_reason, criteria = coalesce(p_criteria, '{}'), reviewed_on = current_date,
      reviewed_by_name = app.my_name() where id = e.id;
  end if;
  insert into public.social_register_reviews (organization_id, entry_id, kept, next_review_on, exit_reason, criteria, note, reviewed_by, reviewed_by_name)
  values (e.organization_id, e.id, p_keep, v_next, case when not p_keep then p_reason end, coalesce(p_criteria, '{}'), nullif(left(btrim(coalesce(p_note, '')), 1000), ''), (select auth.uid()), app.my_name());
  return v_next;
end $$;

-- The month's audit is signed once everyone whose period ends that month has been reviewed.
create function public.social_audit_registers(p_organization_id uuid, p_month date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_month date := date_trunc('month', p_month)::date; v_n integer;
begin
  if not (p_organization_id = any (app.social_desk_org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_month > current_date then raise exception 'this month has not begun' using errcode = '23514'; end if;
  if exists (select 1 from public.social_register_entries where organization_id = p_organization_id and ended_on is null and review_on < v_month + interval '1 month') then
    raise exception 'review first the people whose period ends' using errcode = '23514';
  end if;
  select count(*) into v_n from public.social_register_entries where organization_id = p_organization_id and ended_on is null;
  insert into public.social_register_audits (organization_id, month, entries, done_by, done_by_name) values (p_organization_id, v_month, v_n, (select auth.uid()), app.my_name());
end $$;

-- 5. On-call person of each week.
create table public.social_oncall (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  week_start       date not null check (extract(isodow from week_start) = 1),
  name             text not null check (char_length(btrim(name)) between 2 and 160),
  phone            text check (phone is null or char_length(phone) <= 40),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, week_start)
);

-- 6. The written parts of the yearly report.
create table public.social_reports (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  year             integer not null check (year between 2020 and 2100),
  texts            jsonb not null default '{}' check (jsonb_typeof(texts) = 'object' and pg_column_size(texts) <= 60000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, year)
);

-- 7. Monthly statement of the fund: the journal, what was counted, two signatures.
create table public.social_statements (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  month            date not null check (extract(day from month) = 1),
  counted_usd      numeric(14, 2) check (counted_usd >= 0),
  counted_cdf      numeric(14, 2) check (counted_cdf >= 0),
  treasurer_by     uuid,
  treasurer_name   text,
  treasurer_at     timestamptz,
  lead_by          uuid,
  lead_name        text,
  lead_at          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, month),
  check (treasurer_by is null or treasurer_by is distinct from lead_by)
);

create function public.social_statement(p_organization_id uuid, p_month date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (select fund_account_id from public.social_settings where organization_id = p_organization_id and p_organization_id = any (app.social_read_org_ids())),
       m as (select date_trunc('month', p_month)::date as a, (date_trunc('month', p_month) + interval '1 month')::date as b),
       e as (select x.*, (select heading from public.social_aids d where d.fin_entry_id = x.id) as heading from public.fin_entries x, s where x.account_id = s.fund_account_id and x.status = 'validated')
  select case when not exists (select 1 from s where fund_account_id is not null) then null else (
    select jsonb_object_agg(c.cur, jsonb_build_object(
      'opening', (select coalesce(sum(case when direction = 'in' then amount else -amount end), 0) from e, m where currency = c.cur and entry_date < m.a),
      'closing', (select coalesce(sum(case when direction = 'in' then amount else -amount end), 0) from e, m where currency = c.cur and entry_date < m.b),
      'in', (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (select coalesce(category, '—') k, sum(amount) v from e, m where currency = c.cur and direction = 'in' and entry_date >= m.a and entry_date < m.b group by 1) t),
      'out', (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from (select coalesce(heading, 'journal') k, sum(amount) v from e, m where currency = c.cur and direction = 'out' and entry_date >= m.a and entry_date < m.b group by 1) t)))
    from (values ('USD'), ('CDF')) c(cur)) end
$$;

create function public.social_sign_statement(p_organization_id uuid, p_month date, p_as text, p_usd numeric, p_cdf numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_month date := date_trunc('month', p_month)::date; r public.social_statements;
begin
  if not (p_organization_id = any (case p_as when 'treasurer' then app.social_org_ids(array['treasurer']) when 'lead' then app.social_lead_org_ids() else '{}'::uuid[] end)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_month > current_date then raise exception 'this month has not begun' using errcode = '23514'; end if;
  insert into public.social_statements (organization_id, month) values (p_organization_id, v_month) on conflict (organization_id, month) do nothing;
  select * into r from public.social_statements where organization_id = p_organization_id and month = v_month for update;
  if p_as = 'treasurer' then
    if r.lead_at is not null then raise exception 'already signed by the leader' using errcode = '23514'; end if;
    update public.social_statements set counted_usd = p_usd, counted_cdf = p_cdf, treasurer_by = (select auth.uid()), treasurer_name = app.my_name(), treasurer_at = now() where id = r.id;
  else
    if r.treasurer_at is null then raise exception 'the treasurer signs first' using errcode = '23514'; end if;
    if r.treasurer_by = (select auth.uid()) then raise exception 'two different people sign' using errcode = '42501'; end if;
    update public.social_statements set lead_by = (select auth.uid()), lead_name = app.my_name(), lead_at = now() where id = r.id;
  end if;
end $$;

-- 8. Triggers, row rules, grants.
do $$ declare t text; begin
  foreach t in array array['social_register_reviews', 'social_register_audits', 'social_oncall', 'social_reports', 'social_statements'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (organization_id = any ((select app.social_read_org_ids())::uuid[]))', t || '_select', t);
  end loop;
  foreach t in array array['social_oncall', 'social_reports', 'social_statements'] loop
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
end $$;
create trigger audit after insert or update or delete on public.social_register_reviews for each row execute function app.audit('note');
create trigger audit after insert or update or delete on public.social_register_audits for each row execute function app.audit();
create trigger audit after insert or update or delete on public.social_oncall for each row execute function app.audit('phone');
create trigger audit after insert or update or delete on public.social_reports for each row execute function app.audit('texts');
create trigger audit after insert or update or delete on public.social_statements for each row execute function app.audit();
create trigger social_register_reviews_append_only before update or delete on public.social_register_reviews for each row execute function app.append_only();
create trigger social_register_audits_append_only before update or delete on public.social_register_audits for each row execute function app.append_only();

create policy social_oncall_insert on public.social_oncall for insert to authenticated with check (organization_id = any ((select app.social_lead_org_ids())::uuid[]));
create policy social_oncall_update on public.social_oncall for update to authenticated
  using (organization_id = any ((select app.social_lead_org_ids())::uuid[])) with check (organization_id = any ((select app.social_lead_org_ids())::uuid[]));
create policy social_oncall_delete on public.social_oncall for delete to authenticated using (organization_id = any ((select app.social_lead_org_ids())::uuid[]));
create policy social_reports_insert on public.social_reports for insert to authenticated with check (organization_id = any ((select app.social_desk_org_ids())::uuid[]));
create policy social_reports_update on public.social_reports for update to authenticated
  using (organization_id = any ((select app.social_desk_org_ids())::uuid[])) with check (organization_id = any ((select app.social_desk_org_ids())::uuid[]));
grant insert, update, delete on public.social_oncall to authenticated;
grant insert, update on public.social_reports to authenticated;

revoke all on function public.social_tick_step(uuid, integer, text, boolean), public.social_record_disbursement(uuid, uuid, uuid, text, text, numeric, text, text, date, text, date),
  public.social_refuse_payment(uuid, text), public.social_review_register(uuid, boolean, integer, smallint[], text, text), public.social_audit_registers(uuid, date),
  public.social_statement(uuid, date), public.social_sign_statement(uuid, date, text, numeric, numeric) from public, anon;
grant execute on function public.social_tick_step(uuid, integer, text, boolean), public.social_record_disbursement(uuid, uuid, uuid, text, text, numeric, text, text, date, text, date),
  public.social_refuse_payment(uuid, text), public.social_review_register(uuid, boolean, integer, smallint[], text, text), public.social_audit_registers(uuid, date),
  public.social_statement(uuid, date), public.social_sign_statement(uuid, date, text, numeric, numeric) to authenticated;
