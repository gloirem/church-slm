-- EYANO Church OS · Division 07 · Finance, core: cash accounts, the journal of
-- entries (income, expenses, transfers, exchanges), exchange rates, recurring
-- costs, the annual budget, special projects and their pledges.
--
-- Modelled on the finance tool Salt and Light Ministries already uses, so its
-- 2026 books can be brought in unchanged (public.fin_import).
--
-- Rules of this file:
--  * an entry is recorded by one person and validated by another;
--  * a validated entry is never edited or deleted: it is corrected by a new entry;
--  * amounts stay in their own currency (USD or CDF); a total in dollars always
--    uses the rate in force on the entry's date;
--  * nobody outside the finance roles reads any of it.

create table public.fin_accounts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  description     text check (description is null or char_length(description) <= 300),
  kind            text not null default 'cash' check (kind in ('cash', 'bank', 'mobile_money', 'project')),
  legacy_id       text,
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, legacy_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index fin_accounts_org_branch_idx on public.fin_accounts (organization_id, branch_id);

create table public.fin_exchange_rates (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  effective_on    date not null,
  cdf_per_usd     numeric(12, 2) not null check (cdf_per_usd > 0 and cdf_per_usd < 1000000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, effective_on)
);

create table public.fin_projects (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  account_id      uuid,
  name            text not null check (char_length(btrim(name)) between 1 and 160),
  category        text check (category is null or char_length(category) <= 80),
  description     text check (description is null or char_length(description) <= 2000),
  target_amount   numeric(14, 2) not null default 0 check (target_amount >= 0),
  currency        text not null default 'USD' check (currency in ('USD', 'CDF')),
  lead_name       text check (lead_name is null or char_length(lead_name) <= 120),
  starts_on       date,
  ends_on         date,
  status          text not null default 'open' check (status in ('open', 'closed')),
  progress        integer not null default 0 check (progress between 0 and 100),
  legacy_id       text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, legacy_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, account_id) references public.fin_accounts (organization_id, id)
);
create index fin_projects_org_branch_idx on public.fin_projects (organization_id, branch_id);
create index fin_projects_account_idx on public.fin_projects (account_id) where account_id is not null;

create table public.fin_pledges (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  project_id      uuid not null,
  person_id       uuid,
  pledger_name    text not null check (char_length(btrim(pledger_name)) between 1 and 160),
  phone           text check (phone is null or char_length(phone) <= 40),
  amount          numeric(14, 2) not null default 0 check (amount >= 0),
  pledged_on      date,
  legacy_id       text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, legacy_id),
  foreign key (organization_id, project_id) references public.fin_projects (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index fin_pledges_project_idx on public.fin_pledges (project_id);
create index fin_pledges_person_idx on public.fin_pledges (person_id) where person_id is not null;

create table public.fin_recurring_items (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  account_id        uuid not null,
  label             text not null check (char_length(btrim(label)) between 1 and 160),
  rubric            text not null default 'fixes' check (rubric in ('fixes', 'dimes', 'dpast', 'social', 'culte', 'logis', 'admin', 'prog', 'constr', 'autres')),
  expense_kind      text not null default 'fixe' check (expense_kind in ('fixe', 'courante')),
  currency          text not null default 'USD' check (currency in ('USD', 'CDF')),
  amount            numeric(14, 2) not null check (amount > 0),
  frequency         text not null default 'mensuel' check (frequency in ('hebdo', 'mensuel', 'trimestriel', 'annuel')),
  starts_on         date not null,
  active            boolean not null default true,
  last_generated_on date,
  legacy_id         text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  unique (organization_id, legacy_id),
  foreign key (organization_id, account_id) references public.fin_accounts (organization_id, id)
);
create index fin_recurring_items_account_idx on public.fin_recurring_items (account_id);

create table public.fin_budget_lines (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  year            integer not null check (year between 2020 and 2100),
  direction       text not null check (direction in ('in', 'out')),
  line_key        text not null check (char_length(line_key) between 1 and 80),
  amount          numeric(14, 2) not null default 0 check (amount >= 0),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, year, direction, line_key)
);

