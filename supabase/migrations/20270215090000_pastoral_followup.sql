-- CHURCH OS · What the pastor does around an interview (owner, 29 Dec 2026):
--  1. notes written during the interview, tied to it;
--  2. people grouped under the same need ("Emploi", "Mariage"…);
--  3. a person or a whole group entrusted to someone the pastor chooses;
--  4. the pastor's agenda shared with the people the pastor wishes.
--
-- Confidentiality:
--  * notes, groups and entrusted follow-ups are read by those who already read
--    the notes: the pastors of the church (care.appointments.manage) and the
--    senior pastor (care.interviews.all). Never by administrators;
--  * whoever receives a follow-up reads the name, telephone and district of the
--    person and the instruction written for them. Not the notes, not the sheet,
--    and the need only when the pastor ticks it;
--  * notifications carry no name and no subject.

create function app.care_branch_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct b), '{}') from unnest(app.branch_ids('care.appointments.manage') || app.branch_ids('care.interviews.all')) b
$$;
revoke all on function app.care_branch_ids() from public, anon;
grant execute on function app.care_branch_ids() to authenticated;

-- The same name typed twice: capitals, accents and spaces do not count.
create function app.care_key(p_text text) returns text
language sql immutable parallel safe set search_path = '' as $$ select app.fold(regexp_replace(btrim(coalesce(p_text, '')), '\s+', ' ', 'g')) $$;
revoke all on function app.care_key(text) from public;
grant execute on function app.care_key(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 1. Notes tied to the interview during which they were written.
-- ---------------------------------------------------------------------------
alter table public.pastoral_comments add column interview_id uuid;
alter table public.pastoral_comments add foreign key (organization_id, interview_id)
  references public.pastoral_interviews (organization_id, id) on delete set null (interview_id);
create index pastoral_comments_interview_idx on public.pastoral_comments (interview_id) where interview_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Needs (the groups) and the people in each.
-- ---------------------------------------------------------------------------
create table public.pastoral_needs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name            text not null check (char_length(btrim(name)) between 1 and 40),
  name_key        text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, name_key)
);

create table public.pastoral_need_people (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  need_id         uuid not null,
  person_id       uuid,
  external_name   text check (external_name is null or char_length(btrim(external_name)) between 1 and 160),
  status          text not null default 'open' check (status in ('open', 'resolved')),
  resolved_on     date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, need_id) references public.pastoral_needs (organization_id, id) on delete cascade,
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check (person_id is not null or external_name is not null)
);
create unique index pastoral_need_people_person_idx on public.pastoral_need_people (need_id, person_id) where person_id is not null;
create unique index pastoral_need_people_name_idx on public.pastoral_need_people (need_id, app.care_key(external_name)) where person_id is null;
create index pastoral_need_people_branch_idx on public.pastoral_need_people (organization_id, branch_id);
create index pastoral_need_people_who_idx on public.pastoral_need_people (person_id) where person_id is not null;
create index pastoral_need_people_need_idx on public.pastoral_need_people (organization_id, need_id);

-- One spelling per need: capitals, accents and spaces do not make a second group.
create function app.need_key() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.name := regexp_replace(btrim(new.name), '\s+', ' ', 'g');
  new.name_key := app.care_key(new.name);
  if new.name_key = '' then raise exception 'a need has a name' using errcode = '23514'; end if;
  return new;
end $$;
create trigger pastoral_needs_key before insert or update on public.pastoral_needs for each row execute function app.need_key();

create function app.need_resolved() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.need_id, new.person_id, new.branch_id, new.external_name) is distinct from (old.need_id, old.person_id, old.branch_id, old.external_name) and app.is_api_user() then
    raise exception 'the person and the need are fixed' using errcode = '42501';
  end if;
  new.resolved_on := case when new.status = 'resolved' then coalesce(new.resolved_on, app.org_today(new.organization_id)) end;
  return new;
end $$;
create trigger pastoral_need_people_state before insert or update on public.pastoral_need_people for each row execute function app.need_resolved();

