-- EYANO Church OS · Division 08, the church's yearly calendar of activities.
-- Each activity is followed like a project: dates, speakers, budget and expected
-- contributions, dated actions, results. It comes from the church's own tool.
-- A public event with registrations and tickets stays in `events`.

create table public.church_activities (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  branch_id           uuid not null,
  title               text not null check (char_length(btrim(title)) between 2 and 160),
  category            text not null check (category in ('priere', 'seminaire', 'fete', 'retraite', 'evang', 'famille', 'jeunesse', 'culte')),
  starts_on           date not null,
  ends_on             date not null,
  dates_to_confirm    boolean not null default false,
  -- A proposed calendar waits for the pastor's validation.
  proposed            boolean not null default false,
  status              text not null default 'planned' check (status in ('planned', 'done', 'cancelled')),
  goal                text check (goal is null or char_length(goal) <= 500),
  description         text check (description is null or char_length(description) <= 2000),
  theme               text check (theme is null or char_length(theme) <= 200),
  place               text check (place is null or char_length(place) <= 200),
  audience            text check (audience is null or char_length(audience) <= 200),
  lead                text check (lead is null or char_length(lead) <= 160),
  expected            integer check (expected is null or expected between 0 and 1000000),
  notes               text check (notes is null or char_length(notes) <= 2000),
  result_participants integer check (result_participants is null or result_participants between 0 and 1000000),
  result_new          integer check (result_new is null or result_new between 0 and 1000000),
  result_cost         numeric(14, 2) check (result_cost is null or result_cost >= 0),
  result_good         text check (result_good is null or char_length(result_good) <= 2000),
  result_improve      text check (result_improve is null or char_length(result_improve) <= 2000),
  closed_on           date,
  closed_by_name      text,
  source_key          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  unique (organization_id, id),
  unique (organization_id, source_key),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (ends_on >= starts_on)
);
create index church_activities_dates_idx on public.church_activities (organization_id, starts_on);

create table public.activity_speakers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  activity_id     uuid not null,
  name            text not null check (char_length(btrim(name)) between 1 and 160),
  from_on         date,
  to_on           date,
  topic           text check (topic is null or char_length(topic) <= 200),
  contact         text check (contact is null or char_length(contact) <= 120),
  foreign key (organization_id, activity_id) references public.church_activities (organization_id, id) on delete cascade,
  check ((from_on is null) = (to_on is null) and (to_on is null or to_on >= from_on))
);
create index activity_speakers_activity_idx on public.activity_speakers (activity_id, from_on);
create index activity_speakers_org_idx on public.activity_speakers (organization_id);

-- Planned spending (out) and expected contributions (in), in dollars.
create table public.activity_lines (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  activity_id     uuid not null,
  direction       text not null check (direction in ('in', 'out')),
  label           text not null check (char_length(btrim(label)) between 1 and 160),
  amount          numeric(14, 2) not null check (amount >= 0),
  position        integer not null default 0,
  foreign key (organization_id, activity_id) references public.church_activities (organization_id, id) on delete cascade
);
create index activity_lines_activity_idx on public.activity_lines (activity_id, direction, position);
create index activity_lines_org_idx on public.activity_lines (organization_id);

create table public.activity_tasks (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  activity_id     uuid not null,
  label           text not null check (char_length(btrim(label)) between 1 and 200),
  owner           text check (owner is null or char_length(owner) <= 160),
  due_on          date,
  done_on         date,
  done_by_name    text,
  reference       text,
  foreign key (organization_id, activity_id) references public.church_activities (organization_id, id) on delete cascade
);
create index activity_tasks_activity_idx on public.activity_tasks (activity_id, due_on);
create index activity_tasks_due_idx on public.activity_tasks (organization_id, due_on) where done_on is null;

-- What changed, for the people who follow the calendar.
create table public.activity_log (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  activity_id     uuid,
  actor_name      text not null,
  action          text not null check (action in ('added', 'changed', 'removed', 'line_added', 'line_changed', 'line_removed', 'task_added', 'task_changed', 'task_done', 'task_reopened',
                                                  'task_removed', 'tasks_created', 'results', 'closed', 'reopened', 'validated', 'copied', 'closed_past', 'funds')),
  detail          text not null,
  created_at      timestamptz not null default clock_timestamp()
);
create index activity_log_org_idx on public.activity_log (organization_id, created_at desc);
create index activity_log_activity_idx on public.activity_log (activity_id, created_at desc);

