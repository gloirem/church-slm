-- EYANO Church OS · Division 07, what the church's earlier finance tool lacked:
-- giving recorded per member with numbered receipts, payment references
-- (mobile money, bank), reconciliation of an account against its statement,
-- and figures per local church.
-- Rule (doc 06): giving records are seen only by the finance roles and the
-- giver; everybody else sees totals. A gift keeps its own currency.

alter table public.fin_entries
  add column payment_method    text check (payment_method is null or payment_method in ('cash', 'mobile_money', 'bank', 'other')),
  add column payment_provider  text check (payment_provider is null or payment_provider in ('mpesa', 'airtel_money', 'orange_money', 'afrimoney', 'bank', 'other')),
  add column payment_reference text check (payment_reference is null or char_length(btrim(payment_reference)) between 3 and 80),
  add column receipt_number    text,
  add constraint fin_entries_mobile_money_reference check (payment_method is distinct from 'mobile_money' or (payment_provider is not null and payment_reference is not null)),
  add constraint fin_entries_giver_on_income check (person_id is null or direction = 'in'),
  add constraint fin_entries_receipt_unique unique (organization_id, receipt_number);
-- The same mobile money or bank reference cannot be recorded twice (a rejected entry frees it).
create unique index fin_entries_payment_reference_idx on public.fin_entries (organization_id, payment_provider, lower(payment_reference))
  where payment_reference is not null and status <> 'rejected';
create index fin_entries_giver_idx on public.fin_entries (organization_id, person_id, entry_date) where person_id is not null;

-- A receipt number is given to a validated gift from a known giver, once,
-- in the year of the gift: RC-2027-00001. Nobody types it.
create function app.assign_receipt() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_year text; v_seq integer;
begin
  if tg_op = 'UPDATE' and old.receipt_number is not null then
    new.receipt_number := old.receipt_number;
    return new;
  end if;
  new.receipt_number := null;
  if new.status = 'validated' and new.person_id is not null and new.direction = 'in' then
    v_year := to_char(new.entry_date, 'YYYY');
    perform pg_advisory_xact_lock(hashtext('fin_receipt:' || new.organization_id::text || ':' || v_year));
    select coalesce(max(substring(e.receipt_number from '[0-9]+$')::integer), 0) + 1 into v_seq
    from public.fin_entries e where e.organization_id = new.organization_id and e.receipt_number like 'RC-' || v_year || '-%';
    new.receipt_number := 'RC-' || v_year || '-' || lpad(v_seq::text, 5, '0');
  end if;
  return new;
end $$;
-- Named so that it runs after fin_entries_guard and before zz_stamp.
create trigger fin_entries_receipt before insert or update on public.fin_entries
  for each row execute function app.assign_receipt();

-- Named gifts: finance.giving only. Other finance roles keep the totals.
drop policy fin_entries_select on public.fin_entries;
create policy fin_entries_select on public.fin_entries for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.view'))::uuid[])
         and (person_id is null or branch_id = any ((select app.branch_ids('finance.giving'))::uuid[])));
drop policy fin_entries_insert on public.fin_entries;
create policy fin_entries_insert on public.fin_entries for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.enter'))::uuid[])
              and (person_id is null or branch_id = any ((select app.branch_ids('finance.giving'))::uuid[])));
drop policy fin_entries_update on public.fin_entries;
create policy fin_entries_update on public.fin_entries for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.validate'))::uuid[])
         and (person_id is null or branch_id = any ((select app.branch_ids('finance.giving'))::uuid[])))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.validate'))::uuid[]));