-- A note files its person under the need it is about, by itself.
create function app.file_note_under_need() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_need uuid;
begin
  if tg_op = 'UPDATE' and new.label = old.label then return null; end if;
  insert into public.pastoral_needs (organization_id, name, name_key) values (new.organization_id, new.label, '-')
  on conflict (organization_id, name_key) do nothing;
  select id into v_need from public.pastoral_needs
   where organization_id = new.organization_id and name_key = app.care_key(new.label);
  if new.person_id is not null then
    insert into public.pastoral_need_people (organization_id, branch_id, need_id, person_id) values (new.organization_id, new.branch_id, v_need, new.person_id)
    on conflict (need_id, person_id) where person_id is not null do update set status = 'open', resolved_on = null;
  else
    insert into public.pastoral_need_people (organization_id, branch_id, need_id, external_name) values (new.organization_id, new.branch_id, v_need, new.external_name)
    on conflict (need_id, (app.care_key(external_name))) where person_id is null do update set status = 'open', resolved_on = null;
  end if;
  return null;
end $$;
create trigger zz_pastoral_comments_need after insert or update of label on public.pastoral_comments
  for each row execute function app.file_note_under_need();

-- The notes already written: the most used spelling names the group.
insert into public.pastoral_needs (organization_id, name, name_key)
select distinct on (organization_id, app.care_key(label)) organization_id, label, '-'
from (select organization_id, label, count(*) n from public.pastoral_comments group by 1, 2) s
order by organization_id, app.care_key(label), n desc, label;
insert into public.pastoral_need_people (organization_id, branch_id, need_id, person_id, external_name)
select distinct on (n.id, coalesce(c.person_id::text, app.care_key(c.external_name))) c.organization_id, c.branch_id, n.id, c.person_id, case when c.person_id is null then c.external_name end
from public.pastoral_comments c
join public.pastoral_needs n on n.organization_id = c.organization_id and n.name_key = app.care_key(c.label)
order by n.id, coalesce(c.person_id::text, app.care_key(c.external_name)), c.comment_on desc;

-- ---------------------------------------------------------------------------
-- 3. Follow-ups entrusted to someone, with their news.
-- ---------------------------------------------------------------------------
create table public.pastoral_assignments (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  branch_id           uuid not null,
  person_id           uuid,
  external_name       text check (external_name is null or char_length(btrim(external_name)) between 1 and 160),
  need_id             uuid,
  assignee_profile_id uuid not null references public.profiles (id),
  assigned_by         uuid not null references public.profiles (id),
  instruction         text not null check (char_length(btrim(instruction)) between 2 and 1000),
  show_need           boolean not null default false,
  due_on              date,
  status              text not null default 'open' check (status in ('open', 'done', 'returned', 'withdrawn')),
  closed_at           timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, need_id) references public.pastoral_needs (organization_id, id) on delete set null (need_id),
  check (person_id is not null or external_name is not null),
  check ((status = 'open') = (closed_at is null))
);
create index pastoral_assignments_branch_idx on public.pastoral_assignments (organization_id, branch_id);
create index pastoral_assignments_assignee_idx on public.pastoral_assignments (assignee_profile_id, status);
create index pastoral_assignments_by_idx on public.pastoral_assignments (assigned_by);
create index pastoral_assignments_person_idx on public.pastoral_assignments (person_id) where person_id is not null;
create index pastoral_assignments_need_idx on public.pastoral_assignments (organization_id, need_id) where need_id is not null;

create table public.pastoral_assignment_news (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  assignment_id     uuid not null,
  author_profile_id uuid not null references public.profiles (id),
  author_name       text not null check (char_length(author_name) <= 200),
  body              text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at        timestamptz not null default now(),
  foreign key (organization_id, assignment_id) references public.pastoral_assignments (organization_id, id) on delete cascade
);
create index pastoral_assignment_news_idx on public.pastoral_assignment_news (assignment_id, created_at);
create index pastoral_assignment_news_org_idx on public.pastoral_assignment_news (organization_id, assignment_id);

