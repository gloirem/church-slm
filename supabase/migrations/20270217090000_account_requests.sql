-- "Créer mon compte" (owner, 30 Dec 2026: "it doesn't ask to create an account").
--
-- No SMS is sent, so a number typed on a public page proves nothing: anybody may
-- know a member's name and number. The request therefore opens nothing by itself.
-- It waits for the church office, which sends the personal link by WhatsApp to the
-- number written on the member's record. Holding that telephone is the proof.
-- The same form serves for a forgotten password.

create table public.account_requests (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  first_name      text not null check (char_length(first_name) between 2 and 80),
  last_name       text not null check (char_length(last_name) between 2 and 80),
  phone           text not null check (phone ~ '^[1-9]\d{8,14}$'),
  link_sent_at    timestamptz,
  closed_at       timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index account_requests_waiting_idx on public.account_requests (organization_id, created_at) where closed_at is null;
create index account_requests_branch_idx on public.account_requests (organization_id, branch_id);
create index account_requests_phone_idx on public.account_requests (organization_id, phone);
create trigger account_requests_lock_tenant before update on public.account_requests for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.account_requests for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.account_requests for each row execute function app.audit();
alter table public.account_requests enable row level security;
revoke all on public.account_requests from anon, authenticated;
grant all on public.account_requests to service_role;
-- Read and written by the functions below only.
create policy account_requests_none on public.account_requests for select to authenticated using (false);

-- The public form. The same answer whether or not the person is known.
create function public.request_account(p_organization_slug text, p jsonb) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_org uuid; v_first text; v_last text; v_phone text; v_person uuid; v_branch uuid;
begin
  select id into v_org from public.organizations where slug = lower(btrim(coalesce(p_organization_slug, ''))) and status = 'active';
  if v_org is null or jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 2000 then raise exception 'invalid' using errcode = '22023'; end if;
  v_first := btrim(regexp_replace(coalesce(p ->> 'first_name', ''), '[[:space:]]+', ' ', 'g'));
  v_last := btrim(regexp_replace(coalesce(p ->> 'last_name', ''), '[[:space:]]+', ' ', 'g'));
  v_phone := app.login_phone(p ->> 'phone');
  if char_length(v_first) not between 2 and 80 or char_length(v_last) not between 2 and 80 or (v_first || v_last) ~ '[[:cntrl:]<>0-9]' then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_phone is null then raise exception 'invalid_phone' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('account_requests:' || v_org::text, 0));
  -- Already waiting, and nothing sent yet: nothing new to handle.
  if exists (select 1 from public.account_requests q where q.organization_id = v_org and q.phone = v_phone and q.closed_at is null and q.link_sent_at is null
              and app.plain_name(q.first_name) = app.plain_name(v_first) and app.plain_name(q.last_name) = app.plain_name(v_last)) then return 'sent'; end if;
  -- A whole congregation may scan the poster on the same Sunday.
  if (select count(*) from public.account_requests q where q.organization_id = v_org and q.created_at > now() - interval '10 minutes') >= 200
     or (select count(*) from public.account_requests q where q.organization_id = v_org and q.phone = v_phone and q.created_at > now() - interval '1 day') >= 5 then
    raise exception 'too_many' using errcode = '54000';
  end if;
  v_person := app.bible_person(v_org, v_phone, concat_ws(' ', v_last, v_first), 1.6);
  select b.id into v_branch from public.branches b
   where b.organization_id = v_org and b.archived_at is null and b.status = 'active'
   order by (b.id = (select p.primary_branch_id from public.persons p where p.id = v_person)) desc nulls last, b.is_headquarters desc, b.created_at limit 1;
  if v_branch is null then raise exception 'invalid' using errcode = '22023'; end if;
  -- A new request replaces the one whose link was not used.
  update public.account_requests set closed_at = now() where organization_id = v_org and phone = v_phone and closed_at is null and link_sent_at is not null;
  insert into public.account_requests (organization_id, branch_id, first_name, last_name, phone) values (v_org, v_branch, v_first, v_last, v_phone);
  return 'sent';
end $$;

