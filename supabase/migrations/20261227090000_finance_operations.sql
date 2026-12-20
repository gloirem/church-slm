-- EYANO Church OS · Division 07, operations: income sheets by service,
-- disbursement requests with their approval circuit, scheduled costs that open
-- their own request two days before they fall due, transfers and exchanges.
-- Modelled on the church's earlier finance tool; nobody signs a request twice.

create function app.my_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(btrim(p.display_name), '') from public.profiles p where p.id = (select auth.uid())), 'Utilisateur')
$$;
revoke all on function app.my_name() from public;

create function app.fin_balance(p_account uuid, p_currency text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when e.direction = 'in' then e.amount else -e.amount end), 0)
  from public.fin_entries e where e.account_id = p_account and e.currency = p_currency and e.status = 'validated'
$$;
revoke all on function app.fin_balance(uuid, text) from public;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.fin_settings (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations (id),
  usd_low         numeric(14, 2) not null default 50,
  usd_high        numeric(14, 2) not null default 1000,
  cdf_low         numeric(14, 2) not null default 150000,
  cdf_high        numeric(14, 2) not null default 3000000,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  check (usd_low > 0 and cdf_low > 0 and usd_high > usd_low and cdf_high > cdf_low)
);

create table public.fin_collections (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  account_id       uuid not null,
  received_on      date not null,
  occasion         text not null check (occasion in ('Culte du dimanche', 'Culte de semaine', 'Veillée de prière', 'Culte spécial', 'Hors culte', 'Autre')),
  witness          text check (witness is null or char_length(witness) <= 120),
  handed_by        text check (handed_by is null or char_length(handed_by) <= 160),
  recorded_by      uuid,
  recorded_by_name text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, account_id) references public.fin_accounts (organization_id, id)
);
create index fin_collections_org_date_idx on public.fin_collections (organization_id, received_on desc);

create table public.fin_requests (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid not null,
  account_id        uuid not null,
  reference         text not null,
  kind              text not null default 'ponctuelle' check (kind in ('fixe', 'courante', 'ponctuelle')),
  rubric            text not null check (rubric in ('fixes', 'dimes', 'dpast', 'social', 'culte', 'logis', 'admin', 'prog', 'constr', 'autres')),
  subject           text not null check (char_length(btrim(subject)) between 1 and 160),
  beneficiary       text check (beneficiary is null or char_length(beneficiary) <= 160),
  currency          text not null check (currency in ('USD', 'CDF')),
  amount            numeric(14, 2) not null check (amount > 0),
  due_on            date,
  justification     text not null check (char_length(justification) between 15 and 600),
  recurring_item_id uuid,
  auto              boolean not null default false,
  circuit           smallint[] not null check (cardinality(circuit) between 1 and 4),
  step              smallint not null default 0,
  status            text not null default 'in_progress' check (status in ('in_progress', 'authorized', 'paid', 'rejected')),
  requested_by      uuid,
  requested_by_name text,
  reject_reason     text check (reject_reason is null or char_length(reject_reason) <= 300),
  paid_on           date,
  paid_by           uuid,
  entry_id          uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  unique (organization_id, reference),
  unique (organization_id, recurring_item_id, due_on),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, account_id) references public.fin_accounts (organization_id, id),
  foreign key (organization_id, recurring_item_id) references public.fin_recurring_items (organization_id, id),
  foreign key (organization_id, entry_id) references public.fin_entries (organization_id, id)
);
create index fin_requests_org_status_idx on public.fin_requests (organization_id, status, created_at desc);

create table public.fin_request_events (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  request_id      uuid not null,
  action          text not null check (action in ('submitted', 'generated', 'approved', 'rejected', 'paid')),
  step_code       smallint,
  actor           uuid,
  actor_name      text,
  note            text check (note is null or char_length(note) <= 300),
  created_at      timestamptz not null default now(),
  foreign key (organization_id, request_id) references public.fin_requests (organization_id, id)
);
create index fin_request_events_request_idx on public.fin_request_events (request_id, created_at);
create index fin_request_events_org_idx on public.fin_request_events (organization_id);

alter table public.fin_entries
  add column collection_id uuid,
  add column request_id uuid,
  add foreign key (organization_id, collection_id) references public.fin_collections (organization_id, id),
  add foreign key (organization_id, request_id) references public.fin_requests (organization_id, id);
