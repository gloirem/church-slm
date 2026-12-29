-- EYANO Church OS · Division 07, second part taken from the church's own finance
-- tool: counting by banknote, the monthly entry grid, the budget month by month
-- with the change planned for each scheduled cost, explaining an expense
-- afterwards, regularising a gap found in a count, progress steps of a project,
-- corrections of a pledge, comments in the report and the finance team.

-- ---------------------------------------------------------------------------
-- 1. What the existing tables gain
-- ---------------------------------------------------------------------------
alter table public.fin_entries
  add column bills        jsonb check (bills is null or (jsonb_typeof(bills) = 'object' and pg_column_size(bills) <= 1000)),
  add column explained_on date,
  add column explained_by text check (explained_by is null or char_length(explained_by) <= 120),
  add column explanation  text check (explanation is null or char_length(explanation) <= 500),
  add column first_rubric text,
  add column first_note   text;
alter table public.fin_counts
  add column bills          jsonb check (bills is null or (jsonb_typeof(bills) = 'object' and pg_column_size(bills) <= 1000)),
  add column regularised_on date,
  add column regularised_by text;
alter table public.fin_collections
  add column attendance        integer check (attendance is null or attendance between 0 and 1000000),
  add column remark            text check (remark is null or char_length(remark) <= 300),
  add column cancelled_on      date,
  add column cancelled_by_name text,
  add column cancelled_detail  text;
alter table public.fin_closings
  add column income_usd  numeric(14, 2),
  add column expense_usd numeric(14, 2);
alter table public.fin_requests add column grid_on date;
create index fin_requests_grid_idx on public.fin_requests (account_id, grid_on) where grid_on is not null;
alter table public.fin_request_events drop constraint fin_request_events_action_check;
alter table public.fin_request_events add constraint fin_request_events_action_check
  check (action in ('submitted', 'generated', 'approved', 'rejected', 'paid', 'resubmitted', 'attached', 'changed', 'cancelled'));
-- Twelve amounts, January first. Without them the year is spread by trend.
alter table public.fin_budget_lines add column months numeric(14, 2)[]
  check (months is null or (cardinality(months) = 12 and array_position(months, null) is null and 0 <= all (months)));
-- The change planned for one year only, in percent: {"2027": 10}.
alter table public.fin_recurring_items add column yearly_change jsonb not null default '{}'
  check (jsonb_typeof(yearly_change) = 'object');
alter table public.fin_projects
  add column steps          jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),
  add column closed_on      date,
  add column closed_by_name text,
  add column closing_note   text check (closing_note is null or char_length(closing_note) <= 1000);
alter table public.fin_pledges
  add column anonymous boolean not null default false,
  add column history   jsonb not null default '[]' check (jsonb_typeof(history) = 'array');

create table public.fin_report_comments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  from_on         date not null,
  to_on           date not null check (to_on >= from_on),
  line_key        text not null check (char_length(line_key) between 1 and 80),
  body            text not null check (char_length(btrim(body)) between 1 and 500),
  written_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, from_on, to_on, line_key)
);

-- The posts of the finance team, who holds each and whom they answer to. It
-- describes the organisation; what a person can do still comes from their role.
create table public.fin_team (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  post            text not null check (char_length(btrim(post)) between 1 and 120),
  holder          text check (holder is null or char_length(holder) <= 120),
  duty            text not null check (duty in ('treasurer', 'finance', 'pastor', 'council', 'auditor')),
  phone           text check (phone is null or char_length(phone) <= 40),
  duties          text check (duties is null or char_length(duties) <= 2000),
  reports_to      uuid,
  active          boolean not null default true,
  position        smallint not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  check (reports_to is distinct from id),
  foreign key (organization_id, reports_to) references public.fin_team (organization_id, id)
);
create index fin_team_reports_idx on public.fin_team (reports_to) where reports_to is not null;

do $$
declare t text;
begin
  foreach t in array array['fin_report_comments', 'fin_team'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format($p$create policy %I on public.%I for select to authenticated using (organization_id = any ((select app.permission_org_ids('finance.view'))::uuid[]))$p$, t || '_select', t);
  end loop;
end $$;
grant insert, update on public.fin_team to authenticated;
create policy fin_team_insert on public.fin_team for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));
create policy fin_team_update on public.fin_team for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));

