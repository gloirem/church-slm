-- The church's Bible reader (365 days, on its own website) and Church OS
-- (owner, 22 Dec 2026): a reader who is in the members database is recognised,
-- and the days they read arrive in "Lecture biblique".
--
-- The Bible app has no sign-in. What stands for a device is a random identifier
-- it keeps; only its hash is stored here. What stands for a person is their
-- telephone number AND their name, both as in their record. Nothing else of the
-- record is ever answered than the name, the member number and the local church.
-- What somebody has already read is given back only to a device opened from the
-- signed-in member space. Notes and prayers never leave the device.

-- The plan the Bible app follows. Read at one's own pace: a day may be read
-- before its date.
alter table public.reading_plans add column reader_app text check (reader_app in ('bible-2027'));
create unique index reading_plans_reader_app_idx on public.reading_plans (organization_id, reader_app) where reader_app is not null;

create table public.bible_readers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  device_hash     text not null check (device_hash ~ '^[0-9a-f]{64}$'),
  person_id       uuid,
  -- link: a one-time opening from the member space; waiting: not found in the
  -- database; linked; ignored: the office chose not to attach this reader.
  status          text not null default 'waiting' check (status in ('link', 'waiting', 'linked', 'ignored')),
  trusted         boolean not null default false,
  first_name      text check (char_length(first_name) <= 60),
  last_name       text check (char_length(last_name) <= 60),
  other_names     text check (char_length(other_names) <= 60),
  phone           text check (phone ~ '^[1-9]\d{8,14}$'),
  church_name     text check (char_length(church_name) <= 80),
  gender          text check (gender in ('female', 'male')),
  area            text check (char_length(area) <= 120),
  date_of_birth   date,
  days            integer[] not null default '{}',
  days_on         jsonb not null default '{}',
  cycles          integer not null default 0,
  last_read_on    date,
  linked_by       uuid,
  linked_at       timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, device_hash),
  check ((status = 'linked') <= (person_id is not null)),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index bible_readers_person_idx on public.bible_readers (person_id);
create index bible_readers_status_idx on public.bible_readers (organization_id, status);
alter table public.bible_readers enable row level security;
revoke all on public.bible_readers from anon, authenticated;
grant all on public.bible_readers to service_role;
-- Read and written by the functions below only.
create policy bible_readers_none on public.bible_readers for select to authenticated using (false);
create trigger bible_readers_lock_tenant before update on public.bible_readers for each row execute function app.lock_tenant_key();

-- A reading of the Bible app keeps its own date and may be ahead of the calendar.
create or replace function app.guard_reading_completion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_plan uuid; v_starts date; v_left timestamptz; v_app text;
begin
  select e.plan_id, p.starts_on, e.left_at, p.reader_app into v_plan, v_starts, v_left, v_app
  from public.reading_enrollments e join public.reading_plans p on p.id = e.plan_id
  where e.id = new.enrollment_id;
  if v_plan is null or v_left is not null then
    raise exception 'not following this plan' using errcode = '23514';
  end if;
  if not exists (select 1 from public.reading_plan_days d where d.plan_id = v_plan and d.day_number = new.day_number) then
    raise exception 'this day is not in the plan' using errcode = '23514';
  end if;
  if v_app is null and v_starts + (new.day_number - 1) > current_date + 1 then
    raise exception 'this reading is not open yet' using errcode = '23514';
  end if;
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.bible_app', true), '') <> 'on' then new.completed_at := now(); end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Recognising a person
-- ---------------------------------------------------------------------------
create function app.name_words(p_text text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct w), '{}') from (select app.plain_name(x) as w from regexp_split_to_table(coalesce(p_text, ''), '[-[:space:][:punct:]’]+') x) s where char_length(w) >= 2
$$;
-- How many of the words are in the person's name: 1 for the same word, 0.6 for
-- another spelling of it (Reagan, Reagen).
create function app.name_score(p_text text, p_person public.persons) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(case when w = any (n.words) then 1 when exists (select 1 from unnest(n.words) o where char_length(app.name_key(o)) >= 2 and app.name_key(o) = app.name_key(w)) then 0.6 else 0 end), 0)
  from unnest(app.name_words(p_text)) w,
       (select app.name_words(concat_ws(' ', p_person.first_name, p_person.last_name, p_person.other_names)) as words) n