create table public.fin_entries (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid not null,
  account_id        uuid not null,
  entry_date        date not null,
  direction         text not null check (direction in ('in', 'out')),
  currency          text not null check (currency in ('USD', 'CDF')),
  amount            numeric(14, 2) not null check (amount > 0),
  category          text not null check (char_length(btrim(category)) between 1 and 80),
  rubric            text check (rubric is null or rubric in ('fixes', 'dimes', 'dpast', 'social', 'culte', 'logis', 'admin', 'prog', 'constr', 'autres')),
  item_label        text check (item_label is null or char_length(item_label) <= 160),
  note              text check (note is null or char_length(note) <= 600),
  service_label     text check (service_label is null or char_length(service_label) <= 80),
  status            text not null default 'pending' check (status in ('pending', 'validated', 'rejected')),
  entered_by        uuid,
  entered_by_name   text check (entered_by_name is null or char_length(entered_by_name) <= 120),
  validated_by      uuid,
  validated_by_name text check (validated_by_name is null or char_length(validated_by_name) <= 120),
  validated_at      timestamptz,
  reject_reason     text check (reject_reason is null or char_length(reject_reason) <= 300),
  transfer_group    text,
  unjustified       boolean not null default false,
  source            text not null default 'app' check (source in ('app', 'import')),
  project_id        uuid,
  pledge_id         uuid,
  person_id         uuid,
  legacy_id         text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  unique (organization_id, legacy_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, account_id) references public.fin_accounts (organization_id, id),
  foreign key (organization_id, project_id) references public.fin_projects (organization_id, id),
  foreign key (organization_id, pledge_id) references public.fin_pledges (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index fin_entries_org_date_idx on public.fin_entries (organization_id, entry_date desc, id);
create index fin_entries_account_idx on public.fin_entries (account_id, entry_date);
create index fin_entries_status_idx on public.fin_entries (organization_id, status) where status = 'pending';
create index fin_entries_org_branch_idx on public.fin_entries (organization_id, branch_id);
create index fin_entries_project_idx on public.fin_entries (project_id) where project_id is not null;
create index fin_entries_pledge_idx on public.fin_entries (pledge_id) where pledge_id is not null;
create index fin_entries_person_idx on public.fin_entries (person_id) where person_id is not null;

-- ---------------------------------------------------------------------------
-- Rules
-- ---------------------------------------------------------------------------
-- The dollar value of an amount on a date: the latest rate on or before it.
create function app.fin_usd(p_org uuid, p_amount numeric, p_currency text, p_on date) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when p_currency = 'USD' then p_amount
              else p_amount / coalesce(
                (select r.cdf_per_usd from public.fin_exchange_rates r where r.organization_id = p_org and r.effective_on <= p_on order by r.effective_on desc limit 1),
                (select r.cdf_per_usd from public.fin_exchange_rates r where r.organization_id = p_org order by r.effective_on limit 1)) end
$$;
revoke all on function app.fin_usd(uuid, numeric, text, date) from public;

create function app.guard_fin_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_api boolean := current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.fin_import', true), '') <> 'on';
begin
  if tg_op = 'DELETE' then
    if v_api then raise exception 'a journal entry is never deleted' using errcode = '42501'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    select a.branch_id into new.branch_id from public.fin_accounts a where a.id = new.account_id;
    if new.branch_id is null then raise exception 'unknown account' using errcode = '23503'; end if;
    if v_api then
      new.status := 'pending'; new.entered_by := (select auth.uid()); new.source := 'app';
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
      new.validated_by := (select auth.uid()); new.validated_at := now();
    end if;
  end if;
  return new;
end $$;
create trigger fin_entries_guard before insert or update or delete on public.fin_entries
  for each row execute function app.guard_fin_entry();

do $$
declare t text;
begin
  foreach t in array array['fin_accounts', 'fin_exchange_rates', 'fin_projects', 'fin_pledges', 'fin_recurring_items', 'fin_budget_lines', 'fin_entries'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Policies: finance roles only. Reading needs finance.view; recording an entry
-- needs finance.enter; deciding on one needs finance.validate; everything else
-- (accounts, rates, budget, recurring costs, projects, pledges) needs finance.manage.
-- ---------------------------------------------------------------------------
create policy fin_entries_select on public.fin_entries for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.view'))::uuid[]));
create policy fin_entries_insert on public.fin_entries for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.enter'))::uuid[]));
create policy fin_entries_update on public.fin_entries for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.validate'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.validate'))::uuid[]));

