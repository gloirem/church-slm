-- EYANO Church OS · The church's assets and their upkeep, as in its own tool:
-- inventory, preventive maintenance by calendar or by meter, breakdowns and
-- repairs, meter readings and fuel, spare parts, and money asked from finance.
-- There is one register, `gov_assets`: governance keeps titles and insurance on
-- it, logistics keeps the rest.

alter table public.gov_assets drop constraint gov_assets_reference_check;
alter table public.gov_assets add constraint gov_assets_reference_check check (reference ~ '^(AST|PAT)-[0-9]{4}$');
alter table public.gov_assets
  add column kind text check (kind in ('sound', 'instrument', 'it', 'energy', 'cooling', 'furniture', 'vehicle', 'building', 'kitchen', 'other')),
  add column state text check (state in ('new', 'ordered', 'good', 'worn', 'broken', 'out_of_service', 'lost', 'sold')),
  add column ministry_id uuid,
  add column lead text check (lead is null or char_length(lead) <= 160),
  add column brand text check (brand is null or char_length(brand) <= 160),
  add column model text check (model is null or char_length(model) <= 200),
  add column serial text check (serial is null or char_length(serial) <= 120),
  add column quantity integer not null default 1 check (quantity between 1 and 100000),
  add column supplier text check (supplier is null or char_length(supplier) <= 160),
  add column warranty_until date,
  add column life_years integer check (life_years is null or life_years between 1 and 100),
  add column power text check (power is null or char_length(power) <= 120),
  add column tank_litres numeric(10, 1) check (tank_litres is null or tank_litres between 0 and 100000),
  add column meter_unit text check (meter_unit in ('h', 'km')),
  add column meter_start numeric(12, 1) check (meter_start is null or meter_start >= 0),
  add column meter_since date,
  add column source_key text,
  add constraint gov_assets_ministry_fkey foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  add constraint gov_assets_meter_check check ((meter_unit is null) = (meter_start is null) and (meter_unit is null) = (meter_since is null)),
  add constraint gov_assets_source_key unique (organization_id, source_key);
create index gov_assets_ministry_idx on public.gov_assets (ministry_id) where ministry_id is not null;

update public.gov_assets set
  kind = case category when 'building' then 'building' when 'land' then 'building' when 'vehicle' then 'vehicle' when 'furniture' then 'furniture' when 'technology' then 'it' else 'other' end,
  state = case when status = 'disposed' then 'sold' when status = 'under_repair' then 'broken' when condition = 'out_of_service' then 'out_of_service' when condition in ('fair', 'poor') then 'worn' else 'good' end;
alter table public.gov_assets alter column kind set not null, alter column state set not null;

-- Governance names an asset's category, condition and use; logistics one kind and
-- one state. Whichever side is changed, the other follows.
create function app.asset_words() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.state is not null and (tg_op = 'INSERT' or new.state is distinct from old.state) then
    new.condition := case new.state when 'worn' then 'fair' when 'broken' then 'poor' when 'out_of_service' then 'out_of_service' else 'good' end;
    new.status := case when new.state in ('lost', 'sold') then 'disposed' when new.state = 'broken' then 'under_repair' when new.state = 'ordered' then 'in_store' else 'in_use' end;
  elsif tg_op = 'INSERT' or (new.condition, new.status) is distinct from (old.condition, old.status) then
    new.state := case when new.status = 'disposed' then 'sold' when new.status = 'under_repair' then 'broken' when new.condition = 'out_of_service' then 'out_of_service'
                      when new.condition in ('fair', 'poor') then 'worn' else 'good' end;
  end if;
  new.disposed_on := case when new.status = 'disposed' then coalesce(new.disposed_on, current_date) end;
  if new.kind is not null and (tg_op = 'INSERT' or new.kind is distinct from old.kind) then
    new.category := case new.kind when 'building' then case when new.category = 'land' then 'land' else 'building' end when 'vehicle' then 'vehicle' when 'furniture' then 'furniture'
                                  when 'it' then 'technology' when 'other' then case when new.category in ('infrastructure', 'equipment', 'other') then new.category else 'other' end else 'equipment' end;
  elsif tg_op = 'INSERT' or new.category is distinct from old.category then
    new.kind := case new.category when 'building' then 'building' when 'land' then 'building' when 'vehicle' then 'vehicle' when 'furniture' then 'furniture' when 'technology' then 'it' else 'other' end;
  end if;
  return new;
end $$;
create trigger asset_words before insert or update on public.gov_assets for each row execute function app.asset_words();