alter table public.fin_requests add column activity_id uuid;
alter table public.fin_requests add foreign key (organization_id, activity_id) references public.church_activities (organization_id, id);
create index fin_requests_activity_idx on public.fin_requests (activity_id) where activity_id is not null;

do $$
declare t text;
begin
  foreach t in array array['church_activities', 'activity_speakers', 'activity_lines', 'activity_tasks', 'activity_log'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create trigger zz_stamp before insert or update on public.church_activities for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.church_activities for each row execute function app.audit();
create trigger activity_log_append_only before update or delete on public.activity_log for each row execute function app.append_only();

create function app.activity_view_branches() returns uuid[] language sql stable security definer set search_path = '' as $$
  select app.branch_ids('events.view') || app.branch_ids('events.manage') || app.branch_ids('events.approve')
$$;
create function app.activity_edit_branches() returns uuid[] language sql stable security definer set search_path = '' as $$
  select app.branch_ids('events.manage') || app.branch_ids('events.approve')
$$;
revoke all on function app.activity_view_branches(), app.activity_edit_branches() from public;
grant execute on function app.activity_view_branches(), app.activity_edit_branches() to authenticated;

create policy church_activities_select on public.church_activities for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.activity_view_branches())::uuid[]));
create policy activity_speakers_select on public.activity_speakers for select to authenticated
  using (exists (select 1 from public.church_activities a where a.id = activity_id));
create policy activity_lines_select on public.activity_lines for select to authenticated
  using (exists (select 1 from public.church_activities a where a.id = activity_id));
create policy activity_tasks_select on public.activity_tasks for select to authenticated
  using (exists (select 1 from public.church_activities a where a.id = activity_id));
create policy activity_log_select on public.activity_log for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.activity_view_branches())::uuid[]));

-- ---------------------------------------------------------------------------
-- Writing goes through these functions, which also keep the history
-- ---------------------------------------------------------------------------
create function app.activity_for_edit(p_activity uuid) returns public.church_activities
language plpgsql security definer set search_path = '' as $$
declare a public.church_activities;
begin
  select * into a from public.church_activities where id = p_activity for update;
  if not found or not (a.branch_id = any (app.activity_edit_branches())) then raise exception 'not allowed' using errcode = '42501'; end if;
  return a;
end $$;
create function app.activity_note(a public.church_activities, p_action text, p_detail text) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_log (organization_id, branch_id, activity_id, actor_name, action, detail) values (a.organization_id, a.branch_id, a.id, app.my_name(), p_action, p_detail)
$$;
-- The usual actions, counted from the first day (or from the last one for the
-- report and the review). A date already gone becomes today.
create function app.activity_standard_tasks(a public.church_activities) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_tasks (organization_id, activity_id, label, owner, due_on)
  select a.organization_id, a.id, t.label, t.owner,
         case when a.starts_on >= current_date then greatest(current_date, d.due) else d.due end
  from (values (-90, 'Valider les dates, le thème et le budget', 'Pasteur principal'),
               (-60, 'Confirmer les intervenants (invitation écrite)', 'Coordinateur(trice) des activités'),
               (-45, 'Introduire la demande de décaissement de l''avance', 'Trésorier(ère) / Finances'),
               (-30, 'Réserver le lieu, l''hébergement et le transport', 'Équipe logistique'),
               (-21, 'Lancer les affiches et les annonces au culte', 'Équipe communication'),
               (-14, 'Arrêter le programme détaillé et les équipes de service', 'Coordinateur(trice) des activités'),
               (-7, 'Vérifier la logistique : sono, groupe électrogène, carburant, chaises', 'Équipe logistique'),
               (7, 'Remettre le rapport et les justificatifs au trésorier', 'Coordinateur(trice) des activités'),
               (14, 'Faire le bilan avec l''équipe et le pasteur', 'Pasteur principal')) as t(days, label, owner)
  cross join lateral (select case when t.days > 0 then a.ends_on else a.starts_on end + t.days as due) d
$$;
revoke all on function app.activity_for_edit(uuid), app.activity_note(public.church_activities, text, text), app.activity_standard_tasks(public.church_activities) from public;