$$;
-- The one record with this number whose name agrees on two words. Two records
-- that agree equally: nobody (the office decides).
create function app.bible_person(p_org uuid, p_phone text, p_names text, p_min numeric) returns uuid
language sql stable security definer set search_path = '' as $$
  with found as (
    select p.id, app.name_score(p_names, p) as score from public.persons p
    where p.organization_id = p_org and p.archived_at is null and app.login_phone(p.phone) = app.login_phone(p_phone)
  )
  select case when count(*) = 1 then min(id::text)::uuid end from found where score >= p_min and score = (select max(score) from found)
$$;
create function app.bible_identity(p_person uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('prenom', p.first_name, 'nom', p.last_name, 'postnom', coalesce(p.other_names, ''), 'eglise', b.name,
                            'numero', m.member_number, 'membre', m.id is not null)
  from public.persons p join public.branches b on b.id = p.primary_branch_id
  left join public.members m on m.person_id = p.id and m.archived_at is null
  where p.id = p_person
$$;

-- The days a device has read become readings of its person.
create function app.bible_push(p_reader uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.bible_readers; v_plan uuid; v_enrollment uuid; v_today date := (now() at time zone 'Africa/Lubumbashi')::date;
begin
  select * into r from public.bible_readers where id = p_reader;
  if r.person_id is null then return; end if;
  select id into v_plan from public.reading_plans where organization_id = r.organization_id and reader_app = 'bible-2027' and status = 'published';
  if v_plan is null then return; end if;
  insert into public.reading_enrollments (organization_id, branch_id, plan_id, person_id)
  select r.organization_id, p.primary_branch_id, v_plan, p.id from public.persons p where p.id = r.person_id
  on conflict (plan_id, person_id) do update set left_at = null where public.reading_enrollments.left_at is not null;
  select id into v_enrollment from public.reading_enrollments where plan_id = v_plan and person_id = r.person_id;
  perform set_config('app.bible_app', 'on', true);
  insert into public.reading_completions (organization_id, enrollment_id, day_number, completed_at)
  select r.organization_id, v_enrollment, d.day_number,
         case when (r.days_on ->> d.day_number::text)::date < v_today
              then greatest((r.days_on ->> d.day_number::text)::date, v_today - 730) + time '12:00' at time zone 'Africa/Lubumbashi' else now() end
  from public.reading_plan_days d where d.plan_id = v_plan and d.day_number = any (r.days)
  order by d.day_number
  on conflict (enrollment_id, day_number) do nothing;
  perform set_config('app.bible_app', '', true);
end $$;

-- ---------------------------------------------------------------------------
-- What the Bible app calls (no sign-in)
-- ---------------------------------------------------------------------------
-- "Retrouver ma fiche". Unknown number and wrong name: the same answer.
create function public.bible_member(p_church text, p_telephone text, p_nom text, p_prenom text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_org uuid; v_phone text := app.login_phone(p_telephone); v_person uuid; v_ip text := coalesce(host(app.request_ip()), '-');
begin
  select id into v_org from public.organizations where slug = p_church and status = 'active';
  if v_org is null or v_phone is null or char_length(concat(p_nom, p_prenom)) > 160 then return jsonb_build_object('statut', 'inconnu'); end if;
  if (select count(*) from public.login_attempts a where a.phone = 'bible:' || v_phone and a.failed_at > now() - interval '15 minutes') >= 8
     or (select count(*) from public.login_attempts a where a.phone = 'bible-ip:' || v_ip and a.failed_at > now() - interval '1 hour') >= 100 then
    return jsonb_build_object('statut', 'plus_tard');
  end if;
  v_person := app.bible_person(v_org, v_phone, concat_ws(' ', p_nom, p_prenom), 1.6);
  if v_person is null then
    insert into public.login_attempts (phone) values ('bible:' || v_phone), ('bible-ip:' || v_ip);
    delete from public.login_attempts where failed_at < now() - interval '1 day';
    return jsonb_build_object('statut', 'inconnu');
  end if;
  return jsonb_build_object('statut', 'trouve', 'membre', app.bible_identity(v_person));
end $$;

-- Sends the days read; answers who the reader is. The first seven arguments are
-- those the app has always sent. p_confirme: the reader said "yes, it is me".
create function public.bible_sync(p_device text, p_prenom text, p_nom text, p_postnom text, p_telephone text, p_eglise text, p_jours integer[],
                                  p_dates jsonb default null, p_fiche jsonb default null, p_confirme boolean default false,
                                  p_lectures integer default 0, p_lien text default null, p_church text default 'slm') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org uuid; r public.bible_readers; l public.bible_readers; v_hash text; v_phone text := app.login_phone(p_telephone);
  v_names text := concat_ws(' ', p_prenom, p_nom, p_postnom); v_days integer[]; v_on jsonb := '{}'; v_match uuid;
  v_ip text := coalesce(host(app.request_ip()), '-'); v_today date := (now() at time zone 'Africa/Lubumbashi')::date; v_new boolean;
begin
  select id into v_org from public.organizations where slug = p_church and status = 'active';
  if v_org is null or p_device is null or char_length(p_device) not between 8 and 80 or coalesce(cardinality(p_jours), 0) > 400
     or octet_length(coalesce(p_dates::text, '')) > 20000 or octet_length(coalesce(p_fiche::text, '')) > 2000 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  v_hash := encode(sha256(convert_to('bible-device:' || p_device, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(v_hash, 0));
  select * into r from public.bible_readers where organization_id = v_org and device_hash = v_hash;
  v_new := r.id is null;

  if p_lien is not null then
    delete from public.bible_readers where organization_id = v_org and status = 'link' and created_at > now() - interval '15 minutes'
       and device_hash = encode(sha256(convert_to('bible-link:' || p_lien, 'UTF8')), 'hex') returning * into l;
  end if;
  if l.id is null and (coalesce(btrim(p_prenom), '') = '' or (v_phone is null and v_new)) then
    return jsonb_build_object('statut', 'incomplet');
  end if;
  if v_new and l.id is null then
    if (select count(*) from public.login_attempts a where a.phone = 'bible-new:' || v_ip and a.failed_at > now() - interval '1 hour') >= 60
       or (select count(*) from public.bible_readers b where b.organization_id = v_org and b.status = 'waiting') >= 3000 then
      return jsonb_build_object('statut', 'plus_tard');
    end if;
    insert into public.login_attempts (phone) values ('bible-new:' || v_ip);
  end if;

  select coalesce(array_agg(distinct d order by d), '{}') into v_days from unnest(p_jours) d where d between 1 and 400;
  if jsonb_typeof(p_dates) = 'object' then
    select coalesce(jsonb_object_agg(key, value), '{}') into v_on from jsonb_each_text(p_dates)
    where key ~ '^\d{1,3}$' and value ~ '^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|1\d|2[0-8])$|^20\d\d-(0[13-9]|1[0-2])-(29|30)$|^20\d\d-(0[13578]|1[02])-31$';
  end if;
  -- Who is it? A device opened from the member space: that person. Otherwise
  -- the number and the name. A linked reader stays linked unless another person
  -- now uses the device.
  if l.id is not null then
    v_match := l.person_id;
  elsif r.trusted then
    v_match := r.person_id;
  else
    v_match := app.bible_person(v_org, v_phone, v_names, case when p_confirme then 1.6 else 2 end);
    if v_match is null and r.person_id is not null then
      select p.id into v_match from public.persons p where p.id = r.person_id and p.archived_at is null and app.name_score(v_names, p) >= 1;
    end if;
  end if;
  if exists (select 1 from public.persons p where p.id = v_match and p.archived_at is not null) then v_match := null; end if;

  -- The same person going on with the same reading: nothing already received is lost.
  if not v_new and coalesce(p_lectures, 0) <= r.cycles and (r.person_id is null or r.person_id is not distinct from v_match) then
    select array_agg(distinct d order by d) into v_days from unnest(v_days || r.days) d;
    v_on := r.days_on || v_on;
  end if;
  v_days := coalesce(v_days, '{}');

  insert into public.bible_readers as b (organization_id, device_hash, person_id, status, trusted, first_name, last_name, other_names, phone, church_name, gender, area, date_of_birth,
                                         days, days_on, cycles, last_read_on, linked_at)
  values (v_org, v_hash, v_match, case when v_match is null then 'waiting' else 'linked' end, l.id is not null,
          left(btrim(p_prenom), 60), left(btrim(p_nom), 60), nullif(left(btrim(p_postnom), 60), ''), v_phone, nullif(left(btrim(p_eglise), 80), ''),
          case p_fiche ->> 'sexe' when 'Femme' then 'female' when 'Homme' then 'male' end, nullif(left(btrim(p_fiche ->> 'quartier'), 120), ''),
          case when p_fiche ->> 'naissance' ~ '^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|1\d|2[0-8])$|^(19|20)\d\d-(0[13-9]|1[0-2])-(29|30)$|^(19|20)\d\d-(0[13578]|1[02])-31$' then (p_fiche ->> 'naissance')::date end,
          v_days, v_on, greatest(coalesce(p_lectures, 0), 0), case when cardinality(v_days) > 0 then v_today end, case when v_match is not null then now() end)
  on conflict (organization_id, device_hash) do update set
    person_id = excluded.person_id,
    status = case when excluded.person_id is not null then 'linked' when b.status = 'ignored' then 'ignored' else 'waiting' end,
    trusted = (b.trusted or excluded.trusted) and excluded.person_id is not null,
    first_name = coalesce(nullif(excluded.first_name, ''), b.first_name), last_name = coalesce(nullif(excluded.last_name, ''), b.last_name),
    other_names = coalesce(excluded.other_names, b.other_names), phone = coalesce(excluded.phone, b.phone), church_name = coalesce(excluded.church_name, b.church_name),
    gender = coalesce(excluded.gender, b.gender), area = coalesce(excluded.area, b.area), date_of_birth = coalesce(excluded.date_of_birth, b.date_of_birth),
    last_read_on = case when excluded.days <> b.days and cardinality(excluded.days) > 0 then v_today else b.last_read_on end,
    days = excluded.days, days_on = excluded.days_on, cycles = greatest(excluded.cycles, b.cycles),
    linked_at = case when excluded.person_id is not distinct from b.person_id then b.linked_at else excluded.linked_at end, updated_at = now()
  returning * into r;
  perform app.bible_push(r.id);

  return jsonb_build_object('statut', case when r.person_id is null then 'attente' else 'lie' end, 'membre', app.bible_identity(r.person_id), 'compte', r.trusted,
    'jours', case when r.trusted then (
      select coalesce(jsonb_object_agg(c.day_number, to_char(c.completed_at at time zone 'Africa/Lubumbashi', 'YYYY-MM-DD')), '{}')
      from public.reading_completions c join public.reading_enrollments e on e.id = c.enrollment_id join public.reading_plans p on p.id = e.plan_id
      where e.person_id = r.person_id and p.organization_id = v_org and p.reader_app = 'bible-2027' and r.cycles = 0) end);
end $$;

-- ---------------------------------------------------------------------------
-- What Church OS calls (signed in)
-- ---------------------------------------------------------------------------
-- "Ouvrir le Lecteur de la Bible" in the member space: a secret that opens one
-- device as this person, once, within fifteen minutes.
create function public.bible_app_link(p_organization_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_person uuid; v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  select p.id into v_person from public.persons p
  where p.organization_id = p_organization_id and p.profile_id = (select auth.uid()) and p.archived_at is null and app.is_active() and p_organization_id = any (app.org_ids());
  if v_person is null then raise exception 'no record' using errcode = '42501'; end if;
  delete from public.bible_readers where status = 'link' and (person_id = v_person or created_at < now() - interval '1 day');
  insert into public.bible_readers (organization_id, device_hash, person_id, status)
  values (p_organization_id, encode(sha256(convert_to('bible-link:' || v_token, 'UTF8')), 'hex'), v_person, 'link');
  return v_token;
end $$;

-- Readers the database did not recognise, with the records they could be.
create function public.bible_readers_waiting(p_organization_id uuid)
returns table (id uuid, first_name text, last_name text, other_names text, phone text, church_name text, area text, done integer, last_read_on date, created_at timestamptz, suggestions jsonb)
language sql stable security definer set search_path = '' as $$
  select b.id, b.first_name, b.last_name, b.other_names, b.phone, b.church_name, b.area, cardinality(b.days), b.last_read_on, b.created_at,
    (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'number', s.member_number, 'phone', s.phone, 'same_phone', s.same_phone) order by s.same_phone desc, s.score desc, s.name), '[]')
     from (select p.id, concat_ws(' ', p.first_name, p.last_name, p.other_names) as name, m.member_number, p.phone, coalesce(app.login_phone(p.phone) = b.phone, false) as same_phone,
                  app.name_score(concat_ws(' ', b.first_name, b.last_name, b.other_names), p) as score
           from public.persons p left join public.members m on m.person_id = p.id and m.archived_at is null
           where p.organization_id = b.organization_id and p.archived_at is null
             and (app.name_score(concat_ws(' ', b.first_name, b.last_name, b.other_names), p) >= 1.6 or app.login_phone(p.phone) = b.phone)
           order by 5 desc, 6 desc limit 4) s)
  from public.bible_readers b
  where b.organization_id = p_organization_id and b.status = 'waiting' and app.is_active() and p_organization_id = any (app.permission_org_ids('persons.edit'))
  order by b.created_at desc limit 60
$$;

create function app.bible_reader(p_reader uuid, p_permission text) returns public.bible_readers
language plpgsql stable security definer set search_path = '' as $$
declare r public.bible_readers;
begin
  select * into r from public.bible_readers b where b.id = p_reader and b.status in ('waiting', 'ignored');
  if r.id is null or not app.is_active() or not (r.organization_id = any (app.permission_org_ids(p_permission))) then raise exception 'not allowed' using errcode = '42501'; end if;
  return r;
end $$;

create function public.bible_reader_link(p_reader uuid, p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.bible_readers := app.bible_reader(p_reader, 'persons.edit');
begin
  -- The record's missing number is the one the reader gave.
  update public.persons set phone = coalesce(phone, '+' || r.phone) where id = p_person and organization_id = r.organization_id and archived_at is null;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.bible_readers set person_id = p_person, status = 'linked', linked_by = (select auth.uid()), linked_at = now(), updated_at = now() where id = r.id;
  perform app.bible_push(r.id);
end $$;

create function public.bible_reader_create(p_reader uuid, p_branch uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.bible_readers := app.bible_reader(p_reader, 'persons.create'); v_id uuid;
begin
  if not exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = r.organization_id and b.id = any (app.branch_ids('persons.create'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, other_names, phone, gender, date_of_birth, address)
  values (r.organization_id, p_branch, 'visitor', r.first_name, coalesce(nullif(r.last_name, ''), '—'), r.other_names, '+' || r.phone, r.gender, r.date_of_birth, r.area)
  returning id into v_id;
  update public.bible_readers set person_id = v_id, status = 'linked', linked_by = (select auth.uid()), linked_at = now(), updated_at = now() where id = r.id;
  perform app.bible_push(r.id);
  return v_id;
end $$;

create function public.bible_reader_ignore(p_reader uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.bible_readers := app.bible_reader(p_reader, 'persons.edit');
begin
  update public.bible_readers set status = 'ignored', updated_at = now() where id = r.id;
end $$;

revoke all on function app.name_words(text), app.name_score(text, public.persons), app.bible_person(uuid, text, text, numeric), app.bible_identity(uuid), app.bible_push(uuid), app.bible_reader(uuid, text) from public, anon, authenticated;
revoke all on function public.bible_member(text, text, text, text), public.bible_sync(text, text, text, text, text, text, integer[], jsonb, jsonb, boolean, integer, text, text),
  public.bible_app_link(uuid), public.bible_readers_waiting(uuid), public.bible_reader_link(uuid, uuid), public.bible_reader_create(uuid, uuid), public.bible_reader_ignore(uuid) from public, anon;
grant execute on function public.bible_member(text, text, text, text), public.bible_sync(text, text, text, text, text, text, integer[], jsonb, jsonb, boolean, integer, text, text) to anon, authenticated;
grant execute on function public.bible_app_link(uuid), public.bible_readers_waiting(uuid), public.bible_reader_link(uuid, uuid), public.bible_reader_create(uuid, uuid), public.bible_reader_ignore(uuid) to authenticated;