-- ---------------------------------------------------------------------------
-- Givers: finding a person, a giver's statement, one receipt
-- ---------------------------------------------------------------------------
create function public.fin_find_givers(p_organization_id uuid, p_query text)
returns table (id uuid, first_name text, last_name text, other_names text, member_number text, branch_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.other_names, nullif(m.member_number, ''), b.name
  from public.persons p
  join public.branches b on b.id = p.primary_branch_id
  left join public.members m on m.person_id = p.id
  where p.organization_id = p_organization_id and p.archived_at is null
    and p_organization_id = any (app.permission_org_ids('finance.giving'))
    and char_length(btrim(coalesce(p_query, ''))) >= 2
    and (concat_ws(' ', p.first_name, p.other_names, p.last_name) ilike '%' || btrim(p_query) || '%' or m.member_number ilike btrim(p_query) || '%')
  order by p.last_name, p.first_name
  limit 20
$$;

-- What one giver gave in a year, for the finance roles or for the giver.
create function public.fin_giving_statement(p_person uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with who as (
    select p.id, p.organization_id, p.first_name, p.last_name, p.other_names, nullif(m.member_number, '') as member_number
    from public.persons p left join public.members m on m.person_id = p.id
    where p.id = p_person
      and (p.id = any (app.my_person_ids()) or p.organization_id = any (app.permission_org_ids('finance.giving')))
  ),
  g as (
    select e.id, e.entry_date, e.category, e.currency, e.amount, e.status, e.receipt_number, e.payment_method, e.payment_provider, e.payment_reference
    from public.fin_entries e join who on e.person_id = who.id and e.organization_id = who.organization_id
    where e.direction = 'in' and e.status <> 'rejected' and e.entry_date >= make_date(p_year, 1, 1) and e.entry_date <= make_date(p_year, 12, 31)
      and (who.id = any (app.my_person_ids()) and e.status = 'validated' or e.branch_id = any (app.branch_ids('finance.giving')))
  )
  select case when not exists (select 1 from who) then null else jsonb_build_object(
    'person', (select to_jsonb(who) - 'organization_id' from who),
    'year', p_year,
    'gifts', (select coalesce(jsonb_agg(to_jsonb(g) order by g.entry_date desc, g.receipt_number desc), '[]'::jsonb) from g),
    'totals', (select coalesce(jsonb_agg(jsonb_build_object('currency', t.currency, 'amount', t.amount)), '[]'::jsonb)
               from (select currency, sum(amount) as amount from g where status = 'validated' group by currency order by currency) t)
  ) end
$$;

-- One receipt, for the finance roles or for the giver. Validated gifts only.
create function public.fin_receipt(p_entry uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'receipt_number', e.receipt_number, 'entry_date', e.entry_date, 'category', e.category, 'currency', e.currency, 'amount', e.amount,
    'payment_method', e.payment_method, 'payment_provider', e.payment_provider, 'payment_reference', e.payment_reference,
    'validated_by_name', e.validated_by_name, 'validated_at', e.validated_at, 'account', a.name,
    'person', jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'other_names', p.other_names, 'member_number', nullif(m.member_number, '')))
  from public.fin_entries e
  join public.persons p on p.id = e.person_id
  join public.fin_accounts a on a.id = e.account_id
  left join public.members m on m.person_id = p.id
  where e.id = p_entry and e.status = 'validated' and e.receipt_number is not null
    and (e.person_id = any (app.my_person_ids()) or e.branch_id = any (app.branch_ids('finance.giving')))
$$;

-- The latest named gifts, with the giver's name, for the finance roles who may see them.
create function public.fin_recent_gifts(p_organization_id uuid)
returns table (id uuid, entry_date date, category text, currency text, amount numeric, status text, receipt_number text, person_id uuid, giver text,
               payment_method text, payment_provider text, payment_reference text, entered_by uuid, entered_by_name text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.entry_date, e.category, e.currency, e.amount, e.status, e.receipt_number, e.person_id, concat_ws(' ', p.first_name, p.other_names, p.last_name),
         e.payment_method, e.payment_provider, e.payment_reference, e.entered_by, e.entered_by_name
  from public.fin_entries e join public.persons p on p.id = e.person_id
  where e.organization_id = p_organization_id and e.branch_id = any (app.branch_ids('finance.giving'))
  order by (e.status = 'pending') desc, e.entry_date desc, e.created_at desc
  limit 30
$$;

-- ---------------------------------------------------------------------------
-- Reconciliation of an account against its statement (bank, mobile money or cash book)
-- ---------------------------------------------------------------------------
create table public.fin_reconciliations (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid not null,
  account_id        uuid not null,
  currency          text not null check (currency in ('USD', 'CDF')),
  statement_date    date not null,
  statement_balance numeric(14, 2) not null,
  book_balance      numeric(14, 2) not null,
  cleared_balance   numeric(14, 2) not null,
  difference        numeric(14, 2) not null,
  note              text check (note is null or char_length(note) <= 300),
  status            text not null default 'pending' check (status in ('pending', 'validated', 'rejected')),
  prepared_by       uuid,
  prepared_by_name  text,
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
create index fin_reconciliations_account_idx on public.fin_reconciliations (organization_id, account_id, statement_date desc);

create table public.fin_reconciliation_lines (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  reconciliation_id uuid not null,
  entry_id          uuid not null,
  created_at        timestamptz not null default now(),
  unique (reconciliation_id, entry_id),
  foreign key (organization_id, reconciliation_id) references public.fin_reconciliations (organization_id, id),
  foreign key (organization_id, entry_id) references public.fin_entries (organization_id, id)
);
create index fin_reconciliation_lines_entry_idx on public.fin_reconciliation_lines (entry_id);
create index fin_reconciliation_lines_org_idx on public.fin_reconciliation_lines (organization_id);

do $$
declare t text;
begin
  foreach t in array array['fin_reconciliations', 'fin_reconciliation_lines'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;
create trigger zz_stamp before insert or update on public.fin_reconciliations for each row execute function app.stamp();
create trigger fin_reconciliation_lines_append_only before update or delete on public.fin_reconciliation_lines
  for each row execute function app.append_only();
create policy fin_reconciliations_select on public.fin_reconciliations for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.view'))::uuid[]));
create policy fin_reconciliation_lines_select on public.fin_reconciliation_lines for select to authenticated
  using (exists (select 1 from public.fin_reconciliations r where r.id = reconciliation_id));

-- Validated entries of an account not yet ticked on a statement (a rejected reconciliation ticks nothing).
create function public.fin_uncleared(p_account uuid, p_currency text, p_until date)
returns table (id uuid, entry_date date, direction text, amount numeric, category text, note text, payment_reference text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.entry_date, e.direction, e.amount, e.category,
         case when e.person_id is null then e.note end, e.payment_reference
  from public.fin_entries e join public.fin_accounts a on a.id = e.account_id
  where e.account_id = p_account and e.currency = p_currency and e.status = 'validated' and e.entry_date <= p_until
    and a.branch_id = any (app.branch_ids('finance.enter'))
    and not exists (select 1 from public.fin_reconciliation_lines l join public.fin_reconciliations r on r.id = l.reconciliation_id
                    where l.entry_id = e.id and r.status <> 'rejected')
  order by e.entry_date, e.created_at
  limit 1000
$$;

-- Balance of an account in one currency on a date, every validated entry counted.
create function public.fin_book_balance(p_account uuid, p_currency text, p_until date) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when e.direction = 'in' then e.amount else -e.amount end), 0)
  from public.fin_entries e join public.fin_accounts a on a.id = e.account_id
  where e.account_id = p_account and e.currency = p_currency and e.status = 'validated' and e.entry_date <= p_until
    and a.branch_id = any (app.branch_ids('finance.view'))
$$;

create function public.fin_reconcile(p_account uuid, p_currency text, p_statement_date date, p_statement_balance numeric, p_entries uuid[], p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.fin_accounts; v_id uuid; v_book numeric; v_cleared numeric; v_ticked integer;
begin
  select * into a from public.fin_accounts where id = p_account and archived_at is null;
  if not found or not (a.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_currency not in ('USD', 'CDF') or p_statement_balance is null then raise exception 'invalid statement' using errcode = '23514'; end if;
  if p_statement_date > current_date then raise exception 'a statement cannot be dated in the future' using errcode = '23514'; end if;
  if exists (select 1 from public.fin_reconciliations r where r.account_id = a.id and r.currency = p_currency and r.status = 'pending') then
    raise exception 'a reconciliation of this account already waits for checking' using errcode = '23514';
  end if;
  -- Every ticked entry must be one of the uncleared entries of this account, up to the statement date.
  select count(*) into v_ticked from public.fin_uncleared(a.id, p_currency, p_statement_date) u where u.id = any (coalesce(p_entries, '{}'));
  if v_ticked <> cardinality(array(select distinct unnest(coalesce(p_entries, '{}'::uuid[])))) then
    raise exception 'an entry ticked is not an open entry of this account' using errcode = '23514';
  end if;
  select coalesce(sum(case when e.direction = 'in' then e.amount else -e.amount end), 0) into v_book
  from public.fin_entries e where e.account_id = a.id and e.currency = p_currency and e.status = 'validated' and e.entry_date <= p_statement_date;
  select coalesce(sum(case when e.direction = 'in' then e.amount else -e.amount end), 0) into v_cleared
  from public.fin_entries e
  where e.account_id = a.id and e.currency = p_currency and e.status = 'validated' and e.entry_date <= p_statement_date
    and (e.id = any (coalesce(p_entries, '{}'))
         or exists (select 1 from public.fin_reconciliation_lines l join public.fin_reconciliations r on r.id = l.reconciliation_id
                    where l.entry_id = e.id and r.status = 'validated'));
  insert into public.fin_reconciliations (organization_id, branch_id, account_id, currency, statement_date, statement_balance, book_balance, cleared_balance, difference,
                                         note, prepared_by, prepared_by_name)
  values (a.organization_id, a.branch_id, a.id, p_currency, p_statement_date, round(p_statement_balance, 2), v_book, v_cleared, round(p_statement_balance, 2) - v_cleared,
          nullif(btrim(coalesce(p_note, '')), ''), (select auth.uid()), app.my_name())
  returning id into v_id;
  insert into public.fin_reconciliation_lines (organization_id, reconciliation_id, entry_id)
  select a.organization_id, v_id, x from (select distinct unnest(coalesce(p_entries, '{}'::uuid[])) as x) d;
  return v_id;
end $$;

create function public.fin_decide_reconciliation(p_reconciliation uuid, p_decision text)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.fin_reconciliations;
begin
  select * into r from public.fin_reconciliations where id = p_reconciliation for update;
  if not found or not (r.branch_id = any (app.branch_ids('finance.validate'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if r.status <> 'pending' or p_decision not in ('validated', 'rejected') then raise exception 'this reconciliation is already decided' using errcode = '23514'; end if;
  if r.prepared_by = (select auth.uid()) then raise exception 'a reconciliation is checked by another person than the one who prepared it' using errcode = '42501'; end if;
  update public.fin_reconciliations set status = p_decision, validated_by = (select auth.uid()), validated_by_name = app.my_name(), validated_at = now() where id = r.id;
  return p_decision;
end $$;

-- ---------------------------------------------------------------------------
-- Figures per local church: the report gains a breakdown by branch.
-- ---------------------------------------------------------------------------
create or replace function public.fin_report(p_organization_id uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as (select unnest(app.branch_ids('finance.view')) as id where app.is_active() and p_organization_id = any (app.org_ids())),
       e as (select x.id, x.entry_date, x.direction, x.currency, x.amount, x.category, x.rubric, x.note, x.unjustified, x.account_id, x.branch_id,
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
                   join public.fin_accounts a on a.id = t.account_id),
    'by_branch', (select coalesce(jsonb_agg(jsonb_build_object('name', b.name, 'income', coalesce(t.income, 0), 'expense', coalesce(t.expense, 0),
                                  'cash', (select coalesce(round(sum(case when x.direction = 'in' then 1 else -1 end * app.fin_usd(x.organization_id, x.amount, x.currency, x.entry_date)), 2), 0)
                                           from public.fin_entries x where x.organization_id = p_organization_id and x.branch_id = b.id and x.status = 'validated' and x.entry_date <= p_to))
                                  order by b.name), '[]'::jsonb)
                  from public.branches b
                  left join (select branch_id, round(coalesce(sum(usd) filter (where direction = 'in'), 0), 2) as income,
                                    round(coalesce(sum(usd) filter (where direction = 'out'), 0), 2) as expense from e group by 1) t on t.branch_id = b.id
                  where b.organization_id = p_organization_id and b.id in (select id from scope)
                    and (t.branch_id is not null or exists (select 1 from public.fin_accounts a where a.branch_id = b.id)))
  )
$$;

revoke all on function app.assign_receipt() from public;
revoke all on function public.fin_recent_gifts(uuid), public.fin_find_givers(uuid, text), public.fin_giving_statement(uuid, integer), public.fin_receipt(uuid), public.fin_uncleared(uuid, text, date), public.fin_book_balance(uuid, text, date),
  public.fin_reconcile(uuid, text, date, numeric, uuid[], text), public.fin_decide_reconciliation(uuid, text) from public, anon;
grant execute on function public.fin_recent_gifts(uuid), public.fin_find_givers(uuid, text), public.fin_giving_statement(uuid, integer), public.fin_receipt(uuid), public.fin_uncleared(uuid, text, date), public.fin_book_balance(uuid, text, date),
  public.fin_reconcile(uuid, text, date, numeric, uuid[], text), public.fin_decide_reconciliation(uuid, text) to authenticated;
