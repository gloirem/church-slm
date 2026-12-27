-- CHURCH OS · "Devenir membre" on the church's own website (owner, 27 Dec 2026:
-- "Please move the member's form"). Same fields as SLM App 7.5's form.
--
-- A request from the public page waits in its own table and creates nobody.
-- The office accepts it (new member, or an existing record it recognises) or
-- refuses it. Accepting also writes the approved membership application, so
-- the history is the same as for an application made inside the app.

create table public.membership_requests (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  first_name      text not null check (char_length(btrim(first_name)) between 2 and 80),
  last_name       text not null check (char_length(btrim(last_name)) between 2 and 80),
  phone           text not null check (char_length(phone) <= 40),
  email           text check (email is null or char_length(email) <= 200),
  message         text check (message is null or char_length(message) <= 1000),
  status          text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  person_id       uuid,
  decided_at      timestamptz,
  decided_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check ((status = 'pending') = (decided_at is null))
);
create index membership_requests_branch_idx on public.membership_requests (branch_id, status);
create index membership_requests_org_branch_idx on public.membership_requests (organization_id, branch_id);
create index membership_requests_person_idx on public.membership_requests (organization_id, person_id) where person_id is not null;
create trigger membership_requests_lock_tenant before update on public.membership_requests for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.membership_requests for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.membership_requests for each row execute function app.audit();

revoke all on public.membership_requests from anon, authenticated;
grant all on public.membership_requests to service_role;
grant select on public.membership_requests to authenticated;
alter table public.membership_requests enable row level security;
-- Read by the office of the church asked for; written only by the functions below.
create policy membership_requests_select on public.membership_requests for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('persons.view'))::uuid[]));

-- The public form. It answers the same whether or not the person is known.
create function public.submit_membership_request(p_organization_slug text, p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o        public.organizations%rowtype;
  v_branch uuid;
  v_first  text; v_last text; v_phone text; v_email text; v_message text; v_nine text;
begin
  select * into o from public.organizations where slug = lower(btrim(coalesce(p_organization_slug, ''))) and status = 'active';
  if o.id is null then raise exception 'unknown_organization' using errcode = '22023'; end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 8000 then raise exception 'invalid' using errcode = '22023'; end if;
  v_first := btrim(regexp_replace(coalesce(p ->> 'first_name', ''), '[[:space:]]+', ' ', 'g'));
  v_last := upper(btrim(regexp_replace(coalesce(p ->> 'last_name', ''), '[[:space:]]+', ' ', 'g')));
  v_phone := btrim(coalesce(p ->> 'phone', ''));
  v_email := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_message := left(nullif(btrim(coalesce(p ->> 'message', '')), ''), 1000);
  if char_length(v_first) not between 2 and 80 or char_length(v_last) not between 2 and 80 or (v_first || v_last) ~ '[[:cntrl:]<>0-9]' then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_phone !~ '^\+?[0-9][0-9 ().-]{7,24}$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
  v_nine := right(regexp_replace(v_phone, '[^0-9]', '', 'g'), 9);
  if char_length(v_nine) < 9 then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if v_email is not null and (char_length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then raise exception 'invalid_email' using errcode = '22023'; end if;

  -- The church chosen in the list, else the headquarters.
  select b.id into v_branch from public.branches b
   where b.organization_id = o.id and b.archived_at is null and b.status = 'active'
   order by (b.id::text = coalesce(p ->> 'branch', '')) desc, b.is_headquarters desc, b.created_at limit 1;
  if v_branch is null then raise exception 'unknown_organization' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('membership_requests:' || o.id::text, 0));
  -- The same person pressing twice: nothing new to handle.
  if exists (select 1 from public.membership_requests q where q.organization_id = o.id and q.status = 'pending'
              and right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9) = v_nine
              and app.plain_name(q.first_name) = app.plain_name(v_first) and app.plain_name(q.last_name) = app.plain_name(v_last)) then
    return 'sent';
  end if;
  if (select count(*) from public.membership_requests q where q.organization_id = o.id and q.created_at > now() - interval '10 minutes') >= 20
     or (select count(*) from public.membership_requests q where q.organization_id = o.id and q.created_at > now() - interval '1 day'
           and right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9) = v_nine) >= 5 then
    raise exception 'too_many' using errcode = '54000';
  end if;
  insert into public.membership_requests (organization_id, branch_id, first_name, last_name, phone, email, message)
  values (o.id, v_branch, v_first, v_last, v_phone, v_email, v_message);
  return 'sent';