create policy fin_accounts_select on public.fin_accounts for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.view'))::uuid[]));
create policy fin_accounts_insert on public.fin_accounts for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.manage'))::uuid[]));
create policy fin_accounts_update on public.fin_accounts for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.manage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.manage'))::uuid[]));

create policy fin_projects_select on public.fin_projects for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.view'))::uuid[]));
create policy fin_projects_insert on public.fin_projects for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.manage'))::uuid[]));
create policy fin_projects_update on public.fin_projects for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.manage'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.manage'))::uuid[]));

create policy fin_pledges_select on public.fin_pledges for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and exists (select 1 from public.fin_projects p where p.id = fin_pledges.project_id));
create policy fin_pledges_insert on public.fin_pledges for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and exists (select 1 from public.fin_projects p where p.id = fin_pledges.project_id and p.branch_id = any ((select app.branch_ids('finance.enter'))::uuid[])));
create policy fin_pledges_update on public.fin_pledges for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.fin_projects p where p.id = fin_pledges.project_id and p.branch_id = any ((select app.branch_ids('finance.manage'))::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[]));

create policy fin_recurring_items_select on public.fin_recurring_items for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and exists (select 1 from public.fin_accounts a where a.id = fin_recurring_items.account_id));
create policy fin_recurring_items_insert on public.fin_recurring_items for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));
create policy fin_recurring_items_update on public.fin_recurring_items for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));

create policy fin_exchange_rates_select on public.fin_exchange_rates for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.view'))::uuid[]));
create policy fin_exchange_rates_insert on public.fin_exchange_rates for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));
create policy fin_exchange_rates_update on public.fin_exchange_rates for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));

create policy fin_budget_lines_select on public.fin_budget_lines for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.view'))::uuid[]));
create policy fin_budget_lines_insert on public.fin_budget_lines for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));
create policy fin_budget_lines_update on public.fin_budget_lines for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));