do $$
declare t text;
begin
  foreach t in array array['pastoral_needs', 'pastoral_need_people', 'pastoral_assignments'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  create trigger pastoral_assignment_news_lock_tenant before update on public.pastoral_assignment_news for each row execute function app.lock_tenant_key();
  foreach t in array array['pastoral_needs', 'pastoral_need_people', 'pastoral_assignments', 'pastoral_assignment_news'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
-- No general audit log: who has which need is not for administrators.
grant update, delete on public.pastoral_need_people to authenticated;

create policy pastoral_needs_select on public.pastoral_needs for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.branches b where b.organization_id = pastoral_needs.organization_id and b.id = any ((select app.care_branch_ids())::uuid[])));
create policy pastoral_need_people_select on public.pastoral_need_people for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.care_branch_ids())::uuid[]));
create policy pastoral_need_people_update on public.pastoral_need_people for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.care_branch_ids())::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.care_branch_ids())::uuid[]));
create policy pastoral_need_people_delete on public.pastoral_need_people for delete to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.care_branch_ids())::uuid[]));
create policy pastoral_assignments_select on public.pastoral_assignments for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.care_branch_ids())::uuid[]));
create policy pastoral_assignment_news_select on public.pastoral_assignment_news for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.pastoral_assignments a where a.id = assignment_id and a.branch_id = any ((select app.care_branch_ids())::uuid[])));