end $$;
revoke all on function public.submit_membership_request(text, jsonb) from public;
grant execute on function public.submit_membership_request(text, jsonb) to anon, authenticated;

-- What waits, with the records it may already be: same telephone, or same names. Only people the reader may see.
create function public.membership_requests_waiting(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_view uuid[] := app.branch_ids('persons.view'); v_edit uuid[] := app.branch_ids('persons.edit');
begin
  if (select auth.uid()) is null or not app.is_active() or not p_organization_id = any (app.org_ids()) then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'first_name', q.first_name, 'last_name', q.last_name, 'phone', q.phone, 'email', q.email, 'message', q.message,
      'branch', b.name, 'sent_at', q.created_at, 'can_decide', q.branch_id = any (v_edit),
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('person_id', x.id, 'name', x.name, 'phone', x.phone, 'status', x.status) order by x.same_phone desc, x.name), '[]'::jsonb)
                    from (select p.id, concat_ws(' ', p.last_name, p.other_names, p.first_name) as name, p.phone, m.status,
                                 right(regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9) as same_phone
                            from public.persons p left join public.members m on m.person_id = p.id and m.archived_at is null
                           where p.organization_id = q.organization_id and p.archived_at is null and p.primary_branch_id = any (v_edit)
                             and (right(regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9)
                                  or (app.plain_name(p.first_name) = app.plain_name(q.first_name)
                                      and app.plain_name(q.last_name) in (app.plain_name(p.last_name), app.plain_name(p.other_names), app.plain_name(p.last_name || coalesce(p.other_names, '')))))
                           order by same_phone desc limit 5) x)) order by q.created_at), '[]'::jsonb)
    from public.membership_requests q join public.branches b on b.id = q.branch_id
   where q.organization_id = p_organization_id and q.status = 'pending' and q.branch_id = any (v_view));
end $$;
revoke all on function public.membership_requests_waiting(uuid) from public, anon;
grant execute on function public.membership_requests_waiting(uuid) to authenticated;

-- Accept (p_person_id null: a new record is created; else that record is used) or refuse.
create function public.decide_membership_request(p_id uuid, p_accept boolean, p_person_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  q        public.membership_requests%rowtype;
  v_person uuid; v_branch uuid; v_member uuid; v_status text; v_archived timestamptz;
begin
  if (select auth.uid()) is null or not app.is_active() then raise exception 'sign-in required' using errcode = '42501'; end if;
  if p_accept is null then raise exception 'accept or refuse' using errcode = '22023'; end if;
  select * into q from public.membership_requests x where x.id = p_id for update;
  if q.id is null or not app.has_permission('persons.edit', q.organization_id, q.branch_id) then raise exception 'request not found or not allowed' using errcode = '42501'; end if;
  if q.status <> 'pending' then raise exception 'this request is already %', q.status using errcode = '23514'; end if;

  if p_accept then
    if p_person_id is null then
      if not app.has_permission('persons.create', q.organization_id, q.branch_id) then raise exception 'missing permission to register a person' using errcode = '42501'; end if;
      v_branch := q.branch_id;
      insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, phone, email)
      values (q.organization_id, v_branch, 'member', q.first_name, q.last_name, q.phone, q.email) returning id into v_person;
    else
      select p.id, p.primary_branch_id into v_person, v_branch from public.persons p
       where p.id = p_person_id and p.organization_id = q.organization_id and p.archived_at is null;
      if v_person is null or not app.has_permission('persons.edit', q.organization_id, v_branch) then raise exception 'person not found or not allowed' using errcode = '42501'; end if;
      -- Only blanks are filled: what the office already knows is kept.
      update public.persons set phone = coalesce(nullif(btrim(phone), ''), q.phone), email = coalesce(nullif(btrim(email), ''), q.email)
       where id = v_person and (nullif(btrim(phone), '') is null or (nullif(btrim(email), '') is null and q.email is not null));
    end if;
    select m.id, m.status, m.archived_at into v_member, v_status, v_archived from public.members m where m.person_id = v_person for update;
    if v_archived is not null then raise exception 'this member record is archived' using errcode = '23514'; end if;
    if v_status is distinct from 'active' then
      perform set_config('app.member_change_reason', 'membership request from the website accepted', true);
      if v_member is null then
        insert into public.members (organization_id, person_id, branch_id, status, joined_on) values (q.organization_id, v_person, v_branch, 'active', current_date);
      else
        update public.members set status = 'active', joined_on = coalesce(joined_on, current_date) where id = v_member;
      end if;
      update public.persons set person_type = 'member' where id = v_person and person_type <> 'member';
      perform set_config('app.member_change_reason', '', true);
      -- An application already waiting for this person is the same wish.
      update public.membership_applications set status = 'approved', decided_at = now(), decided_by = (select auth.uid()) where person_id = v_person and status = 'pending';
      if not found then
        insert into public.membership_applications (organization_id, branch_id, person_id, status, applied_on, note, decided_at, decided_by)
        values (q.organization_id, v_branch, v_person, 'approved', q.created_at::date, left(q.message, 500), now(), (select auth.uid()));
      end if;
    end if;
  end if;
  update public.membership_requests set status = case when p_accept then 'accepted' else 'rejected' end, person_id = v_person, decided_at = now(), decided_by = (select auth.uid()) where id = q.id;
  return v_person;