create index fin_entries_collection_idx on public.fin_entries (collection_id) where collection_id is not null;
create index fin_entries_transfer_idx on public.fin_entries (organization_id, transfer_group) where transfer_group is not null;

-- The entry guard now also writes the names shown in the journal.
create or replace function app.guard_fin_entry() returns trigger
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
      new.validated_by := (select auth.uid()); new.validated_by_name := app.my_name(); new.validated_at := now();
    end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['fin_settings', 'fin_collections', 'fin_requests', 'fin_request_events'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    if t <> 'fin_request_events' then
      execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
      execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
    end if;
  end loop;
end $$;
create trigger fin_request_events_append_only before update or delete on public.fin_request_events
  for each row execute function app.append_only();
grant insert, update on public.fin_settings to authenticated;

-- Reading needs finance.view. Sheets, requests and their history are written
-- only through the functions below, which check each step's own permission.
create policy fin_settings_select on public.fin_settings for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.view'))::uuid[]));
create policy fin_settings_insert on public.fin_settings for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));
create policy fin_settings_update on public.fin_settings for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('finance.manage'))::uuid[]));
create policy fin_collections_select on public.fin_collections for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.view'))::uuid[]));
create policy fin_requests_select on public.fin_requests for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('finance.view'))::uuid[]));
create policy fin_request_events_select on public.fin_request_events for select to authenticated
  using (exists (select 1 from public.fin_requests r where r.id = request_id));

-- ---------------------------------------------------------------------------
-- Income sheet: what was received at a service or outside one, by category,
-- in dollars and in francs. Each amount becomes an entry awaiting validation.
-- ---------------------------------------------------------------------------
create function public.fin_record_collection(p_account uuid, p_received_on date, p_occasion text, p_witness text, p_handed_by text, p_lines jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a public.fin_accounts; v_id uuid; l jsonb; v_amount numeric; n integer := 0;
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
  insert into public.fin_collections (organization_id, branch_id, account_id, received_on, occasion, witness, handed_by, recorded_by, recorded_by_name)
  values (a.organization_id, a.branch_id, a.id, p_received_on, p_occasion, v_witness, v_handed, (select auth.uid()), app.my_name()) returning id into v_id;
  for l in select * from jsonb_array_elements(p_lines) loop
    v_amount := round((l ->> 'amount')::numeric, 2);
    if (l ->> 'category') not in ('Dîme', 'Offrande', 'Action de grâce', 'Offrande spéciale', 'Construction', 'Offrande spéciale construction', 'Don', 'Autre contribution') then
      raise exception 'unknown income category' using errcode = '23514';
    end if;
    insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, service_label, note, collection_id)
    values (a.organization_id, a.branch_id, a.id, p_received_on, 'in', l ->> 'currency', v_amount, l ->> 'category', p_occasion,
            nullif(concat_ws(' · ', 'Témoin : ' || v_witness, 'Remis par : ' || v_handed), ''), v_id);
    n := n + 1;
  end loop;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Transfer between accounts, or exchange between dollars and francs. The two