-- What waits for the office. A link sent stays in view three days, or until the
-- person has the account. `person`: the one record with this number and name.
-- `others`: records of the same name, or the same number under another name.
create function public.account_requests_waiting(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_edit uuid[] := app.branch_ids('persons.edit'); v_invite boolean;
begin
  if (select auth.uid()) is null or not app.is_active() or not p_organization_id = any (app.org_ids()) then raise exception 'not allowed' using errcode = '42501'; end if;
  v_invite := app.has_permission('access.manage', p_organization_id, null, null);
  return (
    with waiting as (
      select q.*, app.bible_person(q.organization_id, q.phone, concat_ws(' ', q.last_name, q.first_name), 1.6) as person_id
      from public.account_requests q
      where q.organization_id = p_organization_id and q.closed_at is null and (q.link_sent_at is null or q.link_sent_at > now() - interval '3 days')
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', w.id, 'first_name', w.first_name, 'last_name', w.last_name, 'phone', w.phone, 'sent_at', w.created_at, 'link_sent_at', w.link_sent_at, 'can_invite', v_invite,
      'person', case when p.id is not null then jsonb_build_object('id', p.id, 'member_id', m.id, 'number', m.member_number, 'name', concat_ws(' ', p.last_name, p.other_names, p.first_name),
                  'profile_id', p.profile_id, 'can_help', p.profile_id is not null and app.can_help_login(p.profile_id, p_organization_id)) end,
      'others', case when p.id is not null then '[]'::jsonb else (
        select coalesce(jsonb_agg(jsonb_build_object('member_id', x.member_id, 'name', x.name, 'phone', x.phone) order by x.name), '[]'::jsonb)
        from (select o.id, om.id as member_id, concat_ws(' ', o.last_name, o.other_names, o.first_name) as name, o.phone
              from public.persons o left join public.members om on om.person_id = o.id and om.archived_at is null
              where o.organization_id = w.organization_id and o.archived_at is null and o.primary_branch_id = any (v_edit)
                and (app.login_phone(o.phone) = w.phone
                     or (app.plain_name(o.first_name) = app.plain_name(w.first_name)
                         and app.plain_name(w.last_name) in (app.plain_name(o.last_name), app.plain_name(o.other_names))))
              limit 5) x) end) order by w.link_sent_at nulls first, w.created_at), '[]'::jsonb)
    from waiting w left join public.persons p on p.id = w.person_id left join public.members m on m.person_id = p.id and m.archived_at is null
    where coalesce(p.primary_branch_id, w.branch_id) = any (v_edit)
      -- The account asked for exists since the link was sent: finished.
      and not (w.link_sent_at is not null and exists (select 1 from auth.users u where u.id = p.profile_id and u.last_sign_in_at > w.link_sent_at)));
end $$;

create function public.mark_account_request(p_id uuid, p_close boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare q public.account_requests; v_branch uuid;
begin
  if (select auth.uid()) is null or not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into q from public.account_requests where id = p_id and organization_id = any (app.org_ids()) for update;
  select p.primary_branch_id into v_branch from public.persons p where p.id = app.bible_person(q.organization_id, q.phone, concat_ws(' ', q.last_name, q.first_name), 1.6);
  if q.id is null or not coalesce(v_branch, q.branch_id) = any (app.branch_ids('persons.edit')) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_close then update public.account_requests set closed_at = now() where id = q.id and closed_at is null;
  else update public.account_requests set link_sent_at = now() where id = q.id; end if;
end $$;

revoke all on function public.request_account(text, jsonb), public.account_requests_waiting(uuid), public.mark_account_request(uuid, boolean) from public, anon, authenticated;
grant execute on function public.request_account(text, jsonb) to anon, authenticated;
grant execute on function public.account_requests_waiting(uuid), public.mark_account_request(uuid, boolean) to authenticated;

-- "À faire aujourd'hui" counts them with the other requests.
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
                     where q.organization_id = o and q.status = 'pending' and q.branch_id = any (app.branch_ids('persons.edit')))
                  + (select count(*) from public.account_requests q
                     where q.organization_id = o and q.closed_at is null and q.link_sent_at is null and q.branch_id = any (app.branch_ids('persons.edit'))),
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