create table public.asset_photos (
  asset_id        uuid primary key,
  organization_id uuid not null references public.organizations (id),
  data            text not null check (data like 'data:image/jpeg;base64,%' and char_length(data) <= 500000),
  foreign key (organization_id, asset_id) references public.gov_assets (organization_id, id) on delete cascade
);
create index asset_photos_org_idx on public.asset_photos (organization_id);

create table public.asset_plans (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  asset_id        uuid not null,
  label           text not null check (char_length(btrim(label)) between 2 and 200),
  every           integer check (every is null or every between 1 and 120),
  unit            text not null default 'month' check (unit in ('day', 'week', 'month', 'year')),
  every_meter     integer check (every_meter is null or every_meter between 1 and 100000),
  -- A single job at a given meter reading, such as the first oil change.
  once            boolean not null default false,
  last_on         date,
  last_meter      numeric(12, 1) check (last_meter is null or last_meter >= 0),
  starts_on       date,
  done_on         date,
  lead            text check (lead is null or char_length(lead) <= 160),
  active          boolean not null default true,
  checklist       text[] not null default '{}' check (cardinality(checklist) <= 40),
  cost            numeric(14, 2) check (cost is null or cost >= 0),
  currency        text not null default 'USD' check (currency in ('USD', 'CDF')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, asset_id) references public.gov_assets (organization_id, id) on delete cascade,
  check (every is not null or every_meter is not null),
  check (not once or every_meter is not null)
);
create index asset_plans_asset_idx on public.asset_plans (asset_id);

create table public.asset_interventions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  asset_id        uuid not null,
  plan_id         uuid,
  kind            text not null check (kind in ('preventive', 'repair', 'inspection')),
  status          text not null check (status in ('reported', 'planned', 'ongoing', 'done', 'cancelled')),
  on_date         date not null,
  description     text not null check (char_length(btrim(description)) between 2 and 2000),
  provider        text check (provider is null or char_length(provider) <= 160),
  cost            numeric(14, 2) check (cost is null or cost >= 0),
  currency        text not null default 'USD' check (currency in ('USD', 'CDF')),
  stop_days       integer check (stop_days is null or stop_days between 0 and 10000),
  meter           numeric(12, 1) check (meter is null or meter >= 0),
  checks          integer[] not null default '{}',
  -- Paid before this register was kept: nothing is asked from finance again.
  already_paid    boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, asset_id) references public.gov_assets (organization_id, id) on delete cascade,
  foreign key (organization_id, plan_id) references public.asset_plans (organization_id, id) on delete set null (plan_id)
);
create index asset_interventions_asset_idx on public.asset_interventions (asset_id, on_date desc);
create index asset_interventions_plan_idx on public.asset_interventions (plan_id) where plan_id is not null;

create table public.asset_readings (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  asset_id        uuid not null,
  on_date         date not null,
  started_at      time,
  stopped_at      time,
  meter           numeric(12, 1) not null check (meter >= 0),
  usage           text not null default 'other' check (usage in ('service', 'power_cut', 'event', 'test', 'works', 'other')),
  litres          numeric(10, 1) check (litres is null or litres >= 0),
  litre_price     numeric(14, 2) check (litre_price is null or litre_price >= 0),
  currency        text not null default 'USD' check (currency in ('USD', 'CDF')),
  oil             text check (oil in ('normal', 'topped', 'low')),
  operator        text check (operator is null or char_length(operator) <= 160),
  checks_done     boolean,
  notes           text check (notes is null or char_length(notes) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  foreign key (organization_id, asset_id) references public.gov_assets (organization_id, id) on delete cascade
);
create index asset_readings_asset_idx on public.asset_readings (asset_id, on_date);

create table public.asset_parts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  asset_id        uuid,
  name            text not null check (char_length(btrim(name)) between 2 and 160),
  part_number     text not null default '' check (char_length(part_number) <= 120),
  unit            text not null default 'piece' check (unit in ('piece', 'litre', 'kg', 'metre', 'box', 'set')),
  quantity        numeric(12, 3) not null default 0 check (quantity >= 0),
  minimum         numeric(12, 3) check (minimum is null or minimum >= 0),
  price           numeric(14, 2) check (price is null or price >= 0),
  currency        text not null default 'USD' check (currency in ('USD', 'CDF')),
  supplier        text check (supplier is null or char_length(supplier) <= 160),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, asset_id) references public.gov_assets (organization_id, id) on delete set null (asset_id)
);
create unique index asset_parts_name_idx on public.asset_parts (organization_id, branch_id, lower(name), part_number);

