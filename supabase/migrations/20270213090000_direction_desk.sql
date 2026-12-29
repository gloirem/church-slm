-- The leadership's dashboard, as in the "Management" section of the church's own file:
-- notes to the teams, tithes by month in both currencies, the social department in figures,
-- and the latest changes in Finances and Social. Figures only: never a name helped nor a case.

-- 1. Who writes the leadership's notes: the pastors, the head of finance and the administration.
insert into public.permissions (code, scope_kind, module_code, description)
select 'direction.write', 'tenant', 'core', '{"en": "Write the leadership''s notes to the teams"}'
where exists (select 1 from public.modules where code = 'core')
on conflict (code) do nothing;
insert into public.role_permissions (role_id, organization_id, permission_code)
select r.id, null, 'direction.write' from public.roles r
where r.is_system and r.code in ('senior_pastor', 'associate_pastor', 'organization_administrator', 'finance_officer') and exists (select 1 from public.permissions where code = 'direction.write')
on conflict (role_id, permission_code) do nothing;

create table public.direction_notes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  addressed_to    text not null default 'general' check (addressed_to in ('general', 'finance', 'social')),
  body            text not null check (char_length(btrim(body)) between 2 and 2000),
  author          text check (author is null or char_length(author) <= 120),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid
);
create index direction_notes_org_idx on public.direction_notes (organization_id, created_at desc);
create trigger direction_notes_lock_tenant before update on public.direction_notes for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.direction_notes for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.direction_notes for each row execute function app.audit('body');
alter table public.direction_notes enable row level security;
revoke all on public.direction_notes from anon, authenticated;
grant select on public.direction_notes to authenticated;
-- The leadership reads them all; a team reads what is addressed to it or to everybody.
create policy direction_notes_select on public.direction_notes for select to authenticated using (
  organization_id = any ((select app.permission_org_ids('direction.write'))::uuid[])
  or (addressed_to in ('general', 'finance') and organization_id = any ((select app.permission_org_ids('finance.view'))::uuid[]))
  or (addressed_to in ('general', 'social') and organization_id = any ((select app.social_read_org_ids())::uuid[])));

create function public.direction_note_add(p_organization_id uuid, p_to text, p_body text, p_author text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not (p_organization_id = any (app.permission_org_ids('direction.write'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.direction_notes (organization_id, addressed_to, body, author)
  values (p_organization_id, coalesce(p_to, 'general'), btrim(p_body), coalesce(nullif(left(btrim(coalesce(p_author, '')), 120), ''), app.my_name()))
  returning id into v_id;
  return v_id;
end $$;

create function public.direction_note_remove(p_note uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.direction_notes n where n.id = p_note and n.organization_id = any (app.permission_org_ids('direction.write'));
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;

-- 2. The year's figures the books do not give by themselves.
create function public.direction_figures(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with scope as materialized (select unnest(app.branch_ids('finance.view')) as id where p_organization_id = any (app.permission_org_ids('finance.view'))),
       d as (select x.currency, x.amount, extract(month from x.entry_date)::integer as m from public.fin_entries x
             where x.organization_id = p_organization_id and x.branch_id in (select id from scope) and x.status = 'validated' and x.direction = 'in' and x.category = 'Dîme' and x.transfer_group is null
               and extract(year from x.entry_date) = p_year),
       a as (select x.paid_on, app.fin_usd(x.organization_id, x.amount, x.currency, x.paid_on) as usd from public.social_aids x
             where x.organization_id = p_organization_id and x.kind = 'cash' and x.status in ('paid', 'countersigned') and extract(year from x.paid_on) = p_year)
  select case when not exists (select 1 from scope) then null else jsonb_build_object(
    'tithes', (select jsonb_agg(jsonb_build_object('usd', (select coalesce(sum(d.amount), 0) from d where d.m = n and d.currency = 'USD'), 'cdf', (select coalesce(sum(d.amount), 0) from d where d.m = n and d.currency = 'CDF')) order by n) from generate_series(1, 12) n),
    'social_months', (select jsonb_agg((select coalesce(round(sum(a.usd), 2), 0) from a where extract(month from a.paid_on) = n) order by n) from generate_series(1, 12) n),
    'social_waiting', (select count(*) from public.social_income i where i.organization_id = p_organization_id and i.status = 'pending')
                    + (select count(*) from public.social_aids x where x.organization_id = p_organization_id and x.kind = 'cash' and x.status = 'paid'),
    -- How many people and cases: only for those who may read them.
    'cases_open', case when p_organization_id = any (app.social_read_org_ids()) then (select count(*) from public.social_cases c where c.organization_id = p_organization_id and c.status in ('registered', 'assessed', 'in_decision', 'deferred', 'granted', 'paid')) end,
    'beneficiaries', case when p_organization_id = any (app.social_read_org_ids()) then (select count(*) from public.social_beneficiaries b where b.organization_id = p_organization_id and b.archived_at is null) end
  ) end
$$;

-- 3. The latest changes. For the social department: what kind of record and when, never which one.
create function public.direction_activity(p_organization_id uuid) returns table (id uuid, at timestamptz, area text, table_name text, action text, actor text, detail jsonb)
language sql stable security definer set search_path = '' as $$
  with last as (
    (select l.* from public.audit_logs l
     where l.organization_id = p_organization_id and p_organization_id = any (app.permission_org_ids('finance.view'))
       and l.table_name in ('fin_entries', 'fin_requests', 'fin_recurring_items', 'fin_budget_lines', 'fin_projects', 'fin_pledges', 'fin_accounts', 'fin_exchange_rates', 'fin_settings', 'fin_closings', 'fin_counts')
     order by l.occurred_at desc limit 8)
    union all
    (select l.* from public.audit_logs l
     where l.organization_id = p_organization_id and p_organization_id = any (app.permission_org_ids('finance.view')) and p_organization_id = any (app.social_read_org_ids())
       and l.table_name in ('social_cases', 'social_aids', 'social_income', 'social_beneficiaries', 'social_stock_moves', 'social_budgets', 'social_partners')
     order by l.occurred_at desc limit 6))
  select l.id, l.occurred_at, case when l.table_name like 'fin\_%' then 'finance' else 'social' end, l.table_name, l.action,
         (select p.display_name from public.profiles p where p.id = l.actor_profile_id),
         -- A change only records what changed: the rest is read from the record itself.
         case l.table_name
           when 'fin_entries' then coalesce((select jsonb_build_object('label', x.category, 'amount', x.amount, 'currency', x.currency) from public.fin_entries x where x.id = l.row_id), '{}')
           when 'fin_requests' then coalesce((select jsonb_build_object('reference', x.reference, 'label', x.subject, 'amount', x.amount, 'currency', x.currency) from public.fin_requests x where x.id = l.row_id), '{}')
           when 'fin_recurring_items' then coalesce((select jsonb_build_object('label', x.label, 'amount', x.amount, 'currency', x.currency) from public.fin_recurring_items x where x.id = l.row_id), '{}')
           when 'fin_projects' then coalesce((select jsonb_build_object('label', x.name) from public.fin_projects x where x.id = l.row_id), '{}')
           when 'fin_accounts' then coalesce((select jsonb_build_object('label', x.name) from public.fin_accounts x where x.id = l.row_id), '{}')
           else '{}'::jsonb end
  from last l order by l.occurred_at desc limit 10
$$;

do $$ declare f text; begin
  foreach f in array array['direction_note_add(uuid, text, text, text)', 'direction_note_remove(uuid)', 'direction_figures(uuid, integer)', 'direction_activity(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
