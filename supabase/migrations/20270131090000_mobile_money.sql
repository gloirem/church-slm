-- Mobile money for tithes and offerings (owner, 23 Dec 2026: "can you please
-- add mobile money options"; his answers: the member app, the website and the
-- counters' form; sent to the church's own number; M-Pesa, Airtel Money,
-- Orange Money and Afrimoney).
--   * No money passes through the app. The giver sends it to the church's number
--     and notes the operator's reference; finance checks it and validates.
--   * Finance types the numbers. Each operator gets its own account, so that it
--     can be compared with the operator's statement.
--   * Changing a number could send gifts to somebody else: the change is
--     audited and every other finance manager and senior pastor is told at once.
--   * A declared gift stays pending, under the giver's name, until somebody else
--     validates it. The same reference is never counted twice.

create table public.fin_mobile_numbers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  provider        text not null check (provider in ('mpesa', 'airtel_money', 'orange_money', 'afrimoney')),
  phone           text not null check (phone ~ '^\+[0-9]{9,15}$'),
  holder          text not null check (char_length(btrim(holder)) between 2 and 80),
  account_id      uuid not null,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (branch_id, provider),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, account_id) references public.fin_accounts (organization_id, id)
);
create index fin_mobile_numbers_org_idx on public.fin_mobile_numbers (organization_id);
create trigger fin_mobile_numbers_lock_tenant before update on public.fin_mobile_numbers for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.fin_mobile_numbers for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.fin_mobile_numbers for each row execute function app.audit();
alter table public.fin_mobile_numbers enable row level security;
grant all on public.fin_mobile_numbers to service_role;
grant select on public.fin_mobile_numbers to authenticated;
create policy fin_mobile_numbers_select on public.fin_mobile_numbers for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and (is_active or branch_id = any ((select app.branch_ids('finance.view'))::uuid[])));

-- The numbers of a local church; when it has none, those of the headquarters.
create function app.mobile_numbers(p_organization uuid, p_branch uuid) returns setof public.fin_mobile_numbers
language sql stable security definer set search_path = '' as $$
  select n.* from public.fin_mobile_numbers n
  where n.organization_id = p_organization and n.is_active and n.branch_id = case
    when exists (select 1 from public.fin_mobile_numbers x where x.branch_id = p_branch and x.is_active) then p_branch
    else (select b.id from public.branches b where b.organization_id = p_organization and b.is_headquarters limit 1) end
$$;
revoke all on function app.mobile_numbers(uuid, uuid) from public;