create table public.asset_parts_used (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  intervention_id uuid not null,
  part_id         uuid not null,
  quantity        numeric(12, 3) not null check (quantity > 0),
  unique (intervention_id, part_id),
  foreign key (organization_id, intervention_id) references public.asset_interventions (organization_id, id) on delete cascade,
  foreign key (organization_id, part_id) references public.asset_parts (organization_id, id) on delete cascade
);
create index asset_parts_used_part_idx on public.asset_parts_used (part_id);

-- The logistics manager's box. Needs are worked out from the register; a row
-- exists here once somebody has touched, sent or set aside one of them.
create table public.asset_fund_requests (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  need_key        text not null check (char_length(need_key) between 3 and 200),
  source          text not null check (source in ('plan', 'intervention', 'part', 'fuel', 'manual')),
  asset_id        uuid,
  subject         text not null check (char_length(btrim(subject)) between 2 and 200),
  amount          numeric(14, 2) check (amount is null or amount >= 0),
  currency        text not null default 'USD' check (currency in ('USD', 'CDF')),
  beneficiary     text check (beneficiary is null or char_length(beneficiary) <= 160),
  due_on          date,
  justification   text check (justification is null or char_length(justification) <= 600),
  status          text not null default 'proposed' check (status in ('proposed', 'sent', 'set_aside')),
  reason          text check (reason is null or char_length(reason) <= 300),
  request_id      uuid,
  decided_on      date,
  decided_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, need_key),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, asset_id) references public.gov_assets (organization_id, id) on delete set null (asset_id),
  foreign key (organization_id, request_id) references public.fin_requests (organization_id, id),
  check ((status = 'sent') = (request_id is not null))
);
create index asset_fund_requests_request_idx on public.asset_fund_requests (request_id) where request_id is not null;
create index asset_fund_requests_asset_idx on public.asset_fund_requests (asset_id) where asset_id is not null;

alter table public.fin_supplier_payments add column asset_id uuid;
alter table public.fin_supplier_payments add constraint fin_supplier_payments_asset_fkey foreign key (organization_id, asset_id) references public.gov_assets (organization_id, id) on delete set null (asset_id);
create index fin_supplier_payments_asset_idx on public.fin_supplier_payments (asset_id) where asset_id is not null;