-- entries share a group and are validated or rejected together.
-- ---------------------------------------------------------------------------
create function public.fin_transfer(p_from uuid, p_to uuid, p_on date, p_from_currency text, p_amount numeric, p_to_currency text, p_rate numeric, p_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  f public.fin_accounts; t public.fin_accounts; v_group text := gen_random_uuid()::text; v_out numeric := round(p_amount, 2); v_in numeric;
  v_exchange boolean := p_from_currency <> p_to_currency; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into f from public.fin_accounts where id = p_from and archived_at is null;
  if not found or not (f.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into t from public.fin_accounts where id = p_to and archived_at is null and organization_id = f.organization_id;
  if not found or not (t.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_from = p_to and not v_exchange then raise exception 'choose another account or another currency' using errcode = '23514'; end if;
  if v_out is null or v_out <= 0 then raise exception 'invalid amount' using errcode = '23514'; end if;
  if v_exchange then
    if p_rate is null or p_rate <= 0 then raise exception 'invalid rate' using errcode = '23514'; end if;
    v_in := case when p_from_currency = 'USD' then round(v_out * p_rate) else round(v_out / p_rate, 2) end;
    if v_in <= 0 then raise exception 'invalid amount' using errcode = '23514'; end if;
  else
    v_in := v_out;
  end if;
  if app.fin_balance(f.id, p_from_currency) < v_out then raise exception 'insufficient balance' using errcode = 'P0001'; end if;
  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, note, transfer_group) values
    (f.organization_id, f.branch_id, f.id, p_on, 'out', p_from_currency, v_out, case when v_exchange then 'Change sortant' else 'Transfert sortant' end,
     concat_ws(' · ', 'Vers ' || t.name, case when v_exchange then 'taux ' || p_rate::text end, v_note), v_group),
    (f.organization_id, t.branch_id, t.id, p_on, 'in', p_to_currency, v_in, case when v_exchange then 'Change entrant' else 'Transfert entrant' end,
     concat_ws(' · ', 'De ' || f.name, case when v_exchange then 'taux ' || p_rate::text end, v_note), v_group);
  return v_group;
end $$;

-- ---------------------------------------------------------------------------
-- Disbursement requests
-- ---------------------------------------------------------------------------
create function app.fin_circuit(p_org uuid, p_amount numeric, p_currency text) returns smallint[]
language sql stable security definer set search_path = '' as $$
  select case when p_amount < x.low then array[0]::smallint[] when p_amount >= x.high then array[0, 1, 2, 3]::smallint[] else array[0, 1, 2]::smallint[] end
  from (select case when p_currency = 'USD' then coalesce(s.usd_low, 50) else coalesce(s.cdf_low, 150000) end as low,
               case when p_currency = 'USD' then coalesce(s.usd_high, 1000) else coalesce(s.cdf_high, 3000000) end as high
        from (select 1) one left join public.fin_settings s on s.organization_id = p_org) x
$$;
revoke all on function app.fin_circuit(uuid, numeric, text) from public;

create function app.fin_open_request(p_account public.fin_accounts, p_kind text, p_rubric text, p_subject text, p_beneficiary text, p_currency text, p_amount numeric,
                                     p_due_on date, p_justification text, p_item uuid, p_auto boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_seq integer; v_year text := to_char(current_date, 'YYYY'); v_who text := case when p_auto then 'Système' else app.my_name() end;
begin
  perform pg_advisory_xact_lock(hashtext('fin_request:' || p_account.organization_id::text));
  select coalesce(max(substring(r.reference from '[0-9]+$')::integer), 0) + 1 into v_seq
  from public.fin_requests r where r.organization_id = p_account.organization_id and r.reference like 'DD-' || v_year || '-%';
  insert into public.fin_requests (organization_id, branch_id, account_id, reference, kind, rubric, subject, beneficiary, currency, amount, due_on, justification,
                                   recurring_item_id, auto, circuit, requested_by, requested_by_name)
  values (p_account.organization_id, p_account.branch_id, p_account.id, 'DD-' || v_year || '-' || lpad(v_seq::text, 4, '0'), p_kind, p_rubric, btrim(p_subject),
          nullif(btrim(coalesce(p_beneficiary, '')), ''), p_currency, round(p_amount, 2), p_due_on, btrim(p_justification), p_item, p_auto,
          app.fin_circuit(p_account.organization_id, round(p_amount, 2), p_currency), case when p_auto then null else (select auth.uid()) end, v_who)
  returning id into v_id;
  insert into public.fin_request_events (organization_id, request_id, action, actor, actor_name)
  values (p_account.organization_id, v_id, case when p_auto then 'generated' else 'submitted' end, case when p_auto then null else (select auth.uid()) end, v_who);
  return v_id;
end $$;
revoke all on function app.fin_open_request(public.fin_accounts, text, text, text, text, text, numeric, date, text, uuid, boolean) from public;

create function public.fin_submit_request(p_account uuid, p_rubric text, p_subject text, p_beneficiary text, p_currency text, p_amount numeric, p_due_on date, p_justification text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.fin_accounts;
begin
  select * into a from public.fin_accounts where id = p_account and archived_at is null;
  if not found or not (a.branch_id = any (app.branch_ids('finance.request'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_rubric = 'autres' and char_length(btrim(coalesce(p_justification, ''))) < 30 then
    raise exception 'other expenses need a fuller justification' using errcode = '23514';
  end if;
  return app.fin_open_request(a, 'ponctuelle', p_rubric, p_subject, p_beneficiary, p_currency, p_amount, p_due_on, p_justification, null, false);
end $$;

create function public.fin_sign_request(p_request uuid, p_decision text, p_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare r public.fin_requests; v_code smallint; v_perm text; v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_status text;
begin
  select * into r from public.fin_requests where id = p_request for update;
  if not found or not (r.organization_id = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if r.status <> 'in_progress' then raise exception 'this request is no longer awaiting a signature' using errcode = '23514'; end if;
  v_code := r.circuit[r.step + 1];
  v_perm := case v_code when 0 then 'finance.validate' when 1 then 'finance.approve' else 'finance.authorize' end;
  if not (r.branch_id = any (app.branch_ids(v_perm))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if exists (select 1 from public.fin_request_events e where e.request_id = r.id and e.action = 'approved' and e.actor = (select auth.uid())) then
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
  insert into public.fin_request_events (organization_id, request_id, action, step_code, actor, actor_name, note)
  values (r.organization_id, r.id, p_decision, v_code, (select auth.uid()), app.my_name(), v_note);
  return v_status;
end $$;

create function public.fin_pay_request(p_request uuid, p_on date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.fin_requests; v_entry uuid; v_on date := coalesce(p_on, current_date);
begin
  select * into r from public.fin_requests where id = p_request for update;
  if not found or not (r.branch_id = any (app.branch_ids('finance.enter'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if r.status <> 'authorized' then raise exception 'this request is not authorized for payment' using errcode = '23514'; end if;
  if v_on > current_date + 1 then raise exception 'a payment cannot be dated in the future' using errcode = '23514'; end if;
  if app.fin_balance(r.account_id, r.currency) < r.amount then raise exception 'insufficient balance' using errcode = 'P0001'; end if;
  perform set_config('app.fin_import', 'on', true);
  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, rubric, item_label, note, status,
                                  entered_by, entered_by_name, validated_by_name, validated_at, source, request_id)
  values (r.organization_id, r.branch_id, r.account_id, v_on, 'out', r.currency, r.amount,
          case r.kind when 'fixe' then 'Coût fixe' when 'courante' then 'Dépense courante' else 'Dépense ponctuelle' end, r.rubric,
          case when r.recurring_item_id is not null then r.subject end, r.subject || ' (' || r.reference || ')', 'validated',
          (select auth.uid()), app.my_name(), 'Circuit d''approbation', now(), 'app', r.id)
  returning id into v_entry;
  perform set_config('app.fin_import', 'off', true);
  update public.fin_requests set status = 'paid', paid_on = v_on, paid_by = (select auth.uid()), entry_id = v_entry where id = r.id;
  insert into public.fin_request_events (organization_id, request_id, action, actor, actor_name) values (r.organization_id, r.id, 'paid', (select auth.uid()), app.my_name());
  return v_entry;
end $$;

-- Scheduled costs open their own request two days before they fall due.
-- Running it twice opens nothing twice.
create function public.fin_generate_due(p_organization_id uuid)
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
        perform app.fin_open_request(a, it.expense_kind, it.rubric, it.label, null, it.currency, it.amount, d,
                                     'Échéance du ' || to_char(d, 'DD/MM/YYYY') || '. Demande ouverte automatiquement 2 jours avant l''échéance.', it.id, true);
        n := n + 1;
      end if;
      k := k + 1;
    end loop;
    update public.fin_recurring_items set last_generated_on = v_lim where id = it.id;
  end loop;
  return n;
end $$;

revoke all on function public.fin_record_collection(uuid, date, text, text, text, jsonb), public.fin_transfer(uuid, uuid, date, text, numeric, text, numeric, text),
  public.fin_submit_request(uuid, text, text, text, text, numeric, date, text), public.fin_sign_request(uuid, text, text), public.fin_pay_request(uuid, date),
  public.fin_generate_due(uuid) from public, anon;
grant execute on function public.fin_record_collection(uuid, date, text, text, text, jsonb), public.fin_transfer(uuid, uuid, date, text, numeric, text, numeric, text),
  public.fin_submit_request(uuid, text, text, text, text, numeric, date, text), public.fin_sign_request(uuid, text, text), public.fin_pay_request(uuid, date),
  public.fin_generate_due(uuid) to authenticated;