-- ---------------------------------------------------------------------------
-- One call for the finance dashboard
-- ---------------------------------------------------------------------------
-- Income and expenses leave out movements between the church's own accounts
-- (transfers, exchanges) and opening balances. Dollar totals convert francs at
-- the rate of each entry's date. Only validated entries count.
create function public.fin_dashboard(p_organization_id uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as (select unnest(app.branch_ids('finance.view')) as id where app.is_active() and p_organization_id = any (app.org_ids())),
       e as (select x.*, app.fin_usd(x.organization_id, x.amount, x.currency, x.entry_date) as usd,
                    (x.transfer_group is null and x.category not in ('Solde d''ouverture', 'Change entrant', 'Change sortant', 'Transfert entrant', 'Transfert sortant')) as real
             from public.fin_entries x
             where x.organization_id = p_organization_id and x.status = 'validated' and x.branch_id in (select id from scope)),
       p as (select * from e where real and entry_date between p_from and p_to),
       months as (select (date_trunc('month', p_to) - (n || ' months')::interval)::date as m from generate_series(11, 0, -1) n)
  select jsonb_build_object(
    'allowed', exists (select 1 from scope),
    'income_usd', (select coalesce(round(sum(usd), 2), 0) from p where direction = 'in'),
    'expense_usd', (select coalesce(round(sum(usd), 2), 0) from p where direction = 'out'),
    'entries', (select count(*) from p),
    'pending', (select count(*) from public.fin_entries x where x.organization_id = p_organization_id and x.status = 'pending' and x.branch_id in (select id from scope)),
    'unjustified_usd', (select coalesce(round(sum(usd), 2), 0) from p where unjustified),
    'cash_usd', (select coalesce(round(sum(case when direction = 'in' then usd else -usd end), 2), 0) from e where entry_date <= p_to),
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'kind', a.kind,
                   'usd', (select coalesce(sum(case when direction = 'in' then amount else -amount end), 0) from e where e.account_id = a.id and e.currency = 'USD' and e.entry_date <= p_to),
                   'cdf', (select coalesce(sum(case when direction = 'in' then amount else -amount end), 0) from e where e.account_id = a.id and e.currency = 'CDF' and e.entry_date <= p_to)) order by a.created_at), '[]'::jsonb)
                 from public.fin_accounts a where a.organization_id = p_organization_id and a.archived_at is null and a.branch_id in (select id from scope)),
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(m.m, 'YYYY-MM'),
                   'income', (select coalesce(round(sum(usd)), 0) from e where real and direction = 'in' and date_trunc('month', entry_date) = m.m),
                   'expense', (select coalesce(round(sum(usd)), 0) from e where real and direction = 'out' and date_trunc('month', entry_date) = m.m)) order by m.m) from months m),
    'income_by_category', (select coalesce(jsonb_agg(jsonb_build_object('label', c.category, 'usd', c.total) order by c.total desc), '[]'::jsonb)
                           from (select category, round(sum(usd)) as total from p where direction = 'in' group by category) c),
    'expense_by_rubric', (select coalesce(jsonb_agg(jsonb_build_object('label', c.rubric, 'usd', c.total) order by c.total desc), '[]'::jsonb)
                          from (select coalesce(rubric, 'autres') as rubric, round(sum(usd)) as total from p where direction = 'out' group by 1) c),
    'budget', (select coalesce(jsonb_agg(jsonb_build_object('direction', b.direction, 'key', b.line_key, 'amount', b.amount) order by b.direction, b.amount desc), '[]'::jsonb)
               from public.fin_budget_lines b where b.organization_id = p_organization_id and b.year = extract(year from p_to)::int and exists (select 1 from scope)),
    'projects', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name, 'target', q.target_amount, 'currency', q.currency, 'progress', q.progress, 'status', q.status,
                   'pledged', (select coalesce(sum(g.amount), 0) from public.fin_pledges g where g.project_id = q.id),
                   'collected_usd', (select coalesce(round(sum(usd), 2), 0) from e where e.project_id = q.id and e.direction = 'in')) order by q.created_at), '[]'::jsonb)
                 from public.fin_projects q where q.organization_id = p_organization_id and q.branch_id in (select id from scope)),
    'recent', (select coalesce(jsonb_agg(r order by r.entry_date desc, r.created_at desc), '[]'::jsonb)
               from (select x.id, x.entry_date, x.direction, x.currency, x.amount, x.category, x.note, x.created_at from p x order by x.entry_date desc, x.created_at desc limit 8) r)
  )
$$;