create function public.fin_mobile_save(p_branch uuid, p_provider text, p_phone text, p_holder text, p_active boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b public.branches; old public.fin_mobile_numbers; v_phone text; v_account uuid; v_id uuid; v_name text;
begin
  select * into b from public.branches where id = p_branch and archived_at is null;
  if not found or not app.is_active() or not (b.id = any (app.branch_ids('finance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_provider not in ('mpesa', 'airtel_money', 'orange_money', 'afrimoney') then raise exception 'unknown operator' using errcode = '23514'; end if;
  v_phone := regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g');
  v_phone := case when v_phone ~ '^0[0-9]{9}$' then '+243' || substr(v_phone, 2) when v_phone ~ '^00' then '+' || substr(v_phone, 3) when v_phone ~ '^243[0-9]{9}$' then '+' || v_phone else v_phone end;
  if v_phone !~ '^\+[0-9]{9,15}$' then raise exception 'invalid number' using errcode = '23514'; end if;
  v_name := case p_provider when 'mpesa' then 'M-Pesa' when 'airtel_money' then 'Airtel Money' when 'orange_money' then 'Orange Money' else 'Afrimoney' end;
  select * into old from public.fin_mobile_numbers where branch_id = b.id and provider = p_provider for update;
  if found then
    update public.fin_mobile_numbers set phone = v_phone, holder = btrim(p_holder), is_active = p_active where id = old.id returning id into v_id;
  else
    select a.id into v_account from public.fin_accounts a where a.branch_id = b.id and a.kind = 'mobile_money' and lower(btrim(a.name)) = lower(v_name) and a.archived_at is null limit 1;
    if v_account is null then
      insert into public.fin_accounts (organization_id, branch_id, name, kind) values (b.organization_id, b.id, v_name, 'mobile_money') returning id into v_account;
    end if;
    insert into public.fin_mobile_numbers (organization_id, branch_id, provider, phone, holder, account_id, is_active)
    values (b.organization_id, b.id, p_provider, v_phone, btrim(p_holder), v_account, p_active) returning id into v_id;
  end if;
  if old.id is null or old.phone <> v_phone or old.holder <> btrim(p_holder) or old.is_active <> p_active then
    perform set_config('app.comm_flow', 'on', true);
    insert into public.notifications (organization_id, profile_id, topic, title, body, link, source_kind)
    select distinct b.organization_id, ra.profile_id, 'operations', left('Numéro ' || v_name || case when old.id is null then ' ajouté' else ' modifié' end || ' : ' || b.name, 200),
           app.my_name() || ' a enregistré le ' || v_phone || ' au nom de ' || btrim(p_holder) || case when p_active then '' else ' (désactivé)' end || '. Si ce changement vous surprend, vérifiez-le tout de suite.',
           '/app/finance/mobile', 'mobile_number'
    from public.role_assignments ra join public.roles r on r.id = ra.role_id
    where ra.organization_id = b.organization_id and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now()) and ra.profile_id <> (select auth.uid())
      and (ra.scope_type = 'organization' or ra.branch_id = b.id)
      and (r.code = 'senior_pastor' or exists (select 1 from public.role_permissions rp where rp.role_id = r.id and rp.permission_code = 'finance.manage'));
  end if;
  return v_id;
end $$;

-- What the giver sees: where to send, and what became of the gifts they declared.
create function public.my_gift_desk(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id; v_branch uuid;
begin
  if not (app.is_active() and o = any (app.org_ids())) then return null; end if;
  select p.primary_branch_id into v_branch from public.persons p where p.organization_id = o and p.id = any (app.my_person_ids()) limit 1;
  return jsonb_build_object(
    'numbers', (select coalesce(jsonb_agg(jsonb_build_object('provider', n.provider, 'phone', n.phone, 'holder', n.holder) order by n.provider), '[]'::jsonb) from app.mobile_numbers(o, v_branch) n),
    'declared', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]'::jsonb) from (
      select e.created_at as at, jsonb_build_object('id', e.id, 'entry_date', e.entry_date, 'category', e.category, 'currency', e.currency, 'amount', e.amount, 'provider', e.payment_provider,
        'reference', e.payment_reference, 'status', e.status, 'reason', e.reject_reason) as j
      from public.fin_entries e where e.organization_id = o and e.person_id = any (app.my_person_ids()) and e.entered_by = (select auth.uid())
        and (e.status = 'pending' or (e.status = 'rejected' and e.created_at > now() - interval '60 days')) order by e.created_at desc limit 20) x));
end $$;

create function public.gift_declare(p_organization_id uuid, p_provider text, p_amount numeric, p_currency text, p_category text, p_reference text, p_sent_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare o uuid := p_organization_id; p public.persons; n public.fin_mobile_numbers; v_ref text := upper(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g')); v_id uuid;
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from public.persons where organization_id = o and id = any (app.my_person_ids()) limit 1;
  if not found then raise exception 'no member record' using errcode = '42501'; end if;
  select * into n from app.mobile_numbers(o, p.primary_branch_id) x where x.provider = p_provider;
  if not found then raise exception 'operator not offered' using errcode = 'P0002'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 or p_amount <> round(p_amount, 2) or p_currency not in ('USD', 'CDF')
     or p_category not in ('Dîme', 'Offrande', 'Action de grâce', 'Construction', 'Autre contribution')
     or v_ref !~ '^[A-Z0-9./_-]{4,40}$' or p_sent_on is null or p_sent_on > current_date + 1 or p_sent_on < current_date - 60 then
    raise exception 'invalid gift' using errcode = '23514';
  end if;
  if (select count(*) from public.fin_entries e where e.organization_id = o and e.person_id = p.id and e.entered_by = (select auth.uid()) and e.status = 'pending') >= 10 then
    raise exception 'too many gifts waiting' using errcode = '54000';
  end if;
  if app.reference_used(o, p_provider, v_ref) then raise exception 'reference already recorded' using errcode = '23505'; end if;
  insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, person_id, payment_method, payment_provider, payment_reference, note)
  values (o, n.branch_id, n.account_id, p_sent_on, 'in', p_currency, p_amount, p_category, p.id, 'mobile_money', p_provider, v_ref, 'Déclaré par le fidèle') returning id into v_id;
  return v_id;
end $$;

create function app.reference_used(p_organization uuid, p_provider text, p_reference text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.fin_entries e where e.organization_id = p_organization and e.payment_provider = p_provider and lower(e.payment_reference) = lower(p_reference) and e.status <> 'rejected')
$$;
revoke all on function app.reference_used(uuid, text, text) from public;

revoke all on function public.fin_mobile_save(uuid, text, text, text, boolean), public.my_gift_desk(uuid), public.gift_declare(uuid, text, numeric, text, text, text, date) from public, anon;
grant execute on function public.fin_mobile_save(uuid, text, text, text, boolean), public.my_gift_desk(uuid), public.gift_declare(uuid, text, numeric, text, text, text, date) to authenticated;

-- Three existing functions gain a few lines. Each passage must be found exactly
-- once, otherwise nothing changes.
do $patch$
declare d text; x record;
begin
  for x in select * from (values
    -- the website's feed: the headquarters' numbers
    (1, 'public.site_feed(text)', $a$    'annonces', coalesce(($a$,
$b$    'dons', coalesce((select jsonb_agg(jsonb_build_object('operateur', n.provider, 'numero', n.phone, 'nom', n.holder) order by n.provider)
       from o, lateral app.mobile_numbers(o.id, null) n), '[]'::jsonb),
    'annonces', coalesce(($b$),
    -- the counters' form: which operators can be entered
    (2, 'public.my_service(uuid)', $a$    'services', (select$a$,
$b$    'operators', (select coalesce(jsonb_agg(n.provider order by n.provider), '[]'::jsonb)
      from app.mobile_numbers(o, (select p.primary_branch_id from public.persons p where p.organization_id = o and p.id = any (app.my_person_ids()) limit 1)) n),
    'services', (select$b$),
    (3, 'public.service_send(uuid,date,text,jsonb,text,text,uuid,uuid)', $a$v_lines jsonb := '[]';$a$, $b$v_lines jsonb := '[]'; v_mobile jsonb := '[]'; v_ref text; v_wallet uuid;$b$),
    (4, 'public.service_send(uuid,date,text,jsonb,text,text,uuid,uuid)', $a$    if jsonb_array_length(v_lines) not between 1 and 16 then$a$,
$b$    if jsonb_typeof(p_answers -> 'mobile') = 'array' then
      if jsonb_array_length(p_answers -> 'mobile') > 30 then raise exception 'too many payments' using errcode = '23514'; end if;
      for l in select * from jsonb_array_elements(p_answers -> 'mobile') loop
        v_ref := upper(regexp_replace(coalesce(l ->> 'reference', ''), '\s', '', 'g'));
        if coalesce(l ->> 'amount', '') !~ '^\d{1,10}(\.\d{1,2})?$' or (l ->> 'amount')::numeric <= 0 or coalesce(l ->> 'currency', '') not in ('USD', 'CDF') or v_ref !~ '^[A-Z0-9./_-]{4,40}$'
           or coalesce(l ->> 'category', '') not in ('Dîme', 'Offrande', 'Action de grâce', 'Construction', 'Autre contribution') then
          raise exception 'invalid mobile payment' using errcode = '23514';
        end if;
        if not exists (select 1 from app.mobile_numbers(m.organization_id, v_branch) w where w.provider = l ->> 'provider') then raise exception 'operator not offered' using errcode = 'P0002'; end if;
        if app.reference_used(m.organization_id, l ->> 'provider', v_ref)
           or exists (select 1 from jsonb_array_elements(v_mobile) y where y ->> 'provider' = l ->> 'provider' and y ->> 'reference' = v_ref) then
          raise exception 'reference already recorded' using errcode = 'P0005';
        end if;
        v_mobile := v_mobile || jsonb_build_object('provider', l ->> 'provider', 'category', l ->> 'category', 'currency', l ->> 'currency', 'amount', (l ->> 'amount')::numeric, 'reference', v_ref);
      end loop;
    end if;
    if jsonb_array_length(v_lines) > 16 or jsonb_array_length(v_lines) + jsonb_array_length(v_mobile) < 1 then$b$),
    (5, 'public.service_send(uuid,date,text,jsonb,text,text,uuid,uuid)', $a$    v_answers := v_answers || jsonb_build_object('lines', v_lines);$a$,
$b$    for l in select * from jsonb_array_elements(v_mobile) loop
      select w.account_id into v_wallet from app.mobile_numbers(m.organization_id, v_branch) w where w.provider = l ->> 'provider';
      insert into public.fin_entries (organization_id, branch_id, account_id, entry_date, direction, currency, amount, category, service_label, note, collection_id, payment_method, payment_provider, payment_reference)
      values (m.organization_id, v_branch, v_wallet, p_held_on, 'in', l ->> 'currency', (l ->> 'amount')::numeric, l ->> 'category', v_occasion,
              'Relevé par ' || app.my_name() || ' et ' || v_witness, v_collection, 'mobile_money', l ->> 'provider', l ->> 'reference');
    end loop;
    v_answers := v_answers || jsonb_build_object('lines', v_lines, 'mobile', v_mobile);$b$)
  ) t(step, fn, old_text, new_text) order by step loop
    d := pg_get_functiondef(x.fn::regprocedure);
    if (length(d) - length(replace(d, x.old_text, ''))) / length(x.old_text) <> 1 then raise exception 'passage % not found once', x.step; end if;
    execute replace(d, x.old_text, x.new_text);
  end loop;
end $patch$;