-- ---------------------------------------------------------------------------
-- 2. Income sheets: attendance, a remark, cancelling, validating in one go
-- ---------------------------------------------------------------------------
drop function public.fin_record_collection(uuid, date, text, text, text, jsonb);
create function public.fin_record_collection(p_account uuid, p_received_on date, p_occasion text, p_witness text, p_handed_by text, p_lines jsonb, p_attendance integer default null, p_remark text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a public.fin_accounts; v_id uuid; l jsonb; v_amount numeric;
  v_witness text := nullif(btrim(coalesce(p_witness, '')), ''); v_handed text := nullif(btrim(coalesce(p_handed_by, '')), '');
begin
  select * into a from public.fin_accounts where id = p_account and archived_at is null;
  if not found or not (a.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_occasion in ('Hors culte', 'Autre') then
    if v_witness is null and v_handed is null then raise exception 'say who handed the money over, or name a witness' using errcode = '23514'; end if;
  elsif v_witness is null then
    raise exception 'a counting witness is required for a service' using errcode = '23514';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 16 then raise exception 'no amount entered' using errcode = '23514'; end if;
  insert into public.fin_collections (organization_id, branch_id, account_id, received_on, occasion, witness, handed_by, recorded_by, recorded_by_name, attendance, remark)
  values (a.organization_id, a.branch_id, a.id, p_received_on, p_occasion, v_witness, v_handed, (select auth.uid()), app.my_name(), p_attendance, nullif(btrim(coalesce(p_remark, '')), '')) returning id into v_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    v_amount := round((l ->> 'amount')::numeric, 2);
    if (l ->> 'category') not in ('Dîme', 'Offrande', 'Action de grâce', 'Offrande spéciale', 'Construction', 'Offrande spéciale construction', 'Don', 'Autre contribution') then
      raise exception 'unknown income category' using errcode = '23514';
    end if;
    insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, service_label, note, collection_id)
    values (a.organization_id, a.branch_id, a.id, p_received_on, 'in', l ->> 'currency', v_amount, l ->> 'category', p_occasion,
            nullif(concat_ws(' · ', 'Témoin : ' || v_witness, 'Remis par : ' || v_handed), ''), v_id);
  end loop;
  return v_id;
end $$;

-- Undoing a sheet nobody has validated yet: its author, or whoever validates.
create function public.fin_cancel_collection(p_collection uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.fin_collections; v_detail text;
begin
  select * into c from public.fin_collections where id = p_collection for update;
  if not found or not (c.branch_id = any (app.branch_ids('finance.validate')) or (c.recorded_by = (select auth.uid()) and c.branch_id = any (app.branch_ids('finance.enter')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if c.cancelled_on is not null then raise exception 'this sheet is already cancelled' using errcode = '23514'; end if;
  if app.fin_month_closed(c.organization_id, c.received_on) then raise exception 'month closed' using errcode = 'P0001'; end if;
  perform 1 from public.fin_entries e where e.collection_id = c.id for update;
  if exists (select 1 from public.fin_entries e where e.collection_id = c.id and e.status <> 'pending') then
    raise exception 'part of this sheet is already decided' using errcode = '23514';
  end if;
  select string_agg(e.category || ' ' || e.amount || ' ' || e.currency, ' · ' order by e.created_at, e.id) into v_detail from public.fin_entries e where e.collection_id = c.id;
  perform set_config('app.fin_import', 'on', true);
  update public.fin_entries set status = 'rejected', reject_reason = 'Saisie annulée avant validation', validated_by_name = app.my_name(), validated_at = now() where collection_id = c.id;
  perform set_config('app.fin_import', 'off', true);
  update public.fin_collections set cancelled_on = current_date, cancelled_by_name = app.my_name(), cancelled_detail = v_detail where id = c.id;
end $$;

-- An entry its own author takes back before anybody validated it.
create function public.fin_cancel_entry(p_entry uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.fin_entries;
begin
  select * into e from public.fin_entries where id = p_entry for update;
  if not found or e.entered_by is distinct from (select auth.uid()) or not (e.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if e.status <> 'pending' then raise exception 'this entry is already decided' using errcode = '23514'; end if;
  if app.fin_month_closed(e.organization_id, e.entry_date) then raise exception 'month closed' using errcode = 'P0001'; end if;
  perform set_config('app.fin_import', 'on', true);
  update public.fin_entries set status = 'rejected', reject_reason = 'Annulée par son auteur avant validation', validated_by_name = app.my_name(), validated_at = now()
  where status = 'pending' and (id = e.id or (e.transfer_group is not null and transfer_group = e.transfer_group and organization_id = e.organization_id));
  perform set_config('app.fin_import', 'off', true);
end $$;

-- ---------------------------------------------------------------------------
-- 3. Counts by banknote, and regularising a gap
-- ---------------------------------------------------------------------------
drop function public.fin_record_count(uuid, date, text, numeric, text, text);
create function public.fin_record_count(p_account uuid, p_on date, p_currency text, p_counted numeric, p_witness text, p_note text, p_bills jsonb default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.fin_accounts; v_id uuid; v_expected numeric; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into a from public.fin_accounts where id = p_account and archived_at is null;
  if not found or not (a.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_on > current_date then raise exception 'a count cannot be dated in the future' using errcode = '23514'; end if;
  if nullif(btrim(coalesce(p_witness, '')), '') is null then raise exception 'a count needs a witness' using errcode = '23514'; end if;
  select coalesce(sum(case when e.direction = 'in' then e.amount else -e.amount end), 0) into v_expected
  from public.fin_entries e where e.account_id = a.id and e.currency = p_currency and e.status = 'validated' and e.entry_date <= p_on;
  if round(p_counted, 2) <> v_expected and v_note is null then raise exception 'a gap needs an explanation' using errcode = 'P0003'; end if;
  insert into public.fin_counts (organization_id, branch_id, account_id, counted_on, currency, counted, expected, witness, note, counted_by, counted_by_name, bills)
  values (a.organization_id, a.branch_id, a.id, p_on, p_currency, round(p_counted, 2), v_expected, btrim(p_witness), v_note, (select auth.uid()), app.my_name(), p_bills)
  returning id into v_id;
  return v_id;
end $$;

-- The journal joins what was really counted. It moves the balance but is neither
-- income nor expense, so the entry carries a group like a transfer does.
create function public.fin_regularise_count(p_count uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.fin_counts; v_gap numeric; v_id uuid;
begin
  select * into c from public.fin_counts where id = p_count for update;
  if not found or not (c.branch_id = any (app.branch_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  v_gap := c.counted - c.expected;
  if c.status <> 'validated' or v_gap = 0 or c.regularised_on is not null then raise exception 'nothing to regularise' using errcode = '23514'; end if;
  if c.counted_by = (select auth.uid()) then raise exception 'a gap is regularised by another person than the one who counted' using errcode = '42501'; end if;
  perform set_config('app.fin_import', 'on', true);
  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note, status, entered_by, entered_by_name, validated_by_name, validated_at, source, transfer_group)
  values (c.organization_id, c.branch_id, c.account_id, current_date, case when v_gap > 0 then 'in' else 'out' end, c.currency, abs(v_gap), 'Écart d''inventaire',
          left(concat_ws(' · ', 'Comptage du ' || to_char(c.counted_on, 'DD/MM/YYYY'), c.note), 600), 'validated', (select auth.uid()), app.my_name(), app.my_name(), now(), 'app', 'count:' || c.id::text)
  returning id into v_id;
  perform set_config('app.fin_import', 'off', true);
  update public.fin_counts set regularised_on = current_date, regularised_by = app.my_name() where id = c.id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Explaining, afterwards, an expense that had no justification
-- ---------------------------------------------------------------------------
create function public.fin_explain_entry(p_entry uuid, p_rubric text, p_explanation text, p_beneficiary text) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.fin_entries; v_text text := btrim(coalesce(p_explanation, '')); v_who text := nullif(btrim(coalesce(p_beneficiary, '')), '');
begin
  select * into e from public.fin_entries where id = p_entry for update;
  if not found or not (e.branch_id = any (app.branch_ids('finance.validate')) or e.branch_id = any (app.branch_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not e.unjustified or e.direction <> 'out' or e.status <> 'validated' then raise exception 'nothing to explain here' using errcode = '23514'; end if;
  if char_length(v_text) < (case when p_rubric = 'autres' then 30 else 15 end) then raise exception 'say more about this expense' using errcode = '23514'; end if;
  v_text := left(v_text || coalesce(' · bénéficiaire : ' || v_who, ''), 500);
  perform set_config('app.fin_import', 'on', true);
  update public.fin_entries set first_rubric = e.rubric, first_note = e.note, rubric = p_rubric, explanation = v_text, explained_on = current_date, explained_by = app.my_name(), unjustified = false,
    note = left(coalesce(e.item_label || ' · ', '') || v_text || ' (retracé le ' || to_char(current_date, 'DD/MM/YYYY') || ')', 600)
  where id = e.id;
  perform set_config('app.fin_import', 'off', true);
end $$;

-- ---------------------------------------------------------------------------
-- 5. The monthly grid: a day by row, a category by column, for one cash box and
--    one currency. A receipt typed there waits for validation; an expense
--    becomes a request that follows the usual circuit.
-- ---------------------------------------------------------------------------
create function public.fin_grid(p_account uuid, p_month date, p_currency text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with a as (select x.* from public.fin_accounts x where x.id = p_account and x.branch_id = any (app.branch_ids('finance.view'))),
       r as (select date_trunc('month', p_month)::date as d0, (date_trunc('month', p_month) + interval '1 month')::date as d1),
       e as (select x.*, (x.category in ('Dîme', 'Offrande', 'Action de grâce', 'Offrande spéciale', 'Construction', 'Offrande spéciale construction', 'Don', 'Autre contribution') and x.direction = 'in')
                      or (x.category in ('Coût fixe', 'Dépense courante', 'Dépense ponctuelle') and x.direction = 'out') as shown
             from public.fin_entries x join a on a.id = x.account_id where x.currency = p_currency and x.status <> 'rejected' and x.entry_date < (select d1 from r)),
       q as (select x.* from public.fin_requests x join a on a.id = x.account_id
             where x.currency = p_currency and x.grid_on >= (select d0 from r) and x.grid_on < (select d1 from r) and x.status in ('in_progress', 'authorized')),
       cells as (
         select e.entry_date as day, e.direction, e.category as key, sum(e.amount) as amount,
                bool_or(e.status = 'validated' or e.person_id is not null or e.pledge_id is not null or e.payment_reference is not null) as locked,
                bool_or(e.status = 'pending') as pending, coalesce(sum(e.amount) filter (where e.status = 'pending'), 0) as waiting, null::uuid as request_id
         from e where e.shown and e.entry_date >= (select d0 from r) group by 1, 2, 3
         union all
         select q.grid_on, 'out', case q.kind when 'fixe' then 'Coût fixe' when 'courante' then 'Dépense courante' else 'Dépense ponctuelle' end, sum(q.amount),
                count(*) > 1 or bool_or(q.status <> 'in_progress' or q.step > 0), true, sum(q.amount), (array_agg(q.id))[1]
         from q group by 1, 2, 3)
  select jsonb_build_object(
    'allowed', exists (select 1 from a),
    'closed', coalesce((select app.fin_month_closed(a.organization_id, (select d0 from r)) from a), false),
    'opening', (select coalesce(sum(case when direction = 'in' then amount else -amount end), 0) from e where entry_date < (select d0 from r)),
    'cells', (select coalesce(jsonb_agg(jsonb_build_object('day', c.day, 'direction', c.direction, 'key', c.key, 'amount', c.amount, 'locked', c.locked, 'pending', c.pending, 'waiting', c.waiting, 'request_id', c.request_id)), '[]')
              from (select day, direction, key, sum(amount) as amount, bool_or(locked) or count(*) > 1 as locked, bool_or(pending) as pending, sum(waiting) as waiting, (array_agg(request_id) filter (where request_id is not null))[1] as request_id
                    from cells group by 1, 2, 3) c),
    'other', (select coalesce(jsonb_agg(jsonb_build_object('day', o.entry_date, 'amount', o.amount)), '[]')
              from (select entry_date, sum(case when direction = 'in' then amount else -amount end) as amount from e where not shown and entry_date >= (select d0 from r) group by 1) o))
$$;

create function public.fin_grid_in(p_account uuid, p_on date, p_currency text, p_category text, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.fin_accounts; v_first uuid; v_amount numeric := round(coalesce(p_amount, 0), 2);
begin
  select * into a from public.fin_accounts where id = p_account and archived_at is null;
  if not found or not (a.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_category not in ('Dîme', 'Offrande', 'Action de grâce', 'Offrande spéciale', 'Construction', 'Offrande spéciale construction', 'Don', 'Autre contribution') or v_amount < 0 or p_on > current_date + 1 then
    raise exception 'invalid cell' using errcode = '23514';
  end if;
  if app.fin_month_closed(a.organization_id, p_on) then raise exception 'month closed' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended('fin_grid:' || a.id::text || p_on::text, 0));
  if exists (select 1 from public.fin_entries e where e.account_id = a.id and e.entry_date = p_on and e.currency = p_currency and e.direction = 'in' and e.category = p_category and e.status <> 'rejected'
               and (e.status = 'validated' or e.person_id is not null or e.pledge_id is not null or e.payment_reference is not null)) then
    raise exception 'this cell is locked' using errcode = '23514';
  end if;
  select e.id into v_first from public.fin_entries e where e.account_id = a.id and e.entry_date = p_on and e.currency = p_currency and e.direction = 'in' and e.category = p_category and e.status = 'pending' order by e.created_at, e.id limit 1;
  if v_first is null then
    if v_amount > 0 then
      insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note)
      values (a.organization_id, a.branch_id, a.id, p_on, 'in', p_currency, v_amount, p_category, 'Grille mensuelle');
    end if;
    return;
  end if;
  perform set_config('app.fin_import', 'on', true);
  -- Whoever typed the amount last cannot be the one who validates it.
  update public.fin_entries set amount = v_amount, entered_by = (select auth.uid()), entered_by_name = app.my_name() where id = v_first and v_amount > 0;
  update public.fin_entries set status = 'rejected', reject_reason = 'Annulée avant validation (grille)', validated_by_name = app.my_name(), validated_at = now()
  where account_id = a.id and entry_date = p_on and currency = p_currency and direction = 'in' and category = p_category and status = 'pending' and (v_amount = 0 or id <> v_first);
  perform set_config('app.fin_import', 'off', true);
end $$;

create function public.fin_grid_out(p_account uuid, p_on date, p_currency text, p_kind text, p_amount numeric, p_rubric text, p_subject text, p_beneficiary text, p_justification text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.fin_accounts; v_id uuid;
begin
  select * into a from public.fin_accounts where id = p_account and archived_at is null;
  if not found or not (a.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_kind not in ('fixe', 'courante', 'ponctuelle') or p_on > current_date + 1 then raise exception 'invalid cell' using errcode = '23514'; end if;
  if char_length(btrim(coalesce(p_justification, ''))) < (case when p_rubric = 'autres' then 30 else 15 end) then raise exception 'say more about this expense' using errcode = '23514'; end if;
  if app.fin_month_closed(a.organization_id, p_on) then raise exception 'month closed' using errcode = 'P0001'; end if;
  v_id := app.fin_open_request(a, p_kind, p_rubric, p_subject, p_beneficiary, p_currency, p_amount, p_on, p_justification, null, false);
  update public.fin_requests set grid_on = p_on where id = v_id;
  return v_id;
end $$;

-- An expense typed in the grid can be changed, or taken back with a zero, until its first signature.
create function public.fin_grid_change(p_request uuid, p_amount numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.fin_requests; v_amount numeric := round(coalesce(p_amount, 0), 2);
begin
  select * into r from public.fin_requests where id = p_request for update;
  if not found or not (r.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if r.grid_on is null or r.status <> 'in_progress' or r.step > 0 or v_amount < 0 then raise exception 'this cell is locked' using errcode = '23514'; end if;
  if app.fin_month_closed(r.organization_id, r.grid_on) then raise exception 'month closed' using errcode = 'P0001'; end if;
  if v_amount = 0 then
    update public.fin_requests set status = 'rejected', reject_reason = 'Annulée avant vérification (grille)' where id = r.id;
    insert into public.fin_request_events (organization_id, request_id, action, actor, actor_name, round) values (r.organization_id, r.id, 'cancelled', (select auth.uid()), app.my_name(), r.round);
  elsif v_amount <> r.amount then
    update public.fin_requests set amount = v_amount, circuit = app.fin_circuit(r.organization_id, v_amount, r.currency) where id = r.id;
    insert into public.fin_request_events (organization_id, request_id, action, actor, actor_name, note, round)
    values (r.organization_id, r.id, 'changed', (select auth.uid()), app.my_name(), r.amount || ' → ' || v_amount || ' ' || r.currency, r.round);
  end if;
end $$;

-- Closing a month: expenses typed in its grid must be finished too, and the
-- totals of the day it was closed are kept.
create or replace function public.fin_close_month(p_organization_id uuid, p_month date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_month date := date_trunc('month', p_month)::date; v_id uuid; v_in numeric; v_out numeric;
begin
  if not (p_organization_id = any (app.permission_org_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_month + interval '1 month' > current_date then raise exception 'this month is not over yet' using errcode = '23514'; end if;
  if exists (select 1 from public.fin_entries e where e.organization_id = p_organization_id and e.status = 'pending' and e.entry_date >= v_month and e.entry_date < v_month + interval '1 month')
     or exists (select 1 from public.fin_requests r where r.organization_id = p_organization_id and r.status in ('in_progress', 'authorized') and r.grid_on >= v_month and r.grid_on < v_month + interval '1 month') then
    raise exception 'entries still wait for validation' using errcode = 'P0002';
  end if;
  select coalesce(round(sum(app.fin_usd(e.organization_id, e.amount, e.currency, e.entry_date)) filter (where e.direction = 'in'), 2), 0),
         coalesce(round(sum(app.fin_usd(e.organization_id, e.amount, e.currency, e.entry_date)) filter (where e.direction = 'out'), 2), 0) into v_in, v_out
  from public.fin_entries e where e.organization_id = p_organization_id and e.status = 'validated' and e.transfer_group is null and e.entry_date >= v_month and e.entry_date < v_month + interval '1 month'
    and e.category not in ('Solde d''ouverture', 'Change entrant', 'Change sortant', 'Transfert entrant', 'Transfert sortant');
  insert into public.fin_closings (organization_id, month, status, closed_by, closed_by_name, closed_at, income_usd, expense_usd)
  values (p_organization_id, v_month, 'closed', (select auth.uid()), app.my_name(), now(), v_in, v_out)
  on conflict (organization_id, month) do update set status = 'closed', closed_by = excluded.closed_by, closed_by_name = excluded.closed_by_name, closed_at = now(), income_usd = v_in, expense_usd = v_out,
                                                     reopened_by = null, reopened_by_name = null, reopened_at = null, reopen_reason = null
  where public.fin_closings.status = 'reopened'
  returning id into v_id;
  if v_id is null then raise exception 'this month is already closed' using errcode = '23514'; end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 6. The change planned for a scheduled cost, one year at a time. The requests
--    that open by themselves follow it.
-- ---------------------------------------------------------------------------
create function app.fin_item_amount(p_item public.fin_recurring_items, p_on date) returns numeric
language sql immutable set search_path = '' as $$
  select round(p_item.amount * (1 + coalesce((p_item.yearly_change ->> to_char(p_on, 'YYYY'))::numeric, 0) / 100), 2)
$$;
revoke all on function app.fin_item_amount(public.fin_recurring_items, date) from public;

create function public.fin_item_change(p_item uuid, p_year integer, p_percent numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_year not between 2020 and 2100 or p_percent is null or p_percent <= -100 or p_percent > 1000 then raise exception 'invalid change' using errcode = '23514'; end if;
  update public.fin_recurring_items i set yearly_change = case when round(p_percent, 2) = 0 then i.yearly_change - p_year::text else jsonb_set(i.yearly_change, array[p_year::text], to_jsonb(round(p_percent, 2))) end
  where i.id = p_item and i.organization_id = any (app.permission_org_ids('finance.manage'));
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;

create or replace function public.fin_generate_due(p_organization_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare it public.fin_recurring_items; a public.fin_accounts; v_lim date := current_date + 2; v_from date; d date; k integer; n integer := 0;
begin
  if not (p_organization_id = any (app.permission_org_ids('finance.view'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  for it in select * from public.fin_recurring_items where organization_id = p_organization_id and active
                                                       and coalesce(last_generated_on, current_date - 1) < v_lim for update loop
    v_from := coalesce(it.last_generated_on, current_date - 1) + 1;
    select * into a from public.fin_accounts where id = it.account_id;
    k := 0;
    loop
      d := case it.frequency when 'hebdo' then it.starts_on + 7 * k
                             else (it.starts_on + make_interval(months => k * case it.frequency when 'trimestriel' then 3 when 'annuel' then 12 else 1 end))::date end;
      exit when d > v_lim or k > 3000;
      if d >= v_from and not exists (select 1 from public.fin_requests r where r.recurring_item_id = it.id and r.due_on = d) then
        perform app.fin_open_request(a, it.expense_kind, it.rubric, it.label, null, it.currency, app.fin_item_amount(it, d), d,
                                     'Échéance du ' || to_char(d, 'DD/MM/YYYY') || '. Demande ouverte automatiquement 2 jours avant l''échéance.', it.id, true);
        n := n + 1;
      end if;
      k := k + 1;
    end loop;
    update public.fin_recurring_items set last_generated_on = v_lim where id = it.id;
  end loop;
  return n;
end $$;

-- A request can name the budgeted activity it pays for.
drop function public.fin_submit_request(uuid, text, text, text, text, numeric, date, text);
create function public.fin_submit_request(p_account uuid, p_rubric text, p_subject text, p_beneficiary text, p_currency text, p_amount numeric, p_due_on date, p_justification text, p_activity uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.fin_accounts; v_id uuid;
begin
  select * into a from public.fin_accounts where id = p_account and archived_at is null;
  if not found or not (a.branch_id = any (app.branch_ids('finance.request'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_rubric = 'autres' and char_length(btrim(coalesce(p_justification, ''))) < 30 then
    raise exception 'other expenses need a fuller justification' using errcode = '23514';
  end if;
  if p_activity is not null and not exists (select 1 from public.church_activities c where c.id = p_activity and c.organization_id = a.organization_id and c.status <> 'cancelled') then
    raise exception 'unknown activity' using errcode = '23514';
  end if;
  v_id := app.fin_open_request(a, 'ponctuelle', p_rubric, p_subject, p_beneficiary, p_currency, p_amount, p_due_on, p_justification, null, false);
  if p_activity is not null then update public.fin_requests set activity_id = p_activity where id = v_id; end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Projects: each progress step is kept with its comment; a correction says
--    why. Pledges: corrections are kept, an amount may still be "to confirm".
-- ---------------------------------------------------------------------------
create function app.fin_project_for(p_project uuid) returns public.fin_projects
language plpgsql security definer set search_path = '' as $$
declare q public.fin_projects;
begin
  select * into q from public.fin_projects where id = p_project for update;
  if not found or not (q.branch_id = any (app.branch_ids('finance.manage')) or q.branch_id = any (app.branch_ids('finance.authorize'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  return q;
end $$;
revoke all on function app.fin_project_for(uuid) from public;

create function public.fin_project_step(p_project uuid, p_percent integer, p_comment text, p_close boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare q public.fin_projects := app.fin_project_for(p_project); v_comment text := btrim(coalesce(p_comment, ''));
begin
  if q.status <> 'open' then raise exception 'this project is closed' using errcode = '23514'; end if;
  if p_percent not between 0 and 100 or char_length(v_comment) not between 1 and 1000 then raise exception 'a step needs a percentage and a comment' using errcode = '23514'; end if;
  update public.fin_projects set progress = p_percent,
    steps = q.steps || jsonb_build_array(jsonb_build_object('at', now(), 'by', app.my_name(), 'percent', p_percent, 'comment', case when p_close then 'Clôture : ' else '' end || v_comment)),
    status = case when p_close then 'closed' else 'open' end,
    closed_on = case when p_close then current_date end, closed_by_name = case when p_close then app.my_name() end, closing_note = case when p_close then v_comment end
  where id = q.id;
end $$;

create function public.fin_project_correct(p_project uuid, p_index integer, p_percent integer, p_comment text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare q public.fin_projects := app.fin_project_for(p_project); s jsonb; v_comment text := btrim(coalesce(p_comment, '')); v_reason text := btrim(coalesce(p_reason, ''));
begin
  s := case when p_index >= 0 then q.steps -> p_index end;
  if s is null or p_percent not between 0 and 100 or v_comment = '' or v_reason = '' or char_length(v_comment) > 1000 or char_length(v_reason) > 300 then raise exception 'a correction needs its reason' using errcode = '23514'; end if;
  s := s || jsonb_build_object('percent', p_percent, 'comment', v_comment,
         'corrections', coalesce(s -> 'corrections', '[]') || jsonb_build_array(jsonb_build_object('at', now(), 'by', app.my_name(), 'percent', s -> 'percent', 'comment', s -> 'comment', 'reason', v_reason)));
  update public.fin_projects set steps = jsonb_set(q.steps, array[p_index::text], s), progress = case when p_index = jsonb_array_length(q.steps) - 1 then p_percent else progress end where id = q.id;
end $$;

create function app.fin_pledge_for(p_pledge uuid) returns public.fin_pledges
language plpgsql security definer set search_path = '' as $$
declare g public.fin_pledges;
begin
  select * into g from public.fin_pledges where id = p_pledge for update;
  if not found or not exists (select 1 from public.fin_projects q where q.id = g.project_id and (q.branch_id = any (app.branch_ids('finance.enter')) or q.branch_id = any (app.branch_ids('finance.manage')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return g;
end $$;
revoke all on function app.fin_pledge_for(uuid) from public;

-- What a pledger has handed over, validated or waiting, in the project's currency.
create function app.fin_pledge_paid(p_pledge uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(round(sum(case when e.currency = q.currency then e.amount when q.currency = 'USD' then e.amount / app.fin_rate(e.organization_id, e.entry_date) else e.amount * app.fin_rate(e.organization_id, e.entry_date) end), 2), 0)
  from public.fin_entries e join public.fin_pledges g on g.id = e.pledge_id join public.fin_projects q on q.id = g.project_id where e.pledge_id = p_pledge and e.status <> 'rejected' and e.direction = 'in'
$$;
revoke all on function app.fin_pledge_paid(uuid) from public;

create function public.fin_pledge_change(p_pledge uuid, p_name text, p_amount numeric, p_phone text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare g public.fin_pledges := app.fin_pledge_for(p_pledge); v_amount numeric := round(coalesce(p_amount, 0), 2); v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_amount < 0 or (v_amount > 0 and v_amount < app.fin_pledge_paid(g.id)) then raise exception 'less than what is already paid' using errcode = 'P0005'; end if;
  update public.fin_pledges set pledger_name = btrim(p_name), phone = nullif(btrim(coalesce(p_phone, '')), ''), amount = v_amount,
    history = case when v_amount <> g.amount then g.history || jsonb_build_array(jsonb_build_object('at', now(), 'by', app.my_name(), 'from', g.amount, 'to', v_amount, 'reason', v_reason)) else g.history end
  where id = g.id;
end $$;

-- Back to "to confirm": the pledgers who have not settled their amount yet.
create function public.fin_pledges_unconfirm(p_project uuid, p_pledges uuid[], p_reason text) returns integer
language plpgsql security definer set search_path = '' as $$
declare g public.fin_pledges; v_id uuid; n integer := 0;
begin
  foreach v_id in array coalesce(p_pledges, '{}') loop
    g := app.fin_pledge_for(v_id);
    if g.project_id = p_project and g.amount > 0 then
      update public.fin_pledges set amount = 0, history = g.history || jsonb_build_array(jsonb_build_object('at', now(), 'by', app.my_name(), 'from', g.amount, 'to', 0, 'reason', nullif(btrim(coalesce(p_reason, '')), ''))) where id = g.id;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- The name leaves the list and the notes of the journal; the amounts stay.
create function public.fin_pledge_anonymise(p_pledge uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare g public.fin_pledges := app.fin_pledge_for(p_pledge); v_name text;
begin
  if g.anonymous then return g.pledger_name; end if;
  perform 1 from public.fin_projects where id = g.project_id for update;
  select 'Anonyme ' || coalesce(max(nullif(regexp_replace(x.pledger_name, '\D', '', 'g'), '')::integer), 0) + 1 into v_name from public.fin_pledges x where x.project_id = g.project_id and x.anonymous;
  perform set_config('app.fin_import', 'on', true);
  update public.fin_entries set note = replace(note, g.pledger_name, v_name), person_id = null where pledge_id = g.id;
  perform set_config('app.fin_import', 'off', true);
  update public.fin_pledges set pledger_name = v_name, phone = null, person_id = null, anonymous = true where id = g.id;
  return v_name;
end $$;

create or replace function public.fin_projects_report(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as (select unnest(app.branch_ids('finance.view')) as id where app.is_active() and p_organization_id = any (app.org_ids())),
       v as (select x.id, x.project_id, x.pledge_id, x.status, x.entry_date, x.entered_by, x.created_at,
                    case when x.currency = q.currency then x.amount when q.currency = 'USD' then x.amount / app.fin_rate(p_organization_id, x.entry_date) else x.amount * app.fin_rate(p_organization_id, x.entry_date) end as value,
                    app.fin_usd(x.organization_id, x.amount, x.currency, x.entry_date) as usd
             from public.fin_entries x join public.fin_projects q on q.id = x.project_id
             where x.organization_id = p_organization_id and x.direction = 'in' and x.status <> 'rejected' and x.branch_id in (select id from scope))
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'name', q.name, 'category', q.category, 'description', q.description, 'target', q.target_amount, 'currency', q.currency, 'lead_name', q.lead_name,
      'starts_on', q.starts_on, 'ends_on', q.ends_on, 'status', q.status, 'progress', q.progress, 'account_id', q.account_id,
      'steps', q.steps, 'closed_on', q.closed_on, 'closed_by_name', q.closed_by_name, 'closing_note', q.closing_note,
      'collected', (select coalesce(round(sum(v.value), 2), 0) from v where v.project_id = q.id and v.status = 'validated'),
      'pending', (select count(*) from v where v.project_id = q.id and v.status = 'pending'),
      'pending_amount', (select coalesce(round(sum(v.value), 2), 0) from v where v.project_id = q.id and v.status = 'pending'),
      'months', (select coalesce(jsonb_object_agg(m.month, m.usd), '{}') from (select to_char(v.entry_date, 'YYYY-MM') as month, round(sum(v.usd), 2) as usd from v where v.project_id = q.id and v.status = 'validated' group by 1) m),
      'pledges', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.pledger_name, 'phone', g.phone, 'amount', g.amount, 'pledged_on', g.pledged_on, 'anonymous', g.anonymous, 'history', g.history,
                         'paid', (select coalesce(round(sum(v.value), 2), 0) from v where v.pledge_id = g.id and v.status = 'validated'),
                         'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'on', v.entry_date, 'amount', round(v.value, 2), 'status', v.status, 'entered_by', v.entered_by) order by v.entry_date, v.created_at), '[]') from v where v.pledge_id = g.id)
                         ) order by g.pledger_name), '[]'::jsonb)
                  from public.fin_pledges g where g.project_id = q.id)
    ) order by q.status desc, q.created_at), '[]'::jsonb)
  from public.fin_projects q where q.organization_id = p_organization_id and q.branch_id in (select id from scope)
$$;

-- ---------------------------------------------------------------------------
-- 8. The books of a period in one call: everything the budget, the report, the
--    forecast and their charts are worked out from.
--    An expense paid for an activity counts under "act"; a scheduled cost or a
--    fixed charge under "rec"; otherwise under its own heading.
-- ---------------------------------------------------------------------------
create function public.fin_book(p_organization_id uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as materialized (select unnest(app.branch_ids('finance.view')) as id where app.is_active() and p_organization_id = any (app.org_ids())),
       e as materialized (
         select x.id, x.entry_date, x.direction, x.currency, x.amount, x.category, x.rubric, x.item_label, x.note, x.unjustified, x.explanation, x.account_id, x.project_id, r.recurring_item_id,
                app.fin_usd(x.organization_id, x.amount, x.currency, x.entry_date) as usd,
                case when x.direction = 'in' then x.category
                     when a.kind = 'project' then 'project'
                     when r.activity_id is not null then 'act'
                     when r.recurring_item_id is not null or x.rubric = 'fixes' then 'rec'
                     when x.rubric is not null then x.rubric
                     when x.category = 'Coût fixe' then 'rec' else 'oth' end as key
         from public.fin_entries x join public.fin_accounts a on a.id = x.account_id left join public.fin_requests r on r.id = x.request_id
         where x.organization_id = p_organization_id and x.status = 'validated' and x.branch_id in (select id from scope) and x.entry_date between p_from and p_to
           and x.transfer_group is null and x.category not in ('Solde d''ouverture', 'Change entrant', 'Change sortant', 'Transfert entrant', 'Transfert sortant')),
       daily as materialized (
         select x.account_id, x.currency, x.entry_date, sum(case when x.direction = 'in' then x.amount else -x.amount end) as moved
         from public.fin_entries x where x.organization_id = p_organization_id and x.status = 'validated' and x.branch_id in (select id from scope) and x.entry_date <= p_to group by 1, 2, 3)
  select jsonb_build_object(
    'allowed', exists (select 1 from scope),
    'rate', app.fin_rate(p_organization_id, current_date),
    'cells', (select coalesce(jsonb_agg(jsonb_build_object('month', c.month, 'direction', c.direction, 'key', c.key, 'rubric', c.rubric, 'category', c.category, 'project', c.project_id, 'account', c.account_id, 'usd', c.usd)), '[]')
              from (select to_char(entry_date, 'YYYY-MM') as month, direction, key, rubric, category, project_id, account_id, round(sum(usd), 6) as usd from e group by 1, 2, 3, 4, 5, 6, 7) c),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('on', d.entry_date, 'income', d.i, 'expense', d.o) order by d.entry_date), '[]')
             from (select entry_date, round(coalesce(sum(usd) filter (where direction = 'in'), 0), 2) as i, round(coalesce(sum(usd) filter (where direction = 'out'), 0), 2) as o from e group by 1) d),
    'tops', (select coalesce(jsonb_agg(jsonb_build_object('key', t.key, 'label', t.label, 'usd', t.usd) order by t.key, t.usd desc), '[]')
             from (select key, label, round(sum(usd), 2) as usd, row_number() over (partition by key order by sum(usd) desc) as n
                   from (select key, usd, coalesce(nullif(item_label, ''), nullif(left(split_part(note, ' · ', 1), 40), ''), category) as label from e where direction = 'out') z group by key, label) t where t.n <= 2),
    'largest', (select coalesce(jsonb_agg(t order by t.usd desc), '[]') from (select entry_date, category, rubric, note, currency, amount, round(usd, 2) as usd from e where direction = 'out' order by usd desc limit 10) t),
    'unexplained', (select coalesce(jsonb_agg(t order by t.entry_date), '[]') from (select id, entry_date, key, category, rubric, note, currency, amount, account_id, round(usd, 2) as usd from e where direction = 'out' and unjustified) t),
    'explained', (select coalesce(jsonb_agg(t order by t.entry_date), '[]') from (select id, entry_date, rubric, explanation, currency, amount, round(usd, 2) as usd from e where explanation is not null) t),
    'items', (select coalesce(jsonb_object_agg(i.recurring_item_id, i.amount), '{}') from (select recurring_item_id, sum(amount) as amount from e where recurring_item_id is not null group by 1) i),
    'committed', (select coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'activity', c.activity_id, 'usd', c.usd)), '[]')
                  from (select r.kind, r.activity_id, round(sum(app.fin_usd(r.organization_id, r.amount, r.currency, current_date)), 2) as usd from public.fin_requests r
                        where r.organization_id = p_organization_id and r.branch_id in (select id from scope) and r.status in ('in_progress', 'authorized') and coalesce(r.due_on, r.created_at::date) between p_from and p_to group by 1, 2) c),
    'balances', (select coalesce(jsonb_agg(jsonb_build_object('account', b.account_id, 'currency', b.currency, 'before', b.b0, 'after', b.b1)), '[]')
                 from (select account_id, currency, coalesce(sum(moved) filter (where entry_date < p_from), 0) as b0, sum(moved) as b1 from daily group by 1, 2) b),
    'line', (select coalesce(jsonb_agg(jsonb_build_object('on', p.d, 'usd', (select coalesce(round(sum(app.fin_usd(p_organization_id, s.m, s.currency, p.d)), 2), 0)
                                                                             from (select currency, sum(moved) as m from daily where entry_date <= p.d group by 1) s)) order by p.d), '[]')
             from (select distinct p_from + round(n * (p_to - p_from) / 11.0)::integer as d from generate_series(0, 11) n) p)
  )
$$;

-- ---------------------------------------------------------------------------
-- 9. Comments of the report, and who can do what in the finances
-- ---------------------------------------------------------------------------
create function public.fin_report_comment(p_organization_id uuid, p_from date, p_to date, p_key text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  if not (p_organization_id = any (app.permission_org_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if v_body is null then
    delete from public.fin_report_comments where organization_id = p_organization_id and from_on = p_from and to_on = p_to and line_key = p_key;
  else
    insert into public.fin_report_comments (organization_id, from_on, to_on, line_key, body, written_by_name) values (p_organization_id, p_from, p_to, p_key, v_body, app.my_name())
    on conflict (organization_id, from_on, to_on, line_key) do update set body = excluded.body, written_by_name = excluded.written_by_name;
  end if;
end $$;

create function public.fin_team_rights(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with ok as (select 1 where p_organization_id = any (app.permission_org_ids('finance.view'))),
       r as (select x.id, x.code, x.name, array_agg(replace(p.permission_code, 'finance.', '') order by p.permission_code) as rights
             from public.roles x join public.role_permissions p on p.role_id = x.id and p.permission_code like 'finance.%'
             where exists (select 1 from ok) and x.archived_at is null and (x.organization_id is null or x.organization_id = p_organization_id) and x.max_scope <> 'platform' group by x.id),
       h as (select s.role_id, coalesce(nullif(btrim(f.display_name), ''), 'Utilisateur') as name from public.role_assignments s join public.profiles f on f.id = s.profile_id
             where s.organization_id = p_organization_id and s.revoked_at is null and s.valid_from <= now() and (s.valid_to is null or s.valid_to > now()))
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'rights', r.rights, 'people', (select coalesce(jsonb_agg(distinct h.name), '[]') from h where h.role_id = r.id)) order by cardinality(r.rights) desc, r.code), '[]') from r
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'fin_record_collection(uuid, date, text, text, text, jsonb, integer, text)', 'fin_cancel_collection(uuid)', 'fin_cancel_entry(uuid)',
    'fin_record_count(uuid, date, text, numeric, text, text, jsonb)', 'fin_regularise_count(uuid)', 'fin_explain_entry(uuid, text, text, text)',
    'fin_grid(uuid, date, text)', 'fin_grid_in(uuid, date, text, text, numeric)', 'fin_grid_out(uuid, date, text, text, numeric, text, text, text, text)', 'fin_grid_change(uuid, numeric)',
    'fin_item_change(uuid, integer, numeric)', 'fin_submit_request(uuid, text, text, text, text, numeric, date, text, uuid)',
    'fin_project_step(uuid, integer, text, boolean)', 'fin_project_correct(uuid, integer, integer, text, text)', 'fin_pledge_change(uuid, text, numeric, text, text)',
    'fin_pledges_unconfirm(uuid, uuid[], text)', 'fin_pledge_anonymise(uuid)', 'fin_book(uuid, date, date)', 'fin_report_comment(uuid, date, date, text, text)', 'fin_team_rights(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