-- Adds an activity or changes its sheet. When the first day moves, the dates of
-- actions not done yet follow, and so do speakers' periods left as they were.
create function public.act_save(p_activity uuid, p_branch uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.church_activities; v public.church_activities; v_shift integer := 0; s record; o public.activity_speakers; v_from date; v_to date; v_old public.activity_speakers[];
  v_start date := (p ->> 'starts_on')::date; v_end date := coalesce(nullif(p ->> 'ends_on', '')::date, (p ->> 'starts_on')::date);
begin
  if v_start is null or v_end < v_start then raise exception 'wrong dates' using errcode = '23514'; end if;
  if p_activity is null then
    if not (p_branch = any (app.activity_edit_branches())) then raise exception 'not allowed' using errcode = '42501'; end if;
    insert into public.church_activities (organization_id, branch_id, title, category, starts_on, ends_on)
    select b.organization_id, b.id, btrim(p ->> 'title'), p ->> 'category', v_start, v_end from public.branches b where b.id = p_branch returning * into a;
  else
    a := app.activity_for_edit(p_activity);
    v_shift := v_start - a.starts_on;
  end if;
  update public.church_activities set title = btrim(p ->> 'title'), category = p ->> 'category', starts_on = v_start, ends_on = v_end,
    dates_to_confirm = coalesce((p ->> 'dates_to_confirm')::boolean, false), status = case when a.status <> 'done' and p ->> 'status' in ('planned', 'cancelled') then p ->> 'status' else a.status end,
    goal = nullif(btrim(p ->> 'goal'), ''), description = nullif(btrim(p ->> 'description'), ''), theme = nullif(btrim(p ->> 'theme'), ''), place = nullif(btrim(p ->> 'place'), ''),
    audience = nullif(btrim(p ->> 'audience'), ''), lead = nullif(btrim(p ->> 'lead'), ''), expected = nullif(p ->> 'expected', '')::integer, notes = nullif(btrim(p ->> 'notes'), '')
  where id = a.id returning * into v;

  select coalesce(array_agg(x), '{}') into v_old from public.activity_speakers x where x.activity_id = a.id;
  delete from public.activity_speakers where activity_id = a.id;
  for s in select btrim(x.name) as name, nullif(x.from_on, '')::date as from_on, coalesce(nullif(x.to_on, ''), nullif(x.from_on, ''))::date as to_on, x.topic, x.contact
           from jsonb_to_recordset(coalesce(p -> 'speakers', '[]'::jsonb)) as x(name text, from_on text, to_on text, topic text, contact text)
           where btrim(coalesce(x.name, '')) <> '' limit 40 loop
    v_from := s.from_on; v_to := case when s.from_on is null then null else s.to_on end;
    if v_shift <> 0 and v_from is not null then
      foreach o in array v_old loop
        if o.name = s.name and o.from_on = v_from and o.to_on = v_to then v_from := v_from + v_shift; v_to := v_to + v_shift; exit; end if;
      end loop;
    end if;
    if v_from is not null and (v_to < v_from or v_from < v_start or v_to > v_end) then
      raise exception 'a speaker''s period is outside the activity' using errcode = '22023';
    end if;
    insert into public.activity_speakers (organization_id, activity_id, name, from_on, to_on, topic, contact)
    values (a.organization_id, a.id, s.name, v_from, v_to, nullif(btrim(s.topic), ''), nullif(btrim(s.contact), ''));
  end loop;

  if p_activity is null then
    perform app.activity_standard_tasks(v);
  elsif v_shift <> 0 then
    update public.activity_tasks set due_on = due_on + v_shift where activity_id = a.id and done_on is null and due_on is not null;
  end if;
  perform app.activity_note(v, case when p_activity is null then 'added' else 'changed' end, v.title || case when v_shift <> 0 then ' · ' || a.starts_on || ' → ' || v_start else '' end);
  return a.id;
end $$;

create function public.act_remove(p_activity uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.church_activities := app.activity_for_edit(p_activity);
begin
  if exists (select 1 from public.fin_requests r where r.activity_id = a.id) then
    raise exception 'an activity with a finance request is cancelled, not deleted' using errcode = '23514';
  end if;
  perform app.activity_note(a, 'removed', a.title || ' · ' || a.starts_on);
  delete from public.church_activities where id = a.id;
end $$;

create function public.act_line_save(p_activity uuid, p_line uuid, p_direction text, p_label text, p_amount numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.church_activities := app.activity_for_edit(p_activity); l public.activity_lines; v_id uuid;
begin
  if p_line is null then
    insert into public.activity_lines (organization_id, activity_id, direction, label, amount, position)
    values (a.organization_id, a.id, p_direction, btrim(p_label), round(p_amount, 2), (select coalesce(max(position), 0) + 1 from public.activity_lines where activity_id = a.id)) returning id into v_id;
    perform app.activity_note(a, 'line_added', a.title || ' · ' || btrim(p_label) || ' : ' || round(p_amount, 2) || ' USD');
    return v_id;
  end if;
  select * into l from public.activity_lines where id = p_line and activity_id = a.id for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.activity_lines set label = btrim(p_label), amount = round(p_amount, 2) where id = l.id;
  if (l.label, l.amount) is distinct from (btrim(p_label), round(p_amount, 2)) then
    perform app.activity_note(a, 'line_changed', a.title || ' · ' || btrim(p_label) || ' : ' || l.amount || ' → ' || round(p_amount, 2) || ' USD');
  end if;
  return l.id;
end $$;
create function public.act_line_remove(p_line uuid) returns void language plpgsql security definer set search_path = '' as $$
declare l public.activity_lines; a public.church_activities;
begin
  select * into l from public.activity_lines where id = p_line;
  a := app.activity_for_edit(l.activity_id);
  delete from public.activity_lines where id = l.id;
  perform app.activity_note(a, 'line_removed', a.title || ' · ' || l.label || ' (' || l.amount || ' USD)');
end $$;

create function public.act_task_save(p_activity uuid, p_task uuid, p_label text, p_owner text, p_due_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.church_activities := app.activity_for_edit(p_activity); v_id uuid;
begin
  if p_task is null then
    insert into public.activity_tasks (organization_id, activity_id, label, owner, due_on) values (a.organization_id, a.id, btrim(p_label), nullif(btrim(p_owner), ''), p_due_on) returning id into v_id;
    perform app.activity_note(a, 'task_added', a.title || ' · ' || btrim(p_label));
    return v_id;
  end if;
  update public.activity_tasks set label = btrim(p_label), owner = nullif(btrim(p_owner), ''), due_on = p_due_on where id = p_task and activity_id = a.id returning id into v_id;
  if v_id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.activity_note(a, 'task_changed', a.title || ' · ' || btrim(p_label));
  return v_id;
end $$;
create function public.act_task_done(p_task uuid, p_done boolean) returns void language plpgsql security definer set search_path = '' as $$
declare t public.activity_tasks; a public.church_activities;
begin
  select * into t from public.activity_tasks where id = p_task;
  a := app.activity_for_edit(t.activity_id);
  update public.activity_tasks set done_on = case when p_done then current_date end, done_by_name = case when p_done then app.my_name() end, reference = null where id = t.id;
  perform app.activity_note(a, case when p_done then 'task_done' else 'task_reopened' end, a.title || ' · ' || t.label);
end $$;
create function public.act_task_remove(p_task uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t public.activity_tasks; a public.church_activities;
begin
  select * into t from public.activity_tasks where id = p_task;
  a := app.activity_for_edit(t.activity_id);
  delete from public.activity_tasks where id = t.id;
  perform app.activity_note(a, 'task_removed', a.title || ' · ' || t.label);
end $$;
create function public.act_tasks_standard(p_activity uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a public.church_activities := app.activity_for_edit(p_activity);
begin
  if exists (select 1 from public.activity_tasks t where t.activity_id = a.id) then raise exception 'this activity already has actions' using errcode = '23514'; end if;
  perform app.activity_standard_tasks(a);
  perform app.activity_note(a, 'tasks_created', a.title);
end $$;

-- Results, then closing. `p_status`: 'done' closes, 'planned' reopens, null only saves.
create function public.act_results(p_activity uuid, p jsonb, p_status text) returns void language plpgsql security definer set search_path = '' as $$
declare a public.church_activities := app.activity_for_edit(p_activity);
begin
  if p_status is not null and p_status not in ('done', 'planned') then raise exception 'unknown status' using errcode = '22023'; end if;
  if p_status = 'done' and a.starts_on > current_date then raise exception 'not started yet' using errcode = '23514'; end if;
  if p is not null then
    update public.church_activities set result_participants = nullif(p ->> 'participants', '')::integer, result_new = nullif(p ->> 'new', '')::integer, result_cost = nullif(p ->> 'cost', '')::numeric,
      result_good = nullif(btrim(p ->> 'good'), ''), result_improve = nullif(btrim(p ->> 'improve'), '') where id = a.id;
    perform app.activity_note(a, 'results', a.title);
  end if;
  if p_status is not null and p_status <> a.status then
    update public.church_activities set status = p_status, closed_on = case when p_status = 'done' then current_date end, closed_by_name = case when p_status = 'done' then app.my_name() end where id = a.id;
    perform app.activity_note(a, case when p_status = 'done' then 'closed' else 'reopened' end, a.title);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The calendar of a year
-- ---------------------------------------------------------------------------
create function app.activity_note_year(p_organization_id uuid, p_action text, p_detail text) returns void language sql security definer set search_path = '' as $$
  insert into public.activity_log (organization_id, branch_id, actor_name, action, detail)
  select b.organization_id, b.id, app.my_name(), p_action, p_detail from public.branches b where b.organization_id = p_organization_id and b.archived_at is null order by b.is_headquarters desc, b.created_at limit 1
$$;
revoke all on function app.activity_note_year(uuid, text, text) from public;

-- The pastor validates what was proposed.
create function public.act_validate_year(p_organization_id uuid, p_year integer) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.church_activities a set proposed = false
  where a.organization_id = p_organization_id and a.proposed and extract(year from a.starts_on) = p_year and a.branch_id = any (app.branch_ids('events.approve'));
  get diagnostics n = row_count;
  if n = 0 then raise exception 'nothing to validate' using errcode = '42501'; end if;
  perform app.activity_note_year(p_organization_id, 'validated', p_year || ' · ' || n);
  return n;
end $$;
-- Closes every activity of the year that is over; the results can still be written.
create function public.act_close_past(p_organization_id uuid, p_year integer) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  update public.church_activities a set status = 'done', closed_on = current_date, closed_by_name = app.my_name()
  where a.organization_id = p_organization_id and a.status = 'planned' and a.ends_on < current_date and p_year in (extract(year from a.starts_on), extract(year from a.ends_on))
    and a.branch_id = any (app.activity_edit_branches());
  get diagnostics n = row_count;
  if n = 0 then raise exception 'nothing to close' using errcode = '42501'; end if;
  perform app.activity_note_year(p_organization_id, 'closed_past', p_year || ' · ' || n);
  return n;
end $$;
-- Takes last year's calendar for an empty year: same activities and budgets, one year later, all proposed and to be confirmed.
create function public.act_copy_year(p_organization_id uuid, p_year integer) returns integer language plpgsql security definer set search_path = '' as $$
declare a public.church_activities; v public.church_activities; n integer := 0;
begin
  if exists (select 1 from public.church_activities x where x.organization_id = p_organization_id and extract(year from x.starts_on) = p_year) then
    raise exception 'this year already has activities' using errcode = '23514';
  end if;
  for a in select * from public.church_activities x where x.organization_id = p_organization_id and extract(year from x.starts_on) = p_year - 1 and x.status <> 'cancelled'
             and x.branch_id = any (app.activity_edit_branches()) order by x.starts_on loop
    insert into public.church_activities (organization_id, branch_id, title, category, starts_on, ends_on, dates_to_confirm, proposed, goal, description, theme, place, audience, lead, expected, notes)
    values (a.organization_id, a.branch_id, a.title, a.category, a.starts_on + interval '1 year', a.ends_on + interval '1 year', true, true, a.goal, a.description, a.theme, a.place, a.audience, a.lead, a.expected,
            left(concat_ws(' ', a.notes, 'Repris du calendrier ' || (p_year - 1) || ' : dates à confirmer.'), 2000)) returning * into v;
    insert into public.activity_speakers (organization_id, activity_id, name, from_on, to_on, topic, contact)
      select organization_id, v.id, name, from_on + interval '1 year', to_on + interval '1 year', topic, contact from public.activity_speakers where activity_id = a.id;
    insert into public.activity_lines (organization_id, activity_id, direction, label, amount, position)
      select organization_id, v.id, direction, label, amount, position from public.activity_lines where activity_id = a.id;
    insert into public.activity_tasks (organization_id, activity_id, label, owner, due_on)
      select organization_id, v.id, label, owner, due_on + interval '1 year' from public.activity_tasks where activity_id = a.id;
    if not found then perform app.activity_standard_tasks(v); end if;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'nothing to copy' using errcode = '42501'; end if;
  perform app.activity_note_year(p_organization_id, 'copied', (p_year - 1) || ' → ' || p_year || ' · ' || n);
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- The link with finance
-- ---------------------------------------------------------------------------
-- Asks for money for an activity: a request under "Programmes spéciaux" that
-- follows the usual circuit, and the matching action is ticked with its number.
create function public.act_request_funds(p_activity uuid, p_account uuid, p_currency text, p_amount numeric, p_due_on date, p_subject text, p_justification text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.church_activities; c public.fin_accounts; v_id uuid; v_reference text;
begin
  select * into a from public.church_activities where id = p_activity for update;
  if not found or not (a.branch_id = any (app.activity_edit_branches() || app.branch_ids('finance.request'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status = 'cancelled' then raise exception 'this activity is cancelled' using errcode = '23514'; end if;
  select * into c from public.fin_accounts where id = p_account and archived_at is null and organization_id = a.organization_id;
  if not found then raise exception 'unknown account' using errcode = '23503'; end if;
  v_id := app.fin_open_request(c, 'ponctuelle', 'prog', p_subject, null, p_currency, p_amount, p_due_on, p_justification, null, false);
  update public.fin_requests set activity_id = a.id where id = v_id returning reference into v_reference;
  update public.activity_tasks set done_on = current_date, done_by_name = app.my_name(), reference = v_reference
    where id = (select t.id from public.activity_tasks t where t.activity_id = a.id and t.done_on is null and t.label ~* 'd[ée]caissement' order by t.due_on limit 1);
  perform app.activity_note(a, 'funds', a.title || ' · ' || v_reference || ' : ' || round(p_amount, 2) || ' ' || p_currency);
  return v_id;
end $$;

-- What finance has paid or committed for each activity, in dollars. Shown to
-- those who run the calendar and to finance, not to everybody who can see it.
create function public.act_finance(p_organization_id uuid) returns table (activity_id uuid, request_id uuid, reference text, subject text, amount numeric, currency text, usd numeric, status text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.activity_id, r.id, r.reference, r.subject, r.amount, r.currency, round(app.fin_usd(r.organization_id, r.amount, r.currency, coalesce(r.paid_on, current_date)), 2), r.status, r.created_at
  from public.fin_requests r join public.church_activities a on a.id = r.activity_id
  where a.organization_id = p_organization_id and a.organization_id = any (app.org_ids())
    and a.branch_id = any ((select app.activity_edit_branches() || app.branch_ids('finance.view'))::uuid[])
  order by r.created_at
$$;

-- The activities of a year as the budget sees them: they are part of the
-- "Programmes spéciaux" envelope, and their contributions add to the income.
create function public.act_budget(p_organization_id uuid, p_year integer) returns table (id uuid, title text, starts_on date, proposed boolean, expense numeric, income numeric)
language sql stable security definer set search_path = '' as $$
  select a.id, a.title, a.starts_on, a.proposed, coalesce(sum(l.amount) filter (where l.direction = 'out'), 0), coalesce(sum(l.amount) filter (where l.direction = 'in'), 0)
  from public.church_activities a left join public.activity_lines l on l.activity_id = a.id
  where a.organization_id = p_organization_id and a.organization_id = any (app.org_ids()) and a.status <> 'cancelled' and extract(year from a.starts_on) = p_year
    and a.branch_id = any ((select app.activity_view_branches() || app.branch_ids('finance.view'))::uuid[])
  group by a.id order by a.starts_on, a.title
$$;

-- Those who run the calendar choose the cash box to ask from, by name only.
create or replace function public.fin_account_names(p_organization_id uuid) returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.name from public.fin_accounts a
  where a.organization_id = p_organization_id and a.archived_at is null
    and a.branch_id = any ((select app.branch_ids('finance.view') || app.branch_ids('logistics.manage') || app.activity_edit_branches())::uuid[])
  order by a.created_at, a.name
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'act_save(uuid, uuid, jsonb)', 'act_remove(uuid)', 'act_line_save(uuid, uuid, text, text, numeric)', 'act_line_remove(uuid)', 'act_task_save(uuid, uuid, text, text, date)',
    'act_task_done(uuid, boolean)', 'act_task_remove(uuid)', 'act_tasks_standard(uuid)', 'act_results(uuid, jsonb, text)', 'act_validate_year(uuid, integer)', 'act_close_past(uuid, integer)',
    'act_copy_year(uuid, integer)', 'act_request_funds(uuid, uuid, text, numeric, date, text, text)', 'act_finance(uuid)', 'act_budget(uuid, integer)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
