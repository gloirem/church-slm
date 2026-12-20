-- EYANO Church OS · Division 07, control: monthly closing, cash counts, and
-- the reports (budget against actual, projects and pledges, top expenses,
-- expenses without justification). A closed month takes no new entry.

create table public.fin_closings (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  month            date not null check (extract(day from month) = 1),
  status           text not null default 'closed' check (status in ('closed', 'reopened')),
  closed_by        uuid,
  closed_by_name   text,
  closed_at        timestamptz not null default now(),
  reopened_by      uuid,
  reopened_by_name text,
  reopened_at      timestamptz,
  reopen_reason    text check (reopen_reason is null or char_length(reopen_reason) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, month)
);

create table public.fin_counts (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid not null,
  account_id        uuid not null,
  counted_on        date not null,
  currency          text not null check (currency in ('USD', 'CDF')),
  counted           numeric(14, 2) not null check (counted >= 0),
  expected          numeric(14, 2) not null,
  witness           text check (witness is null or char_length(witness) <= 120),
  note              text check (note is null or char_length(note) <= 300),
  status            text not null default 'pending' check (status in ('pending', 'validated', 'rejected')),
  counted_by        uuid,
  counted_by_name   text,
  validated_by      uuid,
  validated_by_name text,
  validated_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, account_id) references public.fin_accounts (organization_id, id)
);
create index fin_counts_org_date_idx on public.fin_counts (organization_id, counted_on desc);