do $$
declare t text;
begin
  foreach t in array array['asset_photos', 'asset_plans', 'asset_interventions', 'asset_readings', 'asset_parts', 'asset_parts_used', 'asset_fund_requests'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['asset_plans', 'asset_interventions', 'asset_readings', 'asset_parts', 'asset_fund_requests'] loop
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;

create function app.asset_edit_branches() returns uuid[] language sql stable security definer set search_path = '' as $$
  select app.branch_ids('facilities.manage') || app.branch_ids('logistics.manage')
$$;
create function app.asset_view_branches() returns uuid[] language sql stable security definer set search_path = '' as $$
  select app.asset_edit_branches() || app.branch_ids('facilities.view') || app.branch_ids('finance.view')
$$;
revoke all on function app.asset_edit_branches(), app.asset_view_branches() from public;
grant execute on function app.asset_edit_branches(), app.asset_view_branches() to authenticated;

create policy gov_assets_upkeep_select on public.gov_assets for select to authenticated using (branch_id = any ((select app.asset_view_branches())::uuid[]));
create policy asset_photos_select on public.asset_photos for select to authenticated using (exists (select 1 from public.gov_assets a where a.id = asset_id));
create policy asset_plans_select on public.asset_plans for select to authenticated using (exists (select 1 from public.gov_assets a where a.id = asset_id));
create policy asset_interventions_select on public.asset_interventions for select to authenticated using (exists (select 1 from public.gov_assets a where a.id = asset_id));
create policy asset_readings_select on public.asset_readings for select to authenticated using (exists (select 1 from public.gov_assets a where a.id = asset_id));
create policy asset_parts_select on public.asset_parts for select to authenticated using (branch_id = any ((select app.asset_view_branches())::uuid[]));
create policy asset_parts_used_select on public.asset_parts_used for select to authenticated using (exists (select 1 from public.asset_interventions i where i.id = intervention_id));
create policy asset_fund_requests_select on public.asset_fund_requests for select to authenticated using (branch_id = any ((select app.asset_edit_branches() || app.branch_ids('finance.view'))::uuid[]));

-- ---------------------------------------------------------------------------
-- Writing
-- ---------------------------------------------------------------------------
create function app.asset_for_edit(p_asset uuid) returns public.gov_assets language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets;
begin
  select * into a from public.gov_assets where id = p_asset for update;
  if not found or a.branch_id is null or not (a.branch_id = any (app.asset_edit_branches())) then raise exception 'not allowed' using errcode = '42501'; end if;
  return a;
end $$;
-- What the meter shows now: the highest figure ever noted.
create function app.asset_meter(a public.gov_assets) returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(a.meter_start, (select max(r.meter) from public.asset_readings r where r.asset_id = a.id), (select max(i.meter) from public.asset_interventions i where i.asset_id = a.id))
$$;
revoke all on function app.asset_for_edit(uuid), app.asset_meter(public.gov_assets) from public;

-- `p.plans` are the usual jobs of a new asset's kind, when the person keeps them.
create function public.asset_save(p_asset uuid, p_branch uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets; v_seq integer; v_id uuid := p_asset; v_bought date := nullif(p ->> 'acquired_on', '')::date; v_warranty date := nullif(p ->> 'warranty_until', '')::date;
  v_value numeric := nullif(p ->> 'value', '')::numeric; v_serial text := nullif(btrim(p ->> 'serial'), ''); v_unit text := nullif(p ->> 'meter_unit', ''); v_start numeric; v_since date; v_org uuid;
begin
  if v_bought > current_date then raise exception 'bought in the future' using errcode = '22023'; end if;
  if v_warranty < v_bought then raise exception 'the warranty ends before the purchase' using errcode = '22023'; end if;
  if p_asset is null then
    if not (p_branch = any (app.asset_edit_branches())) then raise exception 'not allowed' using errcode = '42501'; end if;
    select b.organization_id into v_org from public.branches b where b.id = p_branch;
  else
    a := app.asset_for_edit(p_asset);
    v_org := a.organization_id;
    if p_branch is not null and p_branch <> a.branch_id and not (p_branch = any (app.asset_edit_branches()) and exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = v_org)) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  if v_serial is not null and exists (select 1 from public.gov_assets x where x.organization_id = v_org and lower(x.serial) = lower(v_serial) and x.id is distinct from p_asset) then
    raise exception 'this serial number is already used' using errcode = '23505';
  end if;
  if v_unit is not null then
    v_start := case when a.id is not null and exists (select 1 from public.asset_readings r where r.asset_id = a.id) then a.meter_start else coalesce(nullif(p ->> 'meter_start', '')::numeric, 0) end;
    v_since := coalesce(nullif(p ->> 'meter_since', '')::date, current_date);
    if v_since > current_date then raise exception 'the meter starts in the future' using errcode = '22023'; end if;
  end if;
  perform app.gov_flow(true);
  if p_asset is null then
    perform pg_advisory_xact_lock(hashtextextended('gov_asset:' || v_org::text, 0));
    select coalesce(max(substr(x.reference, 5)::integer), 0) + 1 into v_seq from public.gov_assets x where x.organization_id = v_org;
    insert into public.gov_assets (organization_id, branch_id, reference, name, category, kind, state)
    values (v_org, p_branch, 'PAT-' || lpad(v_seq::text, 4, '0'), btrim(p ->> 'name'), 'other', p ->> 'kind', p ->> 'state') returning id into v_id;
  end if;
  update public.gov_assets set branch_id = coalesce(p_branch, branch_id), name = btrim(p ->> 'name'), kind = p ->> 'kind', state = p ->> 'state', location = nullif(btrim(p ->> 'location'), ''),
    ministry_id = nullif(p ->> 'ministry_id', '')::uuid, lead = nullif(btrim(p ->> 'lead'), ''), brand = nullif(btrim(p ->> 'brand'), ''), model = nullif(btrim(p ->> 'model'), ''), serial = v_serial,
    quantity = coalesce(nullif(p ->> 'quantity', '')::integer, 1), acquired_on = v_bought, value = v_value, currency = case when v_value is not null then coalesce(p ->> 'currency', 'USD') end,
    supplier = nullif(btrim(p ->> 'supplier'), ''), warranty_until = v_warranty, life_years = nullif(p ->> 'life_years', '')::integer, power = nullif(btrim(p ->> 'power'), ''),
    tank_litres = nullif(p ->> 'tank_litres', '')::numeric, meter_unit = v_unit, meter_start = v_start, meter_since = v_since, description = nullif(btrim(p ->> 'notes'), '')
  where id = v_id;
  if p_asset is null then
    insert into public.asset_plans (organization_id, asset_id, label, every, unit, lead)
    select v_org, v_id, x.label, x.every, x.unit, nullif(btrim(p ->> 'lead'), '') from jsonb_to_recordset(coalesce(p -> 'plans', '[]'::jsonb)) as x(label text, every integer, unit text) limit 10;
  end if;
  return v_id;
end $$;

create function public.asset_photo_save(p_asset uuid, p_data text) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets := app.asset_for_edit(p_asset);
begin
  if p_data is null then delete from public.asset_photos where asset_id = a.id;
  else insert into public.asset_photos (asset_id, organization_id, data) values (a.id, a.organization_id, p_data) on conflict (asset_id) do update set data = excluded.data; end if;
  return a.id;
end $$;

-- Deletes an asset entered by mistake, with its upkeep. One sold or lost changes state instead.
create function public.asset_remove(p_asset uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets := app.asset_for_edit(p_asset);
begin
  if exists (select 1 from public.asset_fund_requests f where f.asset_id = a.id and f.status = 'sent') or exists (select 1 from public.gov_asset_events e where e.asset_id = a.id)
     or exists (select 1 from public.fin_supplier_payments s where s.asset_id = a.id) then
    raise exception 'this asset has a history: change its state instead' using errcode = '23514';
  end if;
  delete from public.asset_fund_requests where asset_id = a.id;
  perform app.gov_flow(true);
  delete from public.gov_assets where id = a.id;
end $$;

create function public.asset_plan_save(p_asset uuid, p_plan uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets := app.asset_for_edit(p_asset); v_id uuid := p_plan; v_meter integer := case when a.meter_unit is not null then nullif(p ->> 'every_meter', '')::integer end;
  v_last date := nullif(p ->> 'last_on', '')::date; v_last_meter numeric := case when a.meter_unit is not null then nullif(p ->> 'last_meter', '')::numeric end;
begin
  if v_last > current_date then raise exception 'done in the future' using errcode = '22023'; end if;
  if v_last_meter > app.asset_meter(a) then raise exception 'above the meter' using errcode = '22023'; end if;
  if p_plan is null then
    insert into public.asset_plans (organization_id, asset_id, label, every, every_meter) values (a.organization_id, a.id, btrim(p ->> 'label'), nullif(p ->> 'every', '')::integer, v_meter) returning id into v_id;
  elsif not exists (select 1 from public.asset_plans x where x.id = p_plan and x.asset_id = a.id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.asset_plans set label = btrim(p ->> 'label'), every = nullif(p ->> 'every', '')::integer, unit = coalesce(p ->> 'unit', 'month'), every_meter = v_meter,
    once = v_meter is not null and coalesce((p ->> 'once')::boolean, false), last_on = v_last, last_meter = v_last_meter, lead = nullif(btrim(p ->> 'lead'), ''), active = coalesce((p ->> 'active')::boolean, true),
    checklist = coalesce((select array_agg(left(btrim(c), 200)) from jsonb_array_elements_text(coalesce(p -> 'checklist', '[]'::jsonb)) c where btrim(c) <> ''), '{}'),
    cost = nullif(p ->> 'cost', '')::numeric, currency = coalesce(p ->> 'currency', 'USD') where id = v_id;
  return v_id;
end $$;
create function public.asset_plan_remove(p_plan uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.asset_for_edit((select asset_id from public.asset_plans where id = p_plan));
  delete from public.asset_plans where id = p_plan;
end $$;

-- Anybody who sees the register may report a breakdown; the rest is for those who run it.
create function public.asset_report_breakdown(p_asset uuid, p_description text) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets; v_id uuid;
begin
  select * into a from public.gov_assets where id = p_asset for update;
  if not found or not (a.branch_id = any (app.asset_view_branches())) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.asset_interventions (organization_id, asset_id, kind, status, on_date, description) values (a.organization_id, a.id, 'repair', 'reported', current_date, btrim(p_description)) returning id into v_id;
  if a.state not in ('broken', 'out_of_service', 'lost', 'sold', 'ordered') then
    perform app.gov_flow(true);
    update public.gov_assets set state = 'broken' where id = a.id;
  end if;
  return v_id;
end $$;

-- A breakdown, repair, maintenance or inspection. It takes parts out of stock,
-- turns the asset "broken" or "good" again, and renews the plan it carries out.
create function public.asset_intervention_save(p_asset uuid, p_intervention uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets := app.asset_for_edit(p_asset); o public.asset_interventions; v public.asset_interventions; n public.asset_plans; x record; v_date date := (p ->> 'on_date')::date;
  v_meter numeric := case when a.meter_unit is not null then nullif(p ->> 'meter', '')::numeric end; v_plan uuid := nullif(p ->> 'plan_id', '')::uuid;
begin
  if p ->> 'status' = 'done' and v_date > current_date then raise exception 'finished in the future' using errcode = '22023'; end if;
  if v_meter < a.meter_start or v_meter < (select max(r.meter) from public.asset_readings r where r.asset_id = a.id and r.on_date <= v_date) then
    raise exception 'the meter does not go back' using errcode = '22023';
  end if;
  if v_plan is not null and not exists (select 1 from public.asset_plans q where q.id = v_plan and q.asset_id = a.id) then raise exception 'unknown plan' using errcode = '22023'; end if;
  if p_intervention is null then
    insert into public.asset_interventions (organization_id, asset_id, kind, status, on_date, description)
    values (a.organization_id, a.id, p ->> 'kind', p ->> 'status', v_date, btrim(p ->> 'description')) returning * into o;
  else
    select * into o from public.asset_interventions where id = p_intervention and asset_id = a.id for update;
    if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  end if;
  update public.asset_interventions set kind = p ->> 'kind', status = p ->> 'status', on_date = v_date, plan_id = v_plan, description = btrim(p ->> 'description'), provider = nullif(btrim(p ->> 'provider'), ''),
    cost = nullif(p ->> 'cost', '')::numeric, currency = coalesce(p ->> 'currency', 'USD'), stop_days = nullif(p ->> 'stop_days', '')::integer, meter = v_meter,
    already_paid = coalesce((p ->> 'already_paid')::boolean, already_paid),
    checks = coalesce((select array_agg(c::integer order by c::integer) from jsonb_array_elements_text(coalesce(p -> 'checks', '[]'::jsonb)) c), '{}')
  where id = o.id returning * into v;

  for x in select part.id, coalesce(want.quantity, 0) as wanted, coalesce(used.quantity, 0) as was
           from public.asset_parts part
           left join (select (j ->> 'id')::uuid as id, (j ->> 'quantity')::numeric as quantity from jsonb_array_elements(coalesce(p -> 'parts', '[]'::jsonb)) j) want on want.id = part.id
           left join public.asset_parts_used used on used.part_id = part.id and used.intervention_id = v.id
           where part.organization_id = a.organization_id and part.branch_id = any (app.asset_edit_branches()) and coalesce(want.quantity, 0) <> coalesce(used.quantity, 0) for update of part loop
    update public.asset_parts set quantity = quantity - (x.wanted - x.was) where id = x.id;  -- the check on the table refuses a negative stock
    delete from public.asset_parts_used where intervention_id = v.id and part_id = x.id;
    if x.wanted > 0 then insert into public.asset_parts_used (organization_id, intervention_id, part_id, quantity) values (a.organization_id, v.id, x.id, x.wanted); end if;
  end loop;

  perform app.gov_flow(true);
  if v.kind = 'repair' and v.status not in ('done', 'cancelled') and a.state not in ('broken', 'out_of_service') then
    update public.gov_assets set state = 'broken' where id = a.id;
  elsif v.kind = 'repair' and v.status = 'done' and a.state = 'broken' and coalesce((p ->> 'repaired')::boolean, false) then
    update public.gov_assets set state = 'good' where id = a.id;
  end if;
  if v.plan_id is not null and v.status = 'done' then
    select * into n from public.asset_plans where id = v.plan_id;
    if n.last_on is null or v.on_date >= n.last_on then
      update public.asset_plans set last_on = v.on_date, last_meter = case when a.meter_unit is not null then coalesce(v.meter, app.asset_meter(a)) end, done_on = case when n.once then v.on_date end where id = n.id;
    end if;
  end if;
  return v.id;
end $$;
create function public.asset_intervention_remove(p_intervention uuid) returns void language plpgsql security definer set search_path = '' as $$
declare i public.asset_interventions;
begin
  select * into i from public.asset_interventions where id = p_intervention;
  perform app.asset_for_edit(i.asset_id);
  if exists (select 1 from public.asset_fund_requests f where f.organization_id = i.organization_id and f.need_key = 'intervention:' || i.id and f.status = 'sent') then
    raise exception 'finance has a request for it: cancel it instead' using errcode = '23514';
  end if;
  update public.asset_parts q set quantity = q.quantity + u.quantity from public.asset_parts_used u where u.intervention_id = i.id and u.part_id = q.id;
  delete from public.asset_fund_requests where organization_id = i.organization_id and need_key = 'intervention:' || i.id;
  delete from public.asset_interventions where id = i.id;
end $$;

create function public.asset_reading_save(p_asset uuid, p_reading uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets := app.asset_for_edit(p_asset); v_date date := (p ->> 'on_date')::date; v_meter numeric := (p ->> 'meter')::numeric; v_from time := nullif(p ->> 'started_at', '')::time; v_to time := nullif(p ->> 'stopped_at', '')::time;
  v_key timestamp := v_date + coalesce(v_to, v_from, time '23:59:59'); b record; f record; v_id uuid := p_reading; v_days integer; v_litres numeric := nullif(p ->> 'litres', '')::numeric;
begin
  if a.meter_unit is null or v_date > current_date or v_date < a.meter_since then raise exception 'wrong date or no meter' using errcode = '22023'; end if;
  if v_from = v_to then raise exception 'the same hour twice' using errcode = '22023'; end if;
  if p_reading is not null and not exists (select 1 from public.asset_readings r where r.id = p_reading and r.asset_id = a.id) then raise exception 'not allowed' using errcode = '42501'; end if;
  select r.meter, r.on_date into b from public.asset_readings r where r.asset_id = a.id and r.id is distinct from p_reading and r.on_date + coalesce(r.stopped_at, r.started_at, time '23:59:59') <= v_key
    order by r.on_date + coalesce(r.stopped_at, r.started_at, time '23:59:59') desc, r.meter desc limit 1;
  if not found then select a.meter_start as meter, a.meter_since as on_date into b; end if;
  select r.meter into f from public.asset_readings r where r.asset_id = a.id and r.id is distinct from p_reading and r.on_date + coalesce(r.stopped_at, r.started_at, time '23:59:59') > v_key
    order by r.on_date + coalesce(r.stopped_at, r.started_at, time '23:59:59'), r.meter limit 1;
  v_days := greatest(0, v_date - b.on_date);
  if v_meter < b.meter or v_meter > f.meter then raise exception 'the meter does not go back' using errcode = '22023'; end if;
  if v_meter - b.meter > (case a.meter_unit when 'h' then 24 else 1500 end) * (v_days + 1) then raise exception 'more than possible in that time' using errcode = '22023'; end if;
  if a.tank_litres > 0 and v_litres > a.tank_litres then raise exception 'more than the tank holds' using errcode = '22023'; end if;
  if p_reading is null then insert into public.asset_readings (organization_id, asset_id, on_date, meter) values (a.organization_id, a.id, v_date, v_meter) returning id into v_id; end if;
  update public.asset_readings set on_date = v_date, meter = v_meter, started_at = v_from, stopped_at = v_to, usage = coalesce(p ->> 'usage', 'other'), litres = v_litres, litre_price = nullif(p ->> 'litre_price', '')::numeric,
    currency = coalesce(p ->> 'currency', 'USD'), oil = nullif(p ->> 'oil', ''), operator = nullif(btrim(p ->> 'operator'), ''), checks_done = (p ->> 'checks_done')::boolean, notes = nullif(btrim(p ->> 'notes'), '')
  where id = v_id;
  return v_id;
end $$;
create function public.asset_reading_remove(p_reading uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.asset_for_edit((select asset_id from public.asset_readings where id = p_reading));
  delete from public.asset_readings where id = p_reading;
end $$;

create function public.asset_part_save(p_part uuid, p_branch uuid, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_part; v_branch uuid := p_branch; v_asset uuid := nullif(p ->> 'asset_id', '')::uuid; v_org uuid;
begin
  if p_part is not null then select branch_id into v_branch from public.asset_parts where id = p_part for update; end if;
  if v_branch is null or not (v_branch = any (app.asset_edit_branches())) then raise exception 'not allowed' using errcode = '42501'; end if;
  select organization_id into v_org from public.branches where id = v_branch;
  if p_part is null then insert into public.asset_parts (organization_id, branch_id, name, part_number) values (v_org, v_branch, btrim(p ->> 'name'), btrim(coalesce(p ->> 'part_number', ''))) returning id into v_id; end if;
  update public.asset_parts set name = btrim(p ->> 'name'), part_number = btrim(coalesce(p ->> 'part_number', '')), asset_id = v_asset, unit = coalesce(p ->> 'unit', 'piece'), quantity = (p ->> 'quantity')::numeric,
    minimum = nullif(p ->> 'minimum', '')::numeric, price = nullif(p ->> 'price', '')::numeric, currency = coalesce(p ->> 'currency', 'USD'), supplier = nullif(btrim(p ->> 'supplier'), '') where id = v_id;
  return v_id;
end $$;
create function public.asset_part_remove(p_part uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.asset_parts x where x.id = p_part and x.branch_id = any (app.asset_edit_branches())) then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.asset_parts where id = p_part;
end $$;

-- ---------------------------------------------------------------------------
-- Money asked from finance
-- ---------------------------------------------------------------------------
-- Keeps a need as somebody corrected it. A need already sent or set aside is left alone.
create function app.asset_need(p_branch uuid, p jsonb) returns public.asset_fund_requests language plpgsql security definer set search_path = '' as $$
declare f public.asset_fund_requests; v_org uuid; v_asset uuid := nullif(p ->> 'asset_id', '')::uuid;
  v_key text := coalesce(nullif(p ->> 'need_key', ''), 'manual:' || gen_random_uuid());
begin
  if p_branch is null or not (p_branch = any (app.asset_edit_branches())) then raise exception 'not allowed' using errcode = '42501'; end if;
  select organization_id into v_org from public.branches where id = p_branch;
  if v_asset is not null and not exists (select 1 from public.gov_assets a where a.id = v_asset and a.organization_id = v_org) then raise exception 'unknown asset' using errcode = '22023'; end if;
  insert into public.asset_fund_requests (organization_id, branch_id, need_key, source, asset_id, subject)
  values (v_org, p_branch, v_key, p ->> 'source', v_asset, btrim(p ->> 'subject')) on conflict (organization_id, need_key) do nothing;
  select * into f from public.asset_fund_requests x where x.organization_id = v_org and x.need_key = v_key for update;
  if f.status <> 'proposed' then raise exception 'already decided' using errcode = '23514'; end if;
  update public.asset_fund_requests set subject = btrim(p ->> 'subject'), amount = nullif(p ->> 'amount', '')::numeric, currency = coalesce(p ->> 'currency', 'USD'), beneficiary = nullif(btrim(p ->> 'beneficiary'), ''),
    due_on = nullif(p ->> 'due_on', '')::date, justification = nullif(btrim(p ->> 'justification'), '') where id = f.id returning * into f;
  return f;
end $$;
revoke all on function app.asset_need(uuid, jsonb) from public;

create function public.asset_need_save(p_branch uuid, p jsonb) returns uuid language sql security definer set search_path = '' as $$ select (app.asset_need(p_branch, p)).id $$;

-- The logistics manager validates: the request enters finance's usual circuit.
create function public.asset_need_send(p_branch uuid, p jsonb, p_account uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare f public.asset_fund_requests; c public.fin_accounts; v_request uuid; v_code text;
begin
  if not (p_branch = any (app.branch_ids('logistics.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  f := app.asset_need(p_branch, p);
  if coalesce(f.amount, 0) <= 0 or f.due_on < current_date then raise exception 'amount or date' using errcode = '22023'; end if;
  select * into c from public.fin_accounts where id = p_account and archived_at is null and organization_id = f.organization_id;
  if not found then raise exception 'unknown account' using errcode = '23503'; end if;
  select reference into v_code from public.gov_assets where id = f.asset_id;
  v_request := app.fin_open_request(c, 'ponctuelle', 'logis', left(f.subject, 160), f.beneficiary, f.currency, f.amount, f.due_on,
                                    left(f.justification, 540) || ' [Patrimoine' || coalesce(' ' || v_code, '') || ']', null, false);
  update public.asset_fund_requests set status = 'sent', request_id = v_request, decided_on = current_date, decided_by_name = app.my_name() where id = f.id;
  return f.id;
end $$;
create function public.asset_need_set_aside(p_branch uuid, p jsonb, p_reason text) returns uuid language plpgsql security definer set search_path = '' as $$
declare f public.asset_fund_requests;
begin
  if not (p_branch = any (app.branch_ids('logistics.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  f := app.asset_need(p_branch, p);
  update public.asset_fund_requests set status = 'set_aside', reason = nullif(btrim(p_reason), ''), decided_on = current_date, decided_by_name = app.my_name() where id = f.id;
  return f.id;
end $$;

-- Where each request sent to finance stands, for those who may not open finance.
create function public.asset_needs_state(p_organization_id uuid) returns table (id uuid, reference text, status text, step_code smallint)
language sql stable security definer set search_path = '' as $$
  select f.id, r.reference, r.status, case when r.status = 'in_progress' then r.circuit[r.step + 1] end
  from public.asset_fund_requests f join public.fin_requests r on r.id = f.request_id
  where f.organization_id = p_organization_id and f.organization_id = any (app.org_ids()) and f.branch_id = any ((select app.asset_edit_branches() || app.branch_ids('finance.view'))::uuid[])
$$;

do $$
declare f text;
begin
  foreach f in array array['asset_save(uuid, uuid, jsonb)', 'asset_photo_save(uuid, text)', 'asset_remove(uuid)', 'asset_plan_save(uuid, uuid, jsonb)', 'asset_plan_remove(uuid)', 'asset_report_breakdown(uuid, text)',
    'asset_intervention_save(uuid, uuid, jsonb)', 'asset_intervention_remove(uuid)', 'asset_reading_save(uuid, uuid, jsonb)', 'asset_reading_remove(uuid)', 'asset_part_save(uuid, uuid, jsonb)', 'asset_part_remove(uuid)',
    'asset_need_save(uuid, jsonb)', 'asset_need_send(uuid, jsonb, uuid)', 'asset_need_set_aside(uuid, jsonb, text)', 'asset_needs_state(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
