-- EYANO Church OS · Division 07, additions taken from the church's own finance
-- tool: a refused request can be corrected and sent again, photos of supporting
-- documents, cash boxes with an opening balance, exchange rates by period, and
-- the payment schedule agreed with a supplier, which the head of logistics and
-- maintenance sends into the usual approval circuit.

-- ---------------------------------------------------------------------------
-- 1. Correct a refused request and send it round again. Each time counts as a
--    new round: earlier signatures stay in the history but no longer count.
-- ---------------------------------------------------------------------------
alter table public.fin_requests add column round smallint not null default 1;
alter table public.fin_request_events add column round smallint not null default 1;
alter table public.fin_request_events drop constraint fin_request_events_action_check;
alter table public.fin_request_events add constraint fin_request_events_action_check
  check (action in ('submitted', 'generated', 'approved', 'rejected', 'paid', 'resubmitted', 'attached'));

create or replace function public.fin_sign_request(p_request uuid, p_decision text, p_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.fin_requests; v_code smallint; v_perm text; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_status text;
begin
  select * into r from public.fin_requests where id = p_request for update;
  if not found or not (r.organization_id = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if r.status <> 'in_progress' then raise exception 'this request is no longer awaiting a signature' using errcode = '23514'; end if;
  v_code := r.circuit[r.step + 1];
  v_perm := case v_code when 0 then 'finance.validate' when 1 then 'finance.approve' else 'finance.authorize' end;
  if not (r.branch_id = any (app.branch_ids(v_perm))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if exists (select 1 from public.fin_request_events e where e.request_id = r.id and e.round = r.round and e.action = 'approved' and e.actor = (select auth.uid())) then
    raise exception 'the same person never signs a request twice' using errcode = '42501';
  end if;
  if p_decision = 'rejected' then
    if v_note is null then raise exception 'a rejection needs a reason' using errcode = '23514'; end if;
    update public.fin_requests set status = 'rejected', reject_reason = v_note where id = r.id;
    v_status := 'rejected';
  elsif p_decision = 'approved' then
    v_status := case when r.step + 1 >= cardinality(r.circuit) then 'authorized' else 'in_progress' end;
    update public.fin_requests set step = r.step + 1, status = v_status where id = r.id;
  else
    raise exception 'unknown decision' using errcode = '23514';
  end if;
  insert into public.fin_request_events (organization_id, request_id, action, step_code, actor, actor_name, note, round)
  values (r.organization_id, r.id, p_decision, v_code, (select auth.uid()), app.my_name(), v_note, r.round);
  return v_status;
end $$;

create function public.fin_resubmit_request(p_request uuid, p_amount numeric, p_beneficiary text, p_justification text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.fin_requests; v_amount numeric := round(p_amount, 2);
begin
  select * into r from public.fin_requests where id = p_request for update;
  if not found or not (r.branch_id = any (app.branch_ids('finance.request'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if r.status <> 'rejected' then raise exception 'only a refused request is corrected' using errcode = '23514'; end if;
  if r.payroll_run_id is not null then raise exception 'a payroll request is corrected in human resources' using errcode = '42501'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'invalid amount' using errcode = '23514'; end if;
  if r.rubric = 'autres' and char_length(btrim(coalesce(p_justification, ''))) < 30 then
    raise exception 'other expenses need a fuller justification' using errcode = '23514';
  end if;
  update public.fin_requests set amount = v_amount, beneficiary = nullif(btrim(coalesce(p_beneficiary, '')), ''), justification = btrim(coalesce(p_justification, '')),
    status = 'in_progress', step = 0, round = r.round + 1, reject_reason = null, circuit = app.fin_circuit(r.organization_id, v_amount, r.currency)
  where id = r.id;
  insert into public.fin_request_events (organization_id, request_id, action, actor, actor_name, note, round)
  values (r.organization_id, r.id, 'resubmitted', (select auth.uid()), app.my_name(),
          case when v_amount <> r.amount then r.amount::text || ' ' || r.currency || ' → ' || v_amount::text || ' ' || r.currency end, r.round + 1);
  return r.id;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Photos of supporting documents (shrunk on the phone before they are sent)
-- ---------------------------------------------------------------------------
create table public.fin_request_files (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  request_id      uuid not null,
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  data            text not null check (data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' and char_length(data) <= 700000),
  added_by        uuid,
  added_by_name   text,
  created_at      timestamptz not null default now(),
  foreign key (organization_id, request_id) references public.fin_requests (organization_id, id)
);
create index fin_request_files_request_idx on public.fin_request_files (request_id, created_at);
create index fin_request_files_org_idx on public.fin_request_files (organization_id);
create trigger fin_request_files_lock_tenant before update on public.fin_request_files for each row execute function app.lock_tenant_key();
create trigger fin_request_files_append_only before update or delete on public.fin_request_files for each row execute function app.append_only();
alter table public.fin_request_files enable row level security;
grant all on public.fin_request_files to service_role;
grant select on public.fin_request_files to authenticated;
create policy fin_request_files_select on public.fin_request_files for select to authenticated
  using (exists (select 1 from public.fin_requests r where r.id = request_id));

create function public.fin_attach_file(p_request uuid, p_name text, p_data text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.fin_requests; v_id uuid; v_name text := left(coalesce(nullif(btrim(coalesce(p_name, '')), ''), 'Pièce'), 80);
begin
  select * into r from public.fin_requests where id = p_request for update;
  if not found or not (r.branch_id = any (app.branch_ids('finance.request') || app.branch_ids('finance.enter') || app.branch_ids('finance.validate')
                                          || app.branch_ids('finance.approve') || app.branch_ids('finance.authorize'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if r.status = 'paid' then raise exception 'a paid request is closed' using errcode = '23514'; end if;
  if (select count(*) from public.fin_request_files f where f.request_id = r.id) >= 8 then raise exception 'too many files' using errcode = '23514'; end if;
  insert into public.fin_request_files (organization_id, request_id, name, data, added_by, added_by_name)
  values (r.organization_id, r.id, v_name, p_data, (select auth.uid()), app.my_name()) returning id into v_id;
  insert into public.fin_request_events (organization_id, request_id, action, actor, actor_name, note, round)
  values (r.organization_id, r.id, 'attached', (select auth.uid()), app.my_name(), v_name, r.round);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Cash boxes. A new one may start with an opening balance, which is money
--    already there: it never counts as income.
-- ---------------------------------------------------------------------------
create function public.fin_create_account(p_branch uuid, p_name text, p_description text, p_kind text, p_usd numeric, p_cdf numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid; v_name text := btrim(coalesce(p_name, ''));
begin
  if not (p_branch = any (app.branch_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  select b.organization_id into v_org from public.branches b where b.id = p_branch;
  if coalesce(p_usd, 0) < 0 or coalesce(p_cdf, 0) < 0 then raise exception 'invalid amount' using errcode = '23514'; end if;
  if p_kind not in ('cash', 'bank', 'mobile_money') then raise exception 'unknown kind' using errcode = '23514'; end if;
  perform pg_advisory_xact_lock(hashtextextended('fin_account:' || v_org::text, 0));
  if exists (select 1 from public.fin_accounts a where a.organization_id = v_org and a.archived_at is null and lower(btrim(a.name)) = lower(v_name)) then
    raise exception 'this name is already used' using errcode = '23505';
  end if;
  insert into public.fin_accounts (organization_id, branch_id, name, description, kind)
  values (v_org, p_branch, v_name, nullif(btrim(coalesce(p_description, '')), ''), p_kind) returning id into v_id;
  perform set_config('app.fin_import', 'on', true);
  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note, status,
                                  entered_by, entered_by_name, validated_by_name, validated_at, source)
  select v_org, p_branch, v_id, current_date, 'in', x.currency, round(x.amount, 2), 'Solde d''ouverture', 'Solde initial', 'validated',
         (select auth.uid()), app.my_name(), app.my_name(), now(), 'app'
  from (values ('USD', p_usd), ('CDF', p_cdf)) as x(currency, amount) where round(coalesce(x.amount, 0), 2) > 0;
  perform set_config('app.fin_import', 'off', true);
  return v_id;
end $$;

-- Every cash box with its balance at the end of the period and what came in and
-- went out during it. Transfers, exchanges and opening balances move the balance
-- but are neither income nor expense.
create function public.fin_accounts_overview(p_organization_id uuid, p_from date, p_to date)
returns table (id uuid, name text, description text, kind text, balance_usd numeric, balance_cdf numeric, in_usd numeric, out_usd numeric, in_cdf numeric, out_cdf numeric)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name, a.description, a.kind,
    coalesce(sum(case when e.direction = 'in' then e.amount else -e.amount end) filter (where e.currency = 'USD'), 0),
    coalesce(sum(case when e.direction = 'in' then e.amount else -e.amount end) filter (where e.currency = 'CDF'), 0),
    coalesce(sum(e.amount) filter (where e.currency = 'USD' and e.direction = 'in' and e.entry_date >= p_from and e.counts), 0),
    coalesce(sum(e.amount) filter (where e.currency = 'USD' and e.direction = 'out' and e.entry_date >= p_from and e.counts), 0),
    coalesce(sum(e.amount) filter (where e.currency = 'CDF' and e.direction = 'in' and e.entry_date >= p_from and e.counts), 0),
    coalesce(sum(e.amount) filter (where e.currency = 'CDF' and e.direction = 'out' and e.entry_date >= p_from and e.counts), 0)
  from public.fin_accounts a
  left join lateral (
    select x.currency, x.direction, x.amount, x.entry_date,
           x.transfer_group is null and x.category not in ('Solde d''ouverture', 'Change entrant', 'Change sortant', 'Transfert entrant', 'Transfert sortant') as counts
    from public.fin_entries x where x.account_id = a.id and x.status = 'validated' and x.entry_date <= p_to
  ) e on true
  where a.organization_id = p_organization_id and a.archived_at is null and a.branch_id = any ((select app.branch_ids('finance.view'))::uuid[])
  group by a.id order by a.created_at, a.name
$$;

-- ---------------------------------------------------------------------------
-- 4. Exchange rate by period: francs are converted at the rate of their date
-- ---------------------------------------------------------------------------
create function public.fin_remove_rate(p_rate uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.fin_exchange_rates;
begin
  select * into v from public.fin_exchange_rates where id = p_rate for update;
  if not found or not (v.organization_id = any (app.permission_org_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if (select count(*) from public.fin_exchange_rates r where r.organization_id = v.organization_id) < 2 then
    raise exception 'the last rate stays' using errcode = '23514';
  end if;
  delete from public.fin_exchange_rates where id = v.id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. What is owed to suppliers, by date
-- ---------------------------------------------------------------------------
insert into public.permissions (code, scope_kind, module_code, description)
select 'logistics.manage', 'tenant', 'finance', '{"en": "Follow supplier payments and send them for approval (logistics and maintenance)"}'
where exists (select 1 from public.modules where code = 'finance')
on conflict (code) do nothing;

create table public.fin_supplier_payments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  purchase         text not null check (char_length(btrim(purchase)) between 2 and 120),
  supplier         text not null check (char_length(btrim(supplier)) between 2 and 120),
  label            text not null check (char_length(btrim(label)) between 2 and 80),
  due_on           date not null,
  amount           numeric(14, 2) not null check (amount > 0),
  currency         text not null default 'USD' check (currency in ('USD', 'CDF')),
  rubric           text not null default 'logis' check (rubric in ('fixes', 'dimes', 'dpast', 'social', 'culte', 'logis', 'admin', 'prog', 'constr', 'autres')),
  request_id       uuid,
  sent_by_name     text,
  sent_at          timestamptz,
  set_aside_reason text check (set_aside_reason is null or char_length(set_aside_reason) <= 300),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, purchase, label),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, request_id) references public.fin_requests (organization_id, id),
  check (request_id is null or set_aside_reason is null)
);
create index fin_supplier_payments_org_due_idx on public.fin_supplier_payments (organization_id, due_on);
create index fin_supplier_payments_request_idx on public.fin_supplier_payments (request_id) where request_id is not null;
create trigger fin_supplier_payments_lock_tenant before update on public.fin_supplier_payments for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.fin_supplier_payments for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.fin_supplier_payments for each row execute function app.audit();
alter table public.fin_supplier_payments enable row level security;
grant all on public.fin_supplier_payments to service_role;
grant select on public.fin_supplier_payments to authenticated;
create policy fin_supplier_payments_select on public.fin_supplier_payments for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and branch_id = any ((select app.branch_ids('finance.view') || app.branch_ids('logistics.manage'))::uuid[]));

-- The schedule with where each payment stands. The state of the request is
-- shown to logistics too, who do not see the rest of the finances.
create function public.fin_supplier_schedule(p_organization_id uuid)
returns table (id uuid, purchase text, supplier text, label text, due_on date, amount numeric, currency text, rubric text, set_aside_reason text,
               request_id uuid, request_reference text, request_status text, request_amount numeric)
language sql stable security definer set search_path = '' as $$
  select p.id, p.purchase, p.supplier, p.label, p.due_on, p.amount, p.currency, p.rubric, p.set_aside_reason, p.request_id, r.reference, r.status, r.amount
  from public.fin_supplier_payments p left join public.fin_requests r on r.id = p.request_id
  where p.organization_id = p_organization_id
    and p.branch_id = any ((select app.branch_ids('finance.view') || app.branch_ids('logistics.manage'))::uuid[])
  order by p.purchase, p.due_on, p.label
$$;

create function public.fin_supplier_save(p_payment uuid, p_branch uuid, p_purchase text, p_supplier text, p_label text, p_due_on date, p_amount numeric, p_currency text, p_rubric text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.fin_supplier_payments; v_id uuid; v_org uuid;
begin
  if p_payment is null then
    if not (p_branch = any (app.branch_ids('logistics.manage') || app.branch_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
    select b.organization_id into v_org from public.branches b where b.id = p_branch;
    insert into public.fin_supplier_payments (organization_id, branch_id, purchase, supplier, label, due_on, amount, currency, rubric)
    values (v_org, p_branch, btrim(p_purchase), btrim(p_supplier), btrim(p_label), p_due_on, round(p_amount, 2), p_currency, p_rubric) returning id into v_id;
    return v_id;
  end if;
  select * into v from public.fin_supplier_payments where id = p_payment for update;
  if not found or not (v.branch_id = any (app.branch_ids('logistics.manage') || app.branch_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v.request_id is not null then raise exception 'this payment is already with finance' using errcode = '23514'; end if;
  update public.fin_supplier_payments set purchase = btrim(p_purchase), supplier = btrim(p_supplier), label = btrim(p_label), due_on = p_due_on,
    amount = round(p_amount, 2), currency = p_currency, rubric = p_rubric where id = v.id;
  return v.id;
end $$;

-- Only the head of logistics and maintenance sends a payment to finance.
create function public.fin_supplier_send(p_payment uuid, p_account uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.fin_supplier_payments; a public.fin_accounts; v_request uuid;
begin
  select * into v from public.fin_supplier_payments where id = p_payment for update;
  if not found or not (v.branch_id = any (app.branch_ids('logistics.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v.request_id is not null or v.set_aside_reason is not null then raise exception 'this payment is no longer waiting' using errcode = '23514'; end if;
  select * into a from public.fin_accounts where id = p_account and archived_at is null and organization_id = v.organization_id;
  if not found then raise exception 'unknown account' using errcode = '23503'; end if;
  v_request := app.fin_open_request(a, 'ponctuelle', v.rubric, left(v.label || ' · ' || v.purchase, 160), v.supplier, v.currency, v.amount, greatest(v.due_on, current_date),
    v.label || ' pour ' || v.purchase || ', selon l''échéancier convenu avec ' || v.supplier || ' : échéance du ' || to_char(v.due_on, 'DD/MM/YYYY') || '. Validé par ' || app.my_name() || '.',
    null, false);
  update public.fin_supplier_payments set request_id = v_request, sent_by_name = app.my_name(), sent_at = now() where id = v.id;
  return v_request;
end $$;

-- Set a payment aside with a reason (paid another way, postponed), or bring it back.
create function public.fin_supplier_set_aside(p_payment uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v public.fin_supplier_payments;
begin
  select * into v from public.fin_supplier_payments where id = p_payment for update;
  if not found or not (v.branch_id = any (app.branch_ids('logistics.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v.request_id is not null then raise exception 'this payment is already with finance' using errcode = '23514'; end if;
  update public.fin_supplier_payments set set_aside_reason = nullif(btrim(coalesce(p_reason, '')), '') where id = v.id;
  return v.id;
end $$;

-- The cash boxes logistics may choose from: names only, no balances.
create function public.fin_account_names(p_organization_id uuid) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name from public.fin_accounts a
  where a.organization_id = p_organization_id and a.archived_at is null
    and a.branch_id = any ((select app.branch_ids('finance.view') || app.branch_ids('logistics.manage'))::uuid[])
  order by a.created_at, a.name
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'fin_resubmit_request(uuid, numeric, text, text)', 'fin_attach_file(uuid, text, text)', 'fin_create_account(uuid, text, text, text, numeric, numeric)',
    'fin_accounts_overview(uuid, date, date)', 'fin_remove_rate(uuid)', 'fin_supplier_schedule(uuid)',
    'fin_supplier_save(uuid, uuid, text, text, text, date, numeric, text, text)', 'fin_supplier_send(uuid, uuid)', 'fin_supplier_set_aside(uuid, text)',
    'fin_account_names(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