do $$
declare t text;
begin
  foreach t in array array['fin_closings', 'fin_counts'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy fin_closings_select on public.fin_closings for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.view'))::uuid[]));
create policy fin_counts_select on public.fin_counts for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.view'))::uuid[]));

create function app.fin_month_closed(p_org uuid, p_on date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fin_closings c where c.organization_id = p_org and c.month = date_trunc('month', p_on)::date and c.status = 'closed')
$$;
revoke all on function app.fin_month_closed(uuid, date) from public;

-- The entry guard, third and last form: a closed month takes no new entry and
-- no decision, whoever asks.
create or replace function app.guard_fin_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_caller boolean := current_setting('role', true) in ('authenticated', 'anon');
  v_api boolean := current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.fin_import', true), '') <> 'on';
begin
  if tg_op = 'DELETE' then
    if v_api then raise exception 'a journal entry is never deleted' using errcode = '42501'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    select a.branch_id into new.branch_id from public.fin_accounts a where a.id = new.account_id;
    if new.branch_id is null then raise exception 'unknown account' using errcode = '23503'; end if;
    if v_caller and app.fin_month_closed(new.organization_id, new.entry_date) then
      raise exception 'month closed' using errcode = 'P0001';
    end if;
    if v_api then
      new.status := 'pending'; new.entered_by := (select auth.uid()); new.entered_by_name := app.my_name(); new.source := 'app';
      new.validated_by := null; new.validated_by_name := null; new.validated_at := null; new.reject_reason := null;
      if new.entry_date > current_date + 1 then raise exception 'an entry cannot be dated in the future' using errcode = '23514'; end if;
    end if;
    return new;
  end if;
  if old.status = 'validated' and v_api then
    raise exception 'a validated entry is not changed: record a correcting entry' using errcode = '42501';
  end if;
  if v_api then
    if (to_jsonb(new) - array['status', 'validated_by', 'validated_by_name', 'validated_at', 'reject_reason', 'updated_at', 'updated_by'])
       <> (to_jsonb(old) - array['status', 'validated_by', 'validated_by_name', 'validated_at', 'reject_reason', 'updated_at', 'updated_by']) then
      raise exception 'only the decision on an entry can change' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if old.entered_by = (select auth.uid()) then
        raise exception 'an entry is validated by another person than the one who recorded it' using errcode = '42501';
      end if;
      if new.status = 'validated' and app.fin_month_closed(new.organization_id, new.entry_date) then
        raise exception 'month closed' using errcode = 'P0001';
      end if;
      new.validated_by := (select auth.uid()); new.validated_by_name := app.my_name(); new.validated_at := now();
    end if;
  end if;
  return new;
end $$;

-- Closing needs every entry of the month decided. Reopening is the council's.
create function public.fin_close_month(p_organization_id uuid, p_month date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_month date := date_trunc('month', p_month)::date; v_id uuid;
begin
  if not (p_organization_id = any (app.permission_org_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_month + interval '1 month' > current_date then raise exception 'this month is not over yet' using errcode = '23514'; end if;
  if exists (select 1 from public.fin_entries e where e.organization_id = p_organization_id and e.status = 'pending'
                                                  and e.entry_date >= v_month and e.entry_date < v_month + interval '1 month') then
    raise exception 'entries still wait for validation' using errcode = 'P0002';
  end if;
  insert into public.fin_closings (organization_id, month, status, closed_by, closed_by_name, closed_at)
  values (p_organization_id, v_month, 'closed', (select auth.uid()), app.my_name(), now())
  on conflict (organization_id, month) do update set status = 'closed', closed_by = excluded.closed_by, closed_by_name = excluded.closed_by_name, closed_at = now(),
                                                     reopened_by = null, reopened_by_name = null, reopened_at = null, reopen_reason = null
  where public.fin_closings.status = 'reopened'
  returning id into v_id;
  if v_id is null then raise exception 'this month is already closed' using errcode = '23514'; end if;
  return v_id;
end $$;

create function public.fin_reopen_month(p_organization_id uuid, p_month date, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not (p_organization_id = any (app.permission_org_ids('finance.authorize'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_reason is null then raise exception 'reopening needs a reason' using errcode = '23514'; end if;
  update public.fin_closings set status = 'reopened', reopened_by = (select auth.uid()), reopened_by_name = app.my_name(), reopened_at = now(), reopen_reason = v_reason
  where organization_id = p_organization_id and month = date_trunc('month', p_month)::date and status = 'closed' returning id into v_id;
  if v_id is null then raise exception 'this month is not closed' using errcode = '23514'; end if;
  return v_id;
end $$;

-- Cash count: what is in the box against what the journal says, on a date.
create function public.fin_record_count(p_account uuid, p_on date, p_currency text, p_counted numeric, p_witness text, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.fin_accounts; v_id uuid; v_expected numeric;
begin
  select * into a from public.fin_accounts where id = p_account and archived_at is null;
  if not found or not (a.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_on > current_date then raise exception 'a count cannot be dated in the future' using errcode = '23514'; end if;
  if nullif(btrim(coalesce(p_witness, '')), '') is null then raise exception 'a count needs a witness' using errcode = '23514'; end if;
  select coalesce(sum(case when e.direction = 'in' then e.amount else -e.amount end), 0) into v_expected
  from public.fin_entries e where e.account_id = a.id and e.currency = p_currency and e.status = 'validated' and e.entry_date <= p_on;
  insert into public.fin_counts (organization_id, branch_id, account_id, counted_on, currency, counted, expected, witness, note, counted_by, counted_by_name)
  values (a.organization_id, a.branch_id, a.id, p_on, p_currency, round(p_counted, 2), v_expected, btrim(p_witness), nullif(btrim(coalesce(p_note, '')), ''), (select auth.uid()), app.my_name())
  returning id into v_id;
  return v_id;
end $$;

create function public.fin_decide_count(p_count uuid, p_decision text)
returns text language plpgsql security definer set search_path = '' as $$
declare c public.fin_counts;
begin
  select * into c from public.fin_counts where id = p_count for update;
  if not found or not (c.branch_id = any (app.branch_ids('finance.validate'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status <> 'pending' or p_decision not in ('validated', 'rejected') then raise exception 'this count is already decided' using errcode = '23514'; end if;
  if c.counted_by = (select auth.uid()) then raise exception 'a count is checked by another person than the one who counted' using errcode = '42501'; end if;
  update public.fin_counts set status = p_decision, validated_by = (select auth.uid()), validated_by_name = app.my_name(), validated_at = now() where id = c.id;
  return p_decision;
end $$;

-- ---------------------------------------------------------------------------
-- Reports, one call each. Only validated entries; movements between the
-- church's own accounts and opening balances are left out; francs are
-- converted at the rate of each entry's date.
-- ---------------------------------------------------------------------------
create function app.fin_rate(p_org uuid, p_on date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select r.cdf_per_usd from public.fin_exchange_rates r where r.organization_id = p_org and r.effective_on <= p_on order by r.effective_on desc limit 1),
                  (select r.cdf_per_usd from public.fin_exchange_rates r where r.organization_id = p_org order by r.effective_on limit 1))
$$;
revoke all on function app.fin_rate(uuid, date) from public;

create function public.fin_report(p_organization_id uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as (select unnest(app.branch_ids('finance.view')) as id where app.is_active() and p_organization_id = any (app.org_ids())),
       e as (select x.id, x.entry_date, x.direction, x.currency, x.amount, x.category, x.rubric, x.note, x.unjustified, x.account_id,
                    app.fin_usd(x.organization_id, x.amount, x.currency, x.entry_date) as usd
             from public.fin_entries x
             where x.organization_id = p_organization_id and x.status = 'validated' and x.branch_id in (select id from scope)
               and x.entry_date between p_from and p_to and x.transfer_group is null
               and x.category not in ('Solde d''ouverture', 'Change entrant', 'Change sortant', 'Transfert entrant', 'Transfert sortant'))
  select jsonb_build_object(
    'allowed', exists (select 1 from scope),
    'months', (select coalesce(jsonb_agg(jsonb_build_object('month', m.month, 'income', m.income, 'expense', m.expense) order by m.month), '[]'::jsonb)
               from (select to_char(entry_date, 'YYYY-MM') as month, round(coalesce(sum(usd) filter (where direction = 'in'), 0), 2) as income,
                            round(coalesce(sum(usd) filter (where direction = 'out'), 0), 2) as expense from e group by 1) m),
    'top_expenses', (select coalesce(jsonb_agg(t order by t.usd desc), '[]'::jsonb)
                     from (select entry_date, category, rubric, note, currency, amount, round(usd, 2) as usd from e where direction = 'out' order by usd desc limit 10) t),
    'unjustified_count', (select count(*) from e where direction = 'out' and unjustified),
    'unjustified', (select coalesce(jsonb_agg(t order by t.entry_date desc), '[]'::jsonb)
                    from (select entry_date, category, rubric, note, currency, amount, round(usd, 2) as usd from e where direction = 'out' and unjustified order by usd desc limit 50) t),
    'by_account', (select coalesce(jsonb_agg(jsonb_build_object('name', a.name, 'income', t.income, 'expense', t.expense) order by a.created_at), '[]'::jsonb)
                   from (select account_id, round(coalesce(sum(usd) filter (where direction = 'in'), 0), 2) as income,
                                round(coalesce(sum(usd) filter (where direction = 'out'), 0), 2) as expense from e group by 1) t
                   join public.fin_accounts a on a.id = t.account_id)
  )
$$;

create function public.fin_budget_report(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as (select unnest(app.branch_ids('finance.view')) as id where app.is_active() and p_organization_id = any (app.org_ids())),
       e as (select x.direction, x.category, x.rubric, app.fin_usd(x.organization_id, x.amount, x.currency, x.entry_date) as usd
             from public.fin_entries x
             where x.organization_id = p_organization_id and x.status = 'validated' and x.branch_id in (select id from scope)
               and x.entry_date >= make_date(p_year, 1, 1) and x.entry_date <= make_date(p_year, 12, 31) and x.transfer_group is null
               and x.category not in ('Solde d''ouverture', 'Change entrant', 'Change sortant', 'Transfert entrant', 'Transfert sortant'))
  select jsonb_build_object(
    'allowed', exists (select 1 from scope),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('direction', b.direction, 'key', b.line_key, 'amount', b.amount)), '[]'::jsonb)
              from public.fin_budget_lines b where b.organization_id = p_organization_id and b.year = p_year and exists (select 1 from scope)),
    'income', (select coalesce(jsonb_agg(jsonb_build_object('key', t.category, 'usd', t.usd)), '[]'::jsonb)
               from (select category, round(sum(usd), 2) as usd from e where direction = 'in' group by 1) t),
    'expense', (select coalesce(jsonb_agg(jsonb_build_object('key', t.rubric, 'usd', t.usd)), '[]'::jsonb)
                from (select coalesce(rubric, 'none') as rubric, round(sum(usd), 2) as usd from e where direction = 'out' group by 1) t),
    'rate', app.fin_rate(p_organization_id, current_date)
  )
$$;

-- Projects with their pledges; amounts received are shown in the project's own currency.
create function public.fin_projects_report(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as (select unnest(app.branch_ids('finance.view')) as id where app.is_active() and p_organization_id = any (app.org_ids())),
       e as (select x.project_id, x.pledge_id, x.status, x.currency, x.amount, x.entry_date
             from public.fin_entries x
             where x.organization_id = p_organization_id and x.project_id is not null and x.direction = 'in' and x.status <> 'rejected' and x.branch_id in (select id from scope)),
       v as (select e.*, q.currency as project_currency,
                    case when e.currency = q.currency then e.amount
                         when q.currency = 'USD' then e.amount / app.fin_rate(p_organization_id, e.entry_date)
                         else e.amount * app.fin_rate(p_organization_id, e.entry_date) end as value
             from e join public.fin_projects q on q.id = e.project_id)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'name', q.name, 'category', q.category, 'description', q.description, 'target', q.target_amount, 'currency', q.currency, 'lead_name', q.lead_name,
      'starts_on', q.starts_on, 'ends_on', q.ends_on, 'status', q.status, 'progress', q.progress, 'account_id', q.account_id,
      'collected', (select coalesce(round(sum(v.value), 2), 0) from v where v.project_id = q.id and v.status = 'validated'),
      'pending', (select count(*) from v where v.project_id = q.id and v.status = 'pending'),
      'pledges', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.pledger_name, 'phone', g.phone, 'amount', g.amount, 'pledged_on', g.pledged_on,
                         'paid', (select coalesce(round(sum(v.value), 2), 0) from v where v.pledge_id = g.id and v.status = 'validated')) order by g.pledger_name), '[]'::jsonb)
                  from public.fin_pledges g where g.project_id = q.id)
    ) order by q.status, q.created_at), '[]'::jsonb)
  from public.fin_projects q where q.organization_id = p_organization_id and q.branch_id in (select id from scope)
$$;

revoke all on function public.fin_close_month(uuid, date), public.fin_reopen_month(uuid, date, text), public.fin_record_count(uuid, date, text, numeric, text, text),
  public.fin_decide_count(uuid, text), public.fin_report(uuid, date, date), public.fin_budget_report(uuid, integer), public.fin_projects_report(uuid) from public, anon;
grant execute on function public.fin_close_month(uuid, date), public.fin_reopen_month(uuid, date, text), public.fin_record_count(uuid, date, text, numeric, text, text),
  public.fin_decide_count(uuid, text), public.fin_report(uuid, date, date), public.fin_budget_report(uuid, integer), public.fin_projects_report(uuid) to authenticated;