-- ---------------------------------------------------------------------------
-- Bringing in the books kept in the earlier finance tool
-- ---------------------------------------------------------------------------
-- p_state is that tool's saved state. Records already brought in (same id) are
-- skipped, so the import can be run again safely. Returns what was added.
create function public.fin_import(p_organization_id uuid, p_state jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_branch uuid; v_n jsonb := '{}'::jsonb; v_count integer;
begin
  if not app.is_active() or not (p_organization_id = any (app.permission_org_ids('finance.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_state -> 'tx') is distinct from 'array' or jsonb_typeof(p_state -> 'caisses') is distinct from 'array' then
    raise exception 'this file is not a finance export' using errcode = '22023';
  end if;
  select b.id into v_branch from public.branches b where b.organization_id = p_organization_id order by b.is_headquarters desc, b.created_at limit 1;
  -- The books arrive as they were kept: already validated, under the names recorded at the time.
  perform set_config('app.fin_import', 'on', true);

  insert into public.fin_accounts (organization_id, branch_id, name, description, kind, legacy_id)
  select p_organization_id, v_branch, left(c ->> 'nom', 120), left(c ->> 'desc', 300),
         case when c ? 'projetId' then 'project' when c ->> 'id' = 'bank' then 'bank' else 'cash' end, c ->> 'id'
  from jsonb_array_elements(p_state -> 'caisses') c
  on conflict (organization_id, legacy_id) do nothing;
  get diagnostics v_count = row_count; v_n := v_n || jsonb_build_object('accounts', v_count);

  insert into public.fin_exchange_rates (organization_id, effective_on, cdf_per_usd)
  select p_organization_id, (r ->> 'date')::date, (r ->> 'taux')::numeric from jsonb_array_elements(coalesce(p_state -> 'tauxHist', '[]'::jsonb)) r
  on conflict (organization_id, effective_on) do nothing;
  get diagnostics v_count = row_count; v_n := v_n || jsonb_build_object('rates', v_count);
  if not exists (select 1 from public.fin_exchange_rates r where r.organization_id = p_organization_id) and (p_state ->> 'taux') is not null then
    insert into public.fin_exchange_rates (organization_id, effective_on, cdf_per_usd) values (p_organization_id, date '2026-01-01', (p_state ->> 'taux')::numeric);
  end if;

  insert into public.fin_projects (organization_id, branch_id, account_id, name, category, description, target_amount, currency, lead_name, starts_on, ends_on, status, progress, legacy_id)
  select p_organization_id, v_branch, a.id, left(q ->> 'nom', 160), left(q ->> 'cat', 80), left(q ->> 'desc', 2000), coalesce((q ->> 'montant')::numeric, 0),
         case when q ->> 'devise' = 'CDF' then 'CDF' else 'USD' end, left(q ->> 'resp', 120), nullif(q ->> 'debut', '')::date, nullif(q ->> 'fin', '')::date,
         case when q ->> 'statut' = 'cloture' then 'closed' else 'open' end, least(100, greatest(0, coalesce((q ->> 'avancement')::numeric, 0)))::integer, q ->> 'id'
  from jsonb_array_elements(coalesce(p_state -> 'projets', '[]'::jsonb)) q
  left join public.fin_accounts a on a.organization_id = p_organization_id and a.legacy_id = q ->> 'caisseId'
  on conflict (organization_id, legacy_id) do nothing;
  get diagnostics v_count = row_count; v_n := v_n || jsonb_build_object('projects', v_count);

  insert into public.fin_pledges (organization_id, project_id, pledger_name, phone, amount, pledged_on, legacy_id)
  select p_organization_id, q.id, left(coalesce(nullif(btrim(s ->> 'nom'), ''), '—'), 160), left(nullif(s ->> 'tel', ''), 40), coalesce((s ->> 'montant')::numeric, 0), nullif(s ->> 'date', '')::date, s ->> 'id'
  from jsonb_array_elements(coalesce(p_state -> 'subs', '[]'::jsonb)) s
  join public.fin_projects q on q.organization_id = p_organization_id and q.legacy_id = s ->> 'projetId'
  on conflict (organization_id, legacy_id) do nothing;
  get diagnostics v_count = row_count; v_n := v_n || jsonb_build_object('pledges', v_count);

  insert into public.fin_recurring_items (organization_id, account_id, label, rubric, expense_kind, currency, amount, frequency, starts_on, active, last_generated_on, legacy_id)
  select p_organization_id, a.id, left(i ->> 'label', 160), i ->> 'rub', case when i ->> 'type' = 'courante' then 'courante' else 'fixe' end,
         case when i ->> 'devise' = 'CDF' then 'CDF' else 'USD' end, (i ->> 'montant')::numeric, coalesce(nullif(i ->> 'freq', ''), 'mensuel'),
         (i ->> 'debut')::date, coalesce((i ->> 'actif')::boolean, true), nullif(i ->> 'lastGen', '')::date, i ->> 'id'
  from jsonb_array_elements(coalesce(p_state -> 'items', '[]'::jsonb)) i
  join public.fin_accounts a on a.organization_id = p_organization_id and a.legacy_id = i ->> 'caisseId'
  where (i ->> 'montant')::numeric > 0
  on conflict (organization_id, legacy_id) do nothing;
  get diagnostics v_count = row_count; v_n := v_n || jsonb_build_object('recurring', v_count);

  insert into public.fin_budget_lines (organization_id, year, direction, line_key, amount)
  select p_organization_id, y.key::integer, split_part(l.key, '|', 1), split_part(l.key, '|', 2), (l.value #>> '{}')::numeric
  from jsonb_each(coalesce(p_state -> 'budget', '{}'::jsonb)) y, jsonb_each(y.value) l
  where y.key ~ '^[0-9]{4}$' and split_part(l.key, '|', 1) in ('in', 'out') and jsonb_typeof(l.value) = 'number'
  on conflict (organization_id, year, direction, line_key) do nothing;
  get diagnostics v_count = row_count; v_n := v_n || jsonb_build_object('budget_lines', v_count);

  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, rubric, item_label, note, status,
                                  entered_by_name, validated_by_name, validated_at, transfer_group, unjustified, source, project_id, pledge_id, legacy_id)
  select p_organization_id, a.branch_id, a.id, (t ->> 'date')::date, t ->> 'type', t ->> 'devise', (t ->> 'montant')::numeric, left(t ->> 'cat', 80),
         case when t ->> 'rub' in ('fixes', 'dimes', 'dpast', 'social', 'culte', 'logis', 'admin', 'prog', 'constr', 'autres') then t ->> 'rub' end,
         left(nullif(t ->> 'poste', ''), 160), left(nullif(t ->> 'note', ''), 600),
         case t ->> 'statut' when 'valide' then 'validated' when 'rejete' then 'rejected' else 'pending' end,
         left(t ->> 'par', 120), left(t ->> 'valPar', 120), case when t ->> 'statut' = 'valide' then now() end,
         nullif(t ->> 'xfer', ''), coalesce((t ->> 'nj')::boolean, false), 'import', q.id, g.id, t ->> 'id'
  from jsonb_array_elements(p_state -> 'tx') t
  join public.fin_accounts a on a.organization_id = p_organization_id and a.legacy_id = t ->> 'caisseId'
  left join public.fin_projects q on q.organization_id = p_organization_id and q.legacy_id = t ->> 'projetId'
  left join public.fin_pledges g on g.organization_id = p_organization_id and g.legacy_id = t ->> 'subId'
  where t ->> 'type' in ('in', 'out') and t ->> 'devise' in ('USD', 'CDF') and (t ->> 'montant')::numeric > 0
  on conflict (organization_id, legacy_id) do nothing;
  get diagnostics v_count = row_count; v_n := v_n || jsonb_build_object('entries', v_count, 'entries_in_file', jsonb_array_length(p_state -> 'tx'));
  perform set_config('app.fin_import', '', true);
  return v_n;
end $$;

revoke all on function public.fin_dashboard(uuid, date, date), public.fin_import(uuid, jsonb) from public, anon;
grant execute on function public.fin_dashboard(uuid, date, date), public.fin_import(uuid, jsonb) to authenticated;