-- The people a pastor names, each with their church: "m:<person>" or "x:<name>".
create function app.care_people(p_organization_id uuid, p_people text[], p_branch_id uuid)
returns table (person_id uuid, external_name text, branch_id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare v text; v_branches uuid[] := app.care_branch_ids(); v_branch uuid; v_id uuid;
begin
  if coalesce(cardinality(p_people), 0) not between 1 and 300 then raise exception 'choose someone' using errcode = '23514'; end if;
  foreach v in array p_people loop
    if v ~ '^m:[0-9a-f-]{36}$' then
      v_id := substr(v, 3)::uuid;
      select p.primary_branch_id into v_branch from public.persons p where p.id = v_id and p.organization_id = p_organization_id and p.archived_at is null;
      if v_branch is null or not v_branch = any (v_branches) then raise exception 'not one of your people' using errcode = '42501'; end if;
      person_id := v_id; external_name := null; branch_id := v_branch; return next;
    elsif v like 'x:%' and char_length(btrim(substr(v, 3))) between 1 and 160 then
      -- Someone outside the register belongs to the church where they were received.
      select s.branch_id into v_branch from (
        select i.branch_id, i.created_at from public.pastoral_interviews i where i.organization_id = p_organization_id and i.person_id is null and app.care_key(i.external_name) = app.care_key(substr(v, 3)) and i.branch_id = any (v_branches)
        union all
        select c.branch_id, c.created_at from public.pastoral_comments c where c.organization_id = p_organization_id and c.person_id is null and app.care_key(c.external_name) = app.care_key(substr(v, 3)) and c.branch_id = any (v_branches)
        order by 2 desc limit 1) s;
      v_branch := coalesce(v_branch, p_branch_id);
      if v_branch is null or not v_branch = any (v_branches)
         or not exists (select 1 from public.branches b where b.id = v_branch and b.organization_id = p_organization_id) then raise exception 'not one of your people' using errcode = '42501'; end if;
      person_id := null; external_name := regexp_replace(btrim(substr(v, 3)), '\s+', ' ', 'g'); branch_id := v_branch; return next;
    else raise exception 'choose someone' using errcode = '22023';
    end if;
  end loop;
end $$;
revoke all on function app.care_people(uuid, text[], uuid) from public, anon, authenticated;

-- Puts one or several people under a need; the need is created when it is new.
create function public.group_people_under_need(p_organization_id uuid, p_name text, p_people text[] default '{}', p_branch_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_need uuid; v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
begin
  if not app.is_active() or not p_organization_id = any (app.org_ids())
     or not exists (select 1 from public.branches b where b.organization_id = p_organization_id and b.id = any (app.care_branch_ids())) then
    raise exception 'for the pastors' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'a need has a short name' using errcode = '23514'; end if;
  insert into public.pastoral_needs (organization_id, name, name_key) values (p_organization_id, v_name, '-') on conflict (organization_id, name_key) do nothing;
  select id into v_need from public.pastoral_needs where organization_id = p_organization_id and name_key = app.care_key(v_name);
  if coalesce(cardinality(p_people), 0) > 0 then
    insert into public.pastoral_need_people (organization_id, branch_id, need_id, person_id)
    select p_organization_id, w.branch_id, v_need, w.person_id from app.care_people(p_organization_id, p_people, p_branch_id) w where w.person_id is not null
    on conflict (need_id, person_id) where person_id is not null do update set status = 'open', resolved_on = null;
    insert into public.pastoral_need_people (organization_id, branch_id, need_id, external_name)
    select distinct on (app.care_key(w.external_name)) p_organization_id, w.branch_id, v_need, w.external_name from app.care_people(p_organization_id, p_people, p_branch_id) w where w.person_id is null
    on conflict (need_id, (app.care_key(external_name))) where person_id is null do update set status = 'open', resolved_on = null;
  end if;
  return v_need;
end $$;

-- A new name for a need. Taking the name of another need joins the two groups.
create function public.rename_need(p_need_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare n public.pastoral_needs; v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'); v_other uuid;
begin
  select * into n from public.pastoral_needs where id = p_need_id for update;
  if n.id is null or not app.is_active() or not n.organization_id = any (app.org_ids())
     or not (n.created_by = (select auth.uid()) and cardinality(app.care_branch_ids()) > 0
             or exists (select 1 from public.branches b where b.organization_id = n.organization_id and b.id = any (app.branch_ids('care.interviews.all')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 40 then raise exception 'a need has a short name' using errcode = '23514'; end if;
  select id into v_other from public.pastoral_needs where organization_id = n.organization_id and name_key = app.care_key(v_name) and id <> n.id;
  if v_other is null then
    update public.pastoral_needs set name = v_name where id = n.id;
    v_other := n.id;
  else
    delete from public.pastoral_need_people d where d.need_id = n.id and exists (
      select 1 from public.pastoral_need_people k where k.need_id = v_other
        and (k.person_id = d.person_id or (k.person_id is null and d.person_id is null and app.care_key(k.external_name) = app.care_key(d.external_name))));
    update public.pastoral_need_people set need_id = v_other where need_id = n.id;
    update public.pastoral_assignments set need_id = v_other where need_id = n.id;
  end if;
  -- The labels of the notes follow.
  update public.pastoral_comments c set label = v_name
   where c.organization_id = n.organization_id and app.care_key(c.label) = n.name_key;
  if v_other <> n.id then delete from public.pastoral_needs where id = n.id; end if;
  return v_other;
end $$;

-- An empty group is removed; one with people or notes is not.
create function public.remove_need(p_need_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.pastoral_needs;
begin
  select * into n from public.pastoral_needs where id = p_need_id for update;
  if n.id is null or not app.is_active() or not exists (select 1 from public.branches b where b.organization_id = n.organization_id and b.id = any (app.care_branch_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.pastoral_need_people p where p.need_id = n.id)
     or exists (select 1 from public.pastoral_comments c where c.organization_id = n.organization_id and app.care_key(c.label) = n.name_key) then
    raise exception 'the group is not empty' using errcode = '23514';
  end if;
  delete from public.pastoral_needs where id = n.id;
end $$;

-- Everyone with a login in the church: for entrusting a follow-up or sharing an
-- agenda. For pastors. "is_staff" says whether they hold more than a member's role.
create function public.church_accounts(p_organization_id uuid)
returns table (profile_id uuid, display_name text, phone text, is_staff boolean)
language sql stable security definer set search_path = '' as $$
  select pr.id,
         coalesce(nullif(btrim(pr.display_name), ''), (select x.first_name || ' ' || x.last_name from public.persons x where x.profile_id = pr.id and x.organization_id = p_organization_id and x.archived_at is null limit 1), '—'),
         (select x.phone from public.persons x where x.profile_id = pr.id and x.organization_id = p_organization_id and x.archived_at is null limit 1),
         exists (select 1 from public.role_assignments ra join public.roles r on r.id = ra.role_id where ra.profile_id = pr.id and ra.organization_id = p_organization_id and ra.revoked_at is null and r.code <> 'member')
  from public.profiles pr
  where app.is_active() and p_organization_id = any (app.org_ids())
    and exists (select 1 from public.branches b where b.organization_id = p_organization_id and b.id = any (app.care_branch_ids() || app.branch_ids('planning.calendar')))
    and exists (select 1 from public.role_assignments ra where ra.profile_id = pr.id and ra.organization_id = p_organization_id and ra.revoked_at is null)
  order by 4 desc, 2
$$;

create function app.tell(p_org uuid, p_to uuid, p_topic text, p_title text, p_body text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_to = (select auth.uid()) then return; end if;
  perform app.comm_flow(true);
  insert into public.notifications (organization_id, profile_id, topic, title, body, link, source_kind)
  values (p_org, p_to, p_topic, p_title, p_body, p_link, 'pastoral');
  perform app.comm_flow(false);
end $$;
revoke all on function app.tell(uuid, uuid, text, text, text, text) from public, anon, authenticated;

-- Entrusts one person, several, or everyone still followed in a need.
-- Someone already entrusted to the same person is left as they are.
create function public.entrust_followup(p_organization_id uuid, p jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_to uuid := nullif(p ->> 'assignee', '')::uuid; v_need uuid := nullif(p ->> 'need_id', '')::uuid; v_due date := nullif(p ->> 'due_on', '')::date;
  v_text text := btrim(coalesce(p ->> 'instruction', '')); v_people text[]; v_count integer;
begin
  if not app.is_active() or not p_organization_id = any (app.org_ids()) then raise exception 'not allowed' using errcode = '42501'; end if;
  if char_length(v_text) not between 2 and 1000 then raise exception 'say what to do' using errcode = '23514'; end if;
  if v_due < app.org_today(p_organization_id) then raise exception 'a day to come' using errcode = '23514'; end if;
  if v_to is null or not exists (select 1 from public.role_assignments ra where ra.profile_id = v_to and ra.organization_id = p_organization_id and ra.revoked_at is null) then
    raise exception 'choose someone of the church' using errcode = '23514';
  end if;
  if v_need is not null and not exists (select 1 from public.pastoral_needs n where n.id = v_need and n.organization_id = p_organization_id) then raise exception 'unknown need' using errcode = '23514'; end if;
  if coalesce(jsonb_array_length(p -> 'people'), 0) > 0 then
    select array_agg(value) into v_people from jsonb_array_elements_text(p -> 'people');
  elsif v_need is not null then
    select array_agg(coalesce('m:' || k.person_id, 'x:' || k.external_name)) into v_people
    from public.pastoral_need_people k left join public.persons x on x.id = k.person_id
    where k.need_id = v_need and k.status = 'open' and k.branch_id = any (app.care_branch_ids()) and (k.person_id is null or (x.archived_at is null and x.primary_branch_id = any (app.care_branch_ids())));
  end if;
  insert into public.pastoral_assignments (organization_id, branch_id, person_id, external_name, need_id, assignee_profile_id, assigned_by, instruction, show_need, due_on)
  select p_organization_id, w.branch_id, w.person_id, w.external_name, v_need, v_to, (select auth.uid()), v_text, coalesce((p ->> 'show_need')::boolean, false) and v_need is not null, v_due
  from app.care_people(p_organization_id, v_people, null) w
  where not exists (select 1 from public.pastoral_assignments a where a.organization_id = p_organization_id and a.status = 'open' and a.assignee_profile_id = v_to
                    and (a.person_id = w.person_id or (a.person_id is null and w.person_id is null and app.care_key(a.external_name) = app.care_key(w.external_name))));
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'already entrusted to this person' using errcode = '23505'; end if;
  perform app.tell(p_organization_id, v_to, 'service', case when v_count = 1 then 'Le pasteur vous confie une personne' else 'Le pasteur vous confie ' || v_count || ' personnes' end,
                   'Ouvrez cette page pour lire qui contacter et ce qui vous est demandé.', '/me/entrusted');
  return v_count;
end $$;

-- What was entrusted to me: enough to reach the person, never the notes.
create function public.my_entrusted(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'status', a.status, 'instruction', a.instruction, 'due_on', a.due_on, 'created_at', a.created_at, 'closed_at', a.closed_at,
           'name', coalesce(nullif(concat_ws(' ', x.last_name, x.other_names, x.first_name), ''), a.external_name),
           'phone', case when a.status = 'open' then coalesce(x.phone, (select b.phone from public.interview_bookings b where a.person_id is null and b.organization_id = a.organization_id and b.person_id is null and app.care_key(b.external_name) = app.care_key(a.external_name) and b.phone is not null order by b.created_at desc limit 1)) end,
           'district', case when a.status = 'open' then nullif(concat_ws(', ', nullif(x.address, ''), nullif(x.custom_fields ->> 'quartier', '')), '') end,
           'need', case when a.show_need then n.name end,
           'by', coalesce(nullif(btrim(p.display_name), ''), '—'),
           'news', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'body', w.body, 'by', w.author_name, 'mine', w.author_profile_id = (select auth.uid()), 'at', w.created_at) order by w.created_at), '[]') from public.pastoral_assignment_news w where w.assignment_id = a.id)
         ) order by (a.status = 'open') desc, a.due_on nulls last, a.created_at desc), '[]')
  from public.pastoral_assignments a
  join public.profiles p on p.id = a.assigned_by
  left join public.persons x on x.id = a.person_id
  left join public.pastoral_needs n on n.id = a.need_id
  where app.is_active() and p_organization_id = any (app.org_ids()) and a.organization_id = p_organization_id
    and a.assignee_profile_id = (select auth.uid()) and a.status <> 'withdrawn'
    and (a.status = 'open' or a.closed_at > now() - interval '60 days')
$$;

-- News of a follow-up. The one entrusted may also finish it or hand it back;
-- a pastor who reads it may answer, or open it again.
create function public.write_followup_news(p_id uuid, p_body text, p_status text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.pastoral_assignments; v_mine boolean; v_pastor boolean; v_text text := btrim(coalesce(p_body, ''));
begin
  select * into a from public.pastoral_assignments where id = p_id for update;
  v_mine := a.assignee_profile_id = (select auth.uid()); v_pastor := a.branch_id = any (app.care_branch_ids());
  if a.id is null or not app.is_active() or not a.organization_id = any (app.org_ids()) or not (v_mine or v_pastor) or a.status = 'withdrawn' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status is not null and not ((p_status in ('done', 'returned') and v_mine and a.status = 'open') or (p_status = 'open' and v_pastor and a.status <> 'open')) then
    raise exception 'not possible' using errcode = '23514';
  end if;
  if p_status is null and a.status <> 'open' then raise exception 'closed' using errcode = '23514'; end if;
  if char_length(v_text) > 2000 or (v_text = '' and p_status is distinct from 'done') then raise exception 'write a word' using errcode = '23514'; end if;
  if v_text <> '' then
    insert into public.pastoral_assignment_news (organization_id, assignment_id, author_profile_id, author_name, body) values (a.organization_id, a.id, (select auth.uid()), left(app.my_name(), 200), v_text);
  end if;
  if p_status is not null then
    update public.pastoral_assignments set status = p_status, closed_at = case when p_status = 'open' then null else now() end where id = a.id;
  end if;
  if v_mine then
    perform app.tell(a.organization_id, a.assigned_by, 'service', case p_status when 'done' then 'Un suivi confié est terminé' when 'returned' then 'Un suivi confié vous revient' else 'Des nouvelles d’un suivi confié' end,
                     'Ouvrez « Suivis confiés » pour lire.', '/app/care/appointments/entrusted');
  else
    perform app.tell(a.organization_id, a.assignee_profile_id, 'service', 'Le pasteur vous a répondu', 'Ouvrez cette page pour lire.', '/me/entrusted');
  end if;
end $$;

create function public.withdraw_followup(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.pastoral_assignments;
begin
  select * into a from public.pastoral_assignments where id = p_id for update;
  if a.id is null or not app.is_active() or not a.organization_id = any (app.org_ids())
     or not ((a.assigned_by = (select auth.uid()) and a.branch_id = any (app.care_branch_ids())) or a.branch_id = any (app.branch_ids('care.interviews.all'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if a.status = 'withdrawn' then return; end if;
  update public.pastoral_assignments set status = 'withdrawn', closed_at = now() where id = a.id;
end $$;

-- ---------------------------------------------------------------------------
-- 4. The pastor's agenda, shared with whom the pastor wishes: in full or only
--    the busy hours, with or without the right to add, until a day or not.
-- ---------------------------------------------------------------------------
alter table public.pastor_calendar_delegates
  add column detail text not null default 'full' check (detail in ('full', 'busy')),
  add column until_on date,
  add constraint pastor_calendar_delegates_busy_reads check (detail = 'full' or not can_book);

create or replace function app.is_calendar_delegate(p_org uuid, p_owner uuid, p_need_book boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and p_org = any (app.org_ids()) and exists (
    select 1 from public.pastor_calendar_delegates d
    where d.organization_id = p_org and d.owner_profile_id = p_owner and d.delegate_profile_id = (select auth.uid())
      and d.revoked_at is null and (d.until_on is null or d.until_on >= app.org_today(p_org)) and (not p_need_book or d.can_book))
$$;

create or replace function public.pastor_agenda(p_organization_id uuid, p_owner uuid, p_from timestamptz, p_to timestamptz)
returns table (entry_id uuid, kind text, title text, starts_at timestamptz, ends_at timestamptz, place text, is_private boolean, source text, conflict boolean)
language sql stable security definer set search_path = '' as $$
  with allowed as (
    select (p_owner = (select auth.uid()) and app.is_active() and p_organization_id = any (app.org_ids())) as owner,
           app.is_calendar_delegate(p_organization_id, p_owner) as delegate,
           exists (select 1 from public.pastor_calendar_delegates d where d.organization_id = p_organization_id and d.owner_profile_id = p_owner
                   and d.delegate_profile_id = (select auth.uid()) and d.revoked_at is null and d.detail = 'busy') as busy_only
  ),
  rows as (
    select e.id, e.kind, e.title, e.starts_at, e.ends_at, e.place, e.visibility = 'private' as is_private, 'entry'::text as source
    from public.pastor_calendar_entries e
    where e.organization_id = p_organization_id and e.owner_profile_id = p_owner and e.starts_at < p_to and e.ends_at > p_from
    union all
    select a.id, 'counselling', null, a.starts_at, a.ends_at, null, true, 'counselling'
    from public.counseling_appointments a
    where a.organization_id = p_organization_id and a.counselor_profile_id = p_owner and a.status = 'confirmed' and a.starts_at < p_to and a.ends_at > p_from
  ),
  shown as (
    select r.*, allowed.owner, not allowed.owner and (allowed.busy_only or r.is_private) as hidden, not allowed.owner and allowed.busy_only as bare from rows r, allowed where allowed.owner or allowed.delegate
  )
  select s.id, case when s.hidden and s.source = 'entry' then 'other' when s.bare then 'other' else s.kind end,
         case when s.source = 'counselling' or s.hidden then null else s.title end,
         s.starts_at, s.ends_at,
         case when s.source = 'counselling' or s.hidden then null else s.place end,
         s.is_private or s.hidden, case when s.bare then 'entry' else s.source end,
         not s.bare and exists (select 1 from rows o where o.id <> s.id and o.starts_at < s.ends_at and o.ends_at > s.starts_at)
  from shown s
  order by s.starts_at
$$;

drop function public.my_calendars(uuid);
create function public.my_calendars(p_organization_id uuid)
returns table (owner_profile_id uuid, display_name text, mine boolean, can_book boolean, detail text, until_on date)
language sql stable security definer set search_path = '' as $$
  select pr.id,
         coalesce(nullif(btrim(pr.display_name), ''),
                  (select p.first_name || ' ' || p.last_name from public.persons p where p.profile_id = pr.id and p.organization_id = p_organization_id and p.archived_at is null limit 1), '—'),
         pr.id = (select auth.uid()),
         pr.id = (select auth.uid()) or d.can_book, coalesce(d.detail, 'full'), d.until_on
  from public.profiles pr
  left join public.pastor_calendar_delegates d
    on d.owner_profile_id = pr.id and d.organization_id = p_organization_id and d.delegate_profile_id = (select auth.uid()) and d.revoked_at is null
       and (d.until_on is null or d.until_on >= app.org_today(p_organization_id))
  where app.is_active() and p_organization_id = any (app.org_ids())
    and ((pr.id = (select auth.uid()) and exists (select 1 from public.branches b where b.organization_id = p_organization_id and b.id = any (app.branch_ids('planning.calendar'))))
         or d.id is not null)
  order by 3 desc, 2
$$;

-- Shares my agenda with someone, or changes what they see.
create function public.share_my_agenda(p_organization_id uuid, p_profile uuid, p_detail text, p_can_book boolean, p_until date default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_me uuid := (select auth.uid());
begin
  if v_me is null or not app.is_active() or not p_organization_id = any (app.org_ids())
     or not exists (select 1 from public.branches b where b.organization_id = p_organization_id and b.id = any (app.branch_ids('planning.calendar'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_profile is null or p_profile = v_me or p_detail not in ('full', 'busy') or p_until < app.org_today(p_organization_id)
     or not exists (select 1 from public.role_assignments ra where ra.profile_id = p_profile and ra.organization_id = p_organization_id and ra.revoked_at is null) then
    raise exception 'choose someone of the church and a day to come' using errcode = '23514';
  end if;
  update public.pastor_calendar_delegates set detail = p_detail, can_book = coalesce(p_can_book, false) and p_detail = 'full', until_on = p_until
   where organization_id = p_organization_id and owner_profile_id = v_me and delegate_profile_id = p_profile and revoked_at is null
  returning id into v_id;
  if v_id is null then
    insert into public.pastor_calendar_delegates (organization_id, owner_profile_id, delegate_profile_id, detail, can_book, until_on)
    values (p_organization_id, v_me, p_profile, p_detail, coalesce(p_can_book, false) and p_detail = 'full', p_until) returning id into v_id;
    perform app.tell(p_organization_id, p_profile, 'service', left(app.my_name() || ' partage son agenda avec vous', 200), 'Ouvrez cette page pour voir ses disponibilités.', '/me/agenda');
  end if;
  return v_id;
end $$;

revoke all on function public.group_people_under_need(uuid, text, text[], uuid), public.rename_need(uuid, text), public.remove_need(uuid), public.church_accounts(uuid),
  public.entrust_followup(uuid, jsonb), public.my_entrusted(uuid), public.write_followup_news(uuid, text, text), public.withdraw_followup(uuid),
  public.my_calendars(uuid), public.share_my_agenda(uuid, uuid, text, boolean, date) from public, anon;
grant execute on function public.group_people_under_need(uuid, text, text[], uuid), public.rename_need(uuid, text), public.remove_need(uuid), public.church_accounts(uuid),
  public.entrust_followup(uuid, jsonb), public.my_entrusted(uuid), public.write_followup_news(uuid, text, text), public.withdraw_followup(uuid),
  public.my_calendars(uuid), public.share_my_agenda(uuid, uuid, text, boolean, date) to authenticated;