end $$;
revoke all on function public.decide_membership_request(uuid, boolean, uuid) from public, anon;
grant execute on function public.decide_membership_request(uuid, boolean, uuid) to authenticated;

-- "À faire aujourd'hui" counts them with the applications.
create or replace function public.my_todo(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); o uuid := p_organization_id; mine uuid[];
begin
  if me is null or not app.is_active() or not (o = any (app.org_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  mine := app.my_person_ids();
  return jsonb_build_object(
    'interviews_due', (select count(*) from public.pastoral_interviews i
                       where i.organization_id = o and i.archived_at is null
                         and i.next_followup_on between current_date - 30 and current_date + 7
                         and app.can_see_interview(i.branch_id, i.counselor_profile_id, i.created_by)),
    'my_tasks', (select count(*) from public.operational_tasks t
                 where t.organization_id = o and t.status = 'open' and t.assigned_person_id = any (mine)
                   and (t.due_on is null or t.due_on <= current_date + 7))
              + (select count(*) from public.ministry_tasks t
                 where t.organization_id = o and t.status in ('todo', 'in_progress') and t.assignee_person_id = any (mine)
                   and (t.due_on is null or t.due_on <= current_date + 7)),
    'applications', (select count(*) from public.membership_applications a
                     where a.organization_id = o and a.status = 'pending' and a.branch_id = any (app.branch_ids('persons.create')))
                  + (select count(*) from public.membership_requests q
                     where q.organization_id = o and q.status = 'pending' and q.branch_id = any (app.branch_ids('persons.edit'))),
    'facts', jsonb_build_object(
      'branch_details', not exists (select 1 from public.branches b where b.organization_id = o and b.archived_at is null and b.pastor_name is null),
      'other_accounts', exists (select 1 from public.role_assignments ra join public.roles r on r.id = ra.role_id
                                where ra.organization_id = o and ra.profile_id <> me and ra.revoked_at is null and r.code <> 'member'),
      'pastors', exists (select 1 from public.church_pastors c where c.organization_id = o and c.archived_at is null)
                 or exists (select 1 from public.branches b where b.organization_id = o and b.pastor_name is not null),
      'finance', exists (select 1 from public.fin_entries e where e.organization_id = o),
      'budget', exists (select 1 from public.fin_budget_lines l where l.organization_id = o),
      'income_sheet', exists (select 1 from public.fin_collections c where c.organization_id = o),
      'service', exists (select 1 from public.attendance_sessions s where s.organization_id = o),
      'interview', exists (select 1 from public.pastoral_interviews i where i.organization_id = o),
      'preaching', exists (select 1 from public.preaching_schedule p where p.organization_id = o),
      'reading_plan', exists (select 1 from public.reading_plans p where p.organization_id = o),
      'visitor', exists (select 1 from public.persons p where p.organization_id = o and p.person_type = 'visitor'),
      'member_phone', exists (select 1 from public.persons p where p.organization_id = o and p.phone is not null),
      'ministry_attendance', exists (select 1 from public.ministry_attendance a where a.organization_id = o),
      'ministry_report', exists (select 1 from public.ministry_reports r where r.organization_id = o)
    )
  );
end $$;
