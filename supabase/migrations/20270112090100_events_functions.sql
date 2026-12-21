-- Division 08 · Events & Experiences · 02 · functions.

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------
create function app.ev_new_code() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; v_code text; v_bytes bytea;
begin
  loop
    v_bytes := decode(md5(gen_random_uuid()::text || clock_timestamp()::text), 'hex');
    v_code := '';
    for i in 0..11 loop v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1); end loop;
    exit when not exists (select 1 from public.ev_registrations r where r.ticket_code = v_code);
  end loop;
  return v_code;
end $$;

create function app.ev_slug(p_org uuid, p_title text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_base text; v_slug text; n integer := 1;
begin
  v_base := lower(translate(coalesce(p_title, ''), 'ÀÁÂÃÄÅàáâãäåÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖòóôõöÙÚÛÜùúûüÇçÑñŸÿ', 'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYy'));
  v_base := btrim(regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'), '-');
  v_base := left(coalesce(nullif(v_base, ''), 'evenement'), 100);
  v_base := btrim(v_base, '-');
  v_slug := v_base;
  while exists (select 1 from public.events e where e.organization_id = p_org and e.slug = v_slug) loop
    n := n + 1; v_slug := v_base || '-' || n::text;
  end loop;
  return v_slug;
end $$;

create function app.ev_title(p_event public.events, p_locale text) returns text
language sql immutable set search_path = '' as $$
  select left(coalesce(nullif(btrim(p_event.title ->> coalesce(p_locale, 'fr')), ''), nullif(btrim(p_event.title ->> 'fr'), ''), p_event.title ->> 'en'), 160)
$$;

-- Places taken: each registration counts its holder and guests.
create function app.ev_taken(p_plan uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(1 + r.guests), 0)::integer from public.ev_registrations r where r.plan_id = p_plan and r.status = 'registered'
$$;

create function app.ev_capacity(p_plan public.ev_plans) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(p_plan.capacity, (select e.capacity from public.events e where e.id = p_plan.event_id))
$$;

-- Registration is open: approved plan, mode allows the source, inside the dates, before the start.
create function app.ev_window_open(p_plan public.ev_plans, p_source text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_plan.status = 'approved'
     and case p_source when 'public' then p_plan.registration_mode = 'open'
                       when 'member' then p_plan.registration_mode in ('members', 'open') else false end
     and (p_plan.registration_opens_at is null or p_plan.registration_opens_at <= now())
     and (p_plan.registration_closes_at is null or p_plan.registration_closes_at > now())
     and exists (select 1 from public.events e where e.id = p_plan.event_id and e.archived_at is null
                   and coalesce(e.ends_at, e.starts_at + interval '3 hours') > now()
                   and (p_source <> 'public' or (e.is_public and e.status = 'published')))
$$;

create function app.ev_site_link(p_org uuid, p_path text) returns text
language sql stable security definer set search_path = '' as $$
  select (select s.site_url from public.comm_settings s where s.organization_id = p_org) || p_path
$$;

-- A ticket or event message to a visitor who has no account: sent as a transactional
-- e-mail (like an invitation) once the church's e-mail is switched on; otherwise nothing.
create function app.ev_mail_visitor(p_reg public.ev_registrations, p_subject text, p_body text, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_prev text := current_setting('app.comm_flow', true);
begin
  if p_reg.email is null or p_reg.person_id is not null or p_reg.profile_id is not null then return; end if;
  if not coalesce((select s.email_enabled from public.comm_settings s where s.organization_id = p_reg.organization_id), false) then return; end if;
  perform set_config('app.comm_flow', 'on', true);
  insert into public.comm_deliveries (organization_id, kind, channel, to_email, recipient_name, subject, body, link)
  values (p_reg.organization_id, 'invitation', 'email', p_reg.email, p_reg.first_name || ' ' || p_reg.last_name, left(p_subject, 200), left(p_body, 8000), p_path);
  perform set_config('app.comm_flow', coalesce(v_prev, 'off'), true);
  v_prev := current_setting('app.ev_flow', true);
  perform set_config('app.ev_flow', 'on', true);
  update public.ev_registrations set ticket_sent_at = now() where id = p_reg.id;
  perform set_config('app.ev_flow', coalesce(v_prev, 'off'), true);
end $$;

-- Tell a registrant something: members get an in-app notice (and e-mail if they opted in to "events"); visitors an e-mail.
create function app.ev_tell(p_reg public.ev_registrations, p_source text, p_title_fr text, p_title_en text, p_body_fr text, p_body_en text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_reg.person_id is not null or p_reg.profile_id is not null then
    perform app.comm_notice(p_reg.organization_id, p_reg.person_id, null, case when p_reg.person_id is null then p_reg.profile_id end, 'events', p_source,
                            p_title_fr, p_title_en, p_body_fr, p_body_en, '/me/events', true);
  else
    perform app.ev_mail_visitor(p_reg, p_title_fr || ' / ' || p_title_en, p_body_fr || chr(10) || chr(10) || p_body_en, '/tickets/' || p_reg.ticket_code);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create function public.ev_save_settings(p_organization_id uuid, p_finance_account uuid, p_public_registration boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (app.is_active() and p_organization_id = any (app.permission_org_ids('events.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_finance_account is not null and not exists (select 1 from public.fin_accounts a where a.id = p_finance_account and a.organization_id = p_organization_id) then
    raise exception 'unknown account' using errcode = '23503';
  end if;
  perform app.ev_flow(true);
  insert into public.ev_settings (organization_id, finance_account_id, public_registration)
  values (p_organization_id, p_finance_account, coalesce(p_public_registration, true))
  on conflict (organization_id) do update set finance_account_id = excluded.finance_account_id, public_registration = excluded.public_registration;
  perform app.ev_flow(false);
end $$;

-- ---------------------------------------------------------------------------
-- Plans
-- ---------------------------------------------------------------------------
-- A new event: its website row (a draft) and its plan.
create function public.ev_create_event(p_organization_id uuid, p_branch uuid, p_church_wide boolean, p_title_fr text, p_title_en text, p_venue text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_is_public boolean, p_kind text, p_ministry uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_event uuid; v_plan uuid; v_fr text := nullif(btrim(coalesce(p_title_fr, '')), ''); v_en text := nullif(btrim(coalesce(p_title_en, '')), '');
begin
  if not exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = p_organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not app.ev_can_manage(p_branch, p_ministry) then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_church_wide, false) and not (p_organization_id = any (app.permission_org_ids('events.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_ministry is not null and not exists (select 1 from public.ministries m where m.id = p_ministry and m.organization_id = p_organization_id) then
    raise exception 'unknown ministry' using errcode = '23503';
  end if;
  if not app._module_enabled(p_organization_id, 'events') then raise exception 'the events module is not in this plan' using errcode = '42501'; end if;
  if v_fr is null and v_en is null then raise exception 'give the title' using errcode = '23514'; end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 day' then raise exception 'an event is planned in the future' using errcode = '23514'; end if;
  insert into public.events (organization_id, branch_id, slug, title, venue, starts_at, ends_at, is_public)
  values (p_organization_id, case when coalesce(p_church_wide, false) then null else p_branch end, app.ev_slug(p_organization_id, coalesce(v_fr, v_en)),
          jsonb_strip_nulls(jsonb_build_object('fr', left(v_fr, 160), 'en', left(v_en, 160))), nullif(left(btrim(coalesce(p_venue, '')), 200), ''),
          p_starts_at, p_ends_at, coalesce(p_is_public, true))
  returning id into v_event;
  perform app.ev_flow(true);
  insert into public.ev_plans (organization_id, event_id, branch_id, ministry_id, kind, organiser_name)
  values (p_organization_id, v_event, p_branch, p_ministry, coalesce(p_kind, 'other'), app.my_name())
  returning id into v_plan;
  perform app.ev_flow(false);
  return v_plan;
end $$;

-- A plan for an event already on the website (made in the website editor).
create function public.ev_plan_event(p_event uuid, p_branch uuid, p_kind text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e public.events; v_plan uuid;
begin
  select * into e from public.events where id = p_event;
  if not found or (e.branch_id is not null and e.branch_id <> p_branch)
     or not exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = e.organization_id)
     or not app.ev_can_manage(p_branch, null)
     or (e.branch_id is null and not (e.organization_id = any (app.permission_org_ids('events.manage')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.ev_plans p where p.event_id = e.id) then raise exception 'this event already has a plan' using errcode = '23505'; end if;
  perform app.ev_flow(true);
  insert into public.ev_plans (organization_id, event_id, branch_id, kind, organiser_name)
  values (e.organization_id, e.id, p_branch, coalesce(p_kind, 'other'), app.my_name()) returning id into v_plan;
  perform app.ev_flow(false);
  return v_plan;
end $$;

create function app.ev_manageable(p_plan uuid) returns public.ev_plans
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans;
begin
  select * into p from public.ev_plans where id = p_plan for update;
  if not found or not app.ev_can_manage(p.branch_id, p.ministry_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  return p;
end $$;

create function public.ev_save_plan(p_plan uuid, p_title_fr text, p_title_en text, p_venue text, p_starts_at timestamptz, p_ends_at timestamptz,
  p_is_public boolean, p_kind text, p_organiser_name text, p_expected integer, p_mode text, p_opens timestamptz, p_closes timestamptz,
  p_capacity integer, p_waitlist boolean, p_max_guests integer, p_fee numeric, p_currency text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); e public.events;
        v_fr text := nullif(btrim(coalesce(p_title_fr, '')), ''); v_en text := nullif(btrim(coalesce(p_title_en, '')), '');
begin
  if p.status not in ('draft', 'returned') then raise exception 'an approved plan is not changed; cancel it or ask for it back' using errcode = '23514'; end if;
  select * into e from public.events where id = p.event_id;
  -- The website text of a published event is changed in the website editor.
  if e.status = 'draft' then
    if v_fr is null and v_en is null then raise exception 'give the title' using errcode = '23514'; end if;
    if p_starts_at is null then raise exception 'give the start' using errcode = '23514'; end if;
    update public.events set title = jsonb_strip_nulls(jsonb_build_object('fr', left(v_fr, 160), 'en', left(v_en, 160))),
      venue = nullif(left(btrim(coalesce(p_venue, '')), 200), ''), starts_at = p_starts_at, ends_at = p_ends_at, is_public = coalesce(p_is_public, e.is_public)
    where id = e.id;
  end if;
  perform app.ev_flow(true);
  update public.ev_plans set kind = coalesce(p_kind, kind), organiser_name = nullif(left(btrim(coalesce(p_organiser_name, '')), 120), ''),
    expected_attendance = p_expected, registration_mode = coalesce(p_mode, 'none'), registration_opens_at = p_opens, registration_closes_at = p_closes,
    capacity = p_capacity, waitlist = coalesce(p_waitlist, true), max_guests = coalesce(p_max_guests, 0), fee_amount = coalesce(p_fee, 0),
    fee_currency = coalesce(p_currency, 'USD')
  where id = p.id;
  perform app.ev_flow(false);
end $$;

create function public.ev_add_programme(p_plan uuid, p_starts_at timestamptz, p_title text, p_speaker text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); v_id uuid;
begin
  if p.status in ('cancelled', 'closed') then raise exception 'this event is finished' using errcode = '23514'; end if;
  perform app.ev_flow(true);
  insert into public.ev_programme (organization_id, plan_id, starts_at, title, speaker, note, sort_order)
  values (p.organization_id, p.id, p_starts_at, btrim(p_title), nullif(left(btrim(coalesce(p_speaker, '')), 120), ''), nullif(left(btrim(coalesce(p_note, '')), 300), ''),
          coalesce((select max(x.sort_order) + 10 from public.ev_programme x where x.plan_id = p.id), 10))
  returning id into v_id;
  perform app.ev_flow(false);
  return v_id;
end $$;

create function public.ev_remove_programme(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_plan uuid; p public.ev_plans;
begin
  select plan_id into v_plan from public.ev_programme where id = p_item;
  p := app.ev_manageable(v_plan);
  if p.status in ('cancelled', 'closed') then raise exception 'this event is finished' using errcode = '23514'; end if;
  perform app.ev_flow(true);
  delete from public.ev_programme where id = p_item;
  perform app.ev_flow(false);
end $$;

create function public.ev_add_budget_line(p_plan uuid, p_direction text, p_label text, p_amount numeric, p_currency text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); v_id uuid;
begin
  if p.status not in ('draft', 'returned') then raise exception 'the budget of an approved event is fixed' using errcode = '23514'; end if;
  perform app.ev_flow(true);
  insert into public.ev_budget_lines (organization_id, plan_id, direction, label, amount, currency)
  values (p.organization_id, p.id, p_direction, btrim(p_label), round(p_amount, 2), coalesce(p_currency, 'USD')) returning id into v_id;
  perform app.ev_flow(false);
  return v_id;
end $$;

create function public.ev_remove_budget_line(p_line uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_plan uuid; p public.ev_plans;
begin
  select plan_id into v_plan from public.ev_budget_lines where id = p_line;
  p := app.ev_manageable(v_plan);
  if p.status not in ('draft', 'returned') then raise exception 'the budget of an approved event is fixed' using errcode = '23514'; end if;
  perform app.ev_flow(true);
  delete from public.ev_budget_lines where id = p_line;
  perform app.ev_flow(false);
end $$;

create function public.ev_add_team(p_plan uuid, p_person uuid, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); e public.events; v_id uuid;
begin
  if p.status in ('cancelled', 'closed') then raise exception 'this event is finished' using errcode = '23514'; end if;
  if not exists (select 1 from public.persons x where x.id = p_person and x.organization_id = p.organization_id and x.archived_at is null) then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  perform app.ev_flow(true);
  insert into public.ev_team (organization_id, plan_id, person_id, role) values (p.organization_id, p.id, p_person, btrim(p_role)) returning id into v_id;
  perform app.ev_flow(false);
  select * into e from public.events where id = p.event_id;
  perform app.comm_notice(p.organization_id, p_person, null, null, 'events', 'event_team',
    'Vous êtes dans l''équipe : ' || app.ev_title(e, 'fr'), 'You are on the team: ' || app.ev_title(e, 'en'),
    'Rôle : ' || btrim(p_role) || '. Ouvrez votre espace pour accepter ou refuser.', 'Role: ' || btrim(p_role) || '. Open your area to accept or decline.', '/me/events', true);
  return v_id;
end $$;

create function public.ev_remove_team(p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_plan uuid; p public.ev_plans;
begin
  select plan_id into v_plan from public.ev_team where id = p_member;
  p := app.ev_manageable(v_plan);
  perform app.ev_flow(true);
  delete from public.ev_team where id = p_member;
  perform app.ev_flow(false);
end $$;

create function public.ev_answer_team(p_member uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.ev_team;
begin
  select * into t from public.ev_team where id = p_member for update;
  if not found or not (t.person_id = any (app.my_person_ids())) or not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.ev_flow(true);
  update public.ev_team set status = case when p_accept then 'accepted' else 'declined' end, answered_at = now() where id = t.id;
  perform app.ev_flow(false);
end $$;

create function public.ev_submit_plan(p_plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); e public.events;
begin
  if p.status not in ('draft', 'returned') then raise exception 'already submitted' using errcode = '23514'; end if;
  select * into e from public.events where id = p.event_id;
  if e.starts_at < now() then raise exception 'this event has already started' using errcode = '23514'; end if;
  if p.registration_mode = 'open' and not e.is_public then raise exception 'a private event takes members only' using errcode = '23514'; end if;
  perform app.ev_flow(true);
  update public.ev_plans set status = 'submitted', submitted_at = now() where id = p.id;
  perform app.ev_flow(false);
end $$;

create function public.ev_decide_plan(p_plan uuid, p_decision text, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans; e public.events; o public.organizations; v_session uuid; v_project uuid; v_title text; v_out numeric;
begin
  select * into p from public.ev_plans where id = p_plan for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into e from public.events where id = p.event_id;
  if not app.ev_can_approve(p.organization_id, p.branch_id, e.branch_id is null) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p.created_by = (select auth.uid()) then raise exception 'nobody approves their own plan' using errcode = '42501'; end if;
  if p.status <> 'submitted' then raise exception 'not waiting for approval' using errcode = '23514'; end if;
  select * into o from public.organizations where id = p.organization_id;
  v_title := app.ev_title(e, 'fr');
  perform app.ev_flow(true);
  if p_decision = 'approved' then
    -- Attendance session for the day of the event (Division 02).
    if p.session_id is null then
      insert into public.attendance_sessions (organization_id, branch_id, kind, title, held_on, starts_at)
      values (p.organization_id, p.branch_id, 'event', left(v_title, 120), (e.starts_at at time zone o.timezone)::date, (e.starts_at at time zone o.timezone)::time)
      returning id into v_session;
    end if;
    -- Finance project for a budgeted event (Division 07): fees post to it, spending is tagged to it.
    if p.fin_project_id is null and exists (select 1 from public.ev_budget_lines b where b.plan_id = p.id) then
      select coalesce(sum(case when b.currency = 'USD' then b.amount else app.fin_usd(p.organization_id, b.amount, b.currency, current_date) end), 0)
        into v_out from public.ev_budget_lines b where b.plan_id = p.id and b.direction = 'out';
      insert into public.fin_projects (organization_id, branch_id, name, category, description, target_amount, currency, lead_name, starts_on, ends_on)
      values (p.organization_id, p.branch_id, left('Événement · ' || v_title, 160), 'Événement', 'Budget approuvé de l''événement.', round(coalesce(v_out, 0), 2), 'USD',
              p.organiser_name, (e.starts_at at time zone o.timezone)::date, (coalesce(e.ends_at, e.starts_at) at time zone o.timezone)::date)
      returning id into v_project;
    end if;
    update public.ev_plans set status = 'approved', decided_by_name = app.my_name(), decided_at = now(), return_reason = null,
      session_id = coalesce(session_id, v_session), fin_project_id = coalesce(fin_project_id, v_project)
    where id = p.id;
    -- A public event goes on the website; the website shows "register" when the public may register.
    update public.events set status = case when is_public and status <> 'published' then 'published' else status end,
      published_at = case when is_public and status <> 'published' then now() else published_at end,
      registration_open = (p.registration_mode = 'open' and is_public), capacity = coalesce(p.capacity, capacity)
    where id = e.id;
  elsif p_decision = 'returned' then
    if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
    update public.ev_plans set status = 'returned', return_reason = left(btrim(p_reason), 500), decided_by_name = app.my_name(), decided_at = now() where id = p.id;
  else
    raise exception 'unknown decision' using errcode = '23514';
  end if;
  perform app.ev_flow(false);
  if p.created_by is not null then
    perform app.comm_notice(p.organization_id, null, null, p.created_by, 'events', 'event_decision',
      case when p_decision = 'approved' then 'Événement approuvé : ' else 'Événement renvoyé pour correction : ' end || v_title,
      case when p_decision = 'approved' then 'Event approved: ' else 'Event returned for correction: ' end || app.ev_title(e, 'en'),
      null, null, '/app/events/' || p.id::text, false);
  end if;
  return (select status from public.ev_plans where id = p.id);
end $$;

create function public.ev_cancel_plan(p_plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans; e public.events; r public.ev_registrations;
begin
  select * into p from public.ev_plans where id = p_plan for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into e from public.events where id = p.event_id;
  if not (app.ev_can_manage(p.branch_id, p.ministry_id) or app.ev_can_approve(p.organization_id, p.branch_id, e.branch_id is null)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p.status in ('cancelled', 'closed') then raise exception 'already finished' using errcode = '23514'; end if;
  perform app.ev_flow(true);
  update public.ev_plans set status = 'cancelled' where id = p.id;
  update public.events set registration_open = false where id = e.id;
  perform app.ev_flow(false);
  for r in select * from public.ev_registrations x where x.plan_id = p.id and x.status <> 'cancelled' loop
    perform app.ev_tell(r, 'event_cancelled', 'Événement annulé : ' || app.ev_title(e, 'fr'), 'Event cancelled: ' || app.ev_title(e, 'en'),
      'Cet événement n''aura pas lieu.', 'This event will not take place.');
  end loop;
end $$;

create function public.ev_close_plan(p_plan uuid, p_summary text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); e public.events;
begin
  if p.status <> 'approved' then raise exception 'only an approved event is closed' using errcode = '23514'; end if;
  select * into e from public.events where id = p.event_id;
  if e.starts_at > now() then raise exception 'the event has not taken place yet' using errcode = '23514'; end if;
  perform app.ev_flow(true);
  update public.ev_plans set status = 'closed', closed_at = now(), summary = nullif(left(btrim(coalesce(p_summary, '')), 3000), '') where id = p.id;
  update public.events set registration_open = false where id = e.id;
  update public.attendance_sessions set status = 'closed' where id = p.session_id and status = 'open';
  perform app.ev_flow(false);
end $$;

-- Rooms and equipment (Division 02): a request in the event's name; the facilities team decides as usual.
create function public.ev_request_booking(p_plan uuid, p_resource uuid, p_starts timestamptz, p_ends timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); e public.events; v_id uuid;
begin
  if p.status in ('cancelled', 'closed') then raise exception 'this event is finished' using errcode = '23514'; end if;
  if not exists (select 1 from public.resources r where r.id = p_resource and r.organization_id = p.organization_id) then raise exception 'unknown resource' using errcode = '23503'; end if;
  select * into e from public.events where id = p.event_id;
  insert into public.resource_bookings (organization_id, branch_id, resource_id, starts_at, ends_at, purpose, event_id)
  values (p.organization_id, p.branch_id, p_resource, p_starts, p_ends, left(app.ev_title(e, 'fr'), 200), e.id) returning id into v_id;
  return v_id;
end $$;

create function public.ev_add_task(p_plan uuid, p_category text, p_title text, p_person uuid, p_due date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); v_id uuid;
begin
  if p.status in ('cancelled', 'closed') then raise exception 'this event is finished' using errcode = '23514'; end if;
  if p_person is not null and not exists (select 1 from public.persons x where x.id = p_person and x.organization_id = p.organization_id and x.archived_at is null) then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  insert into public.operational_tasks (organization_id, branch_id, category, title, assigned_person_id, due_on, event_id)
  values (p.organization_id, p.branch_id, coalesce(p_category, 'other'), btrim(p_title), p_person, p_due, p.event_id) returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Registrations
-- ---------------------------------------------------------------------------
create function app.ev_register(p_plan public.ev_plans, p_person uuid, p_profile uuid, p_first text, p_last text, p_phone text, p_email text,
  p_guests integer, p_source text, p_consent boolean) returns public.ev_registrations
language plpgsql security definer set search_path = '' as $$
declare r public.ev_registrations; v_cap integer; v_status text := 'registered'; v_guests integer := greatest(coalesce(p_guests, 0), 0);
begin
  if v_guests > p_plan.max_guests then raise exception 'too_many_guests' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ev_register:' || p_plan.id::text, 0));
  v_cap := app.ev_capacity(p_plan);
  if v_cap is not null and app.ev_taken(p_plan.id) + 1 + v_guests > v_cap then
    if not p_plan.waitlist then raise exception 'full' using errcode = '22023'; end if;
    v_status := 'waitlisted';
  end if;
  perform app.ev_flow(true);
  insert into public.ev_registrations (organization_id, plan_id, branch_id, person_id, profile_id, first_name, last_name, phone, email, guests, source, status,
                                       ticket_code, consent_contact, policy_version)
  values (p_plan.organization_id, p_plan.id, p_plan.branch_id, p_person, p_profile, p_first, p_last, p_phone, p_email, v_guests, p_source, v_status,
          app.ev_new_code(), coalesce(p_consent, false), case when p_source = 'public' then 'v1' end)
  returning * into r;
  perform app.ev_flow(false);
  return r;
end $$;

create function app.ev_confirm(p_reg public.ev_registrations) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.events;
begin
  select ev.* into e from public.events ev join public.ev_plans p on p.event_id = ev.id where p.id = p_reg.plan_id;
  if p_reg.status = 'registered' then
    perform app.ev_tell(p_reg, 'event_registration', 'Inscription confirmée : ' || app.ev_title(e, 'fr'), 'Registration confirmed: ' || app.ev_title(e, 'en'),
      'Votre billet : ' || p_reg.ticket_code || '. Présentez-le à l''entrée.', 'Your ticket: ' || p_reg.ticket_code || '. Show it at the door.');
  else
    perform app.ev_tell(p_reg, 'event_waitlist', 'Liste d''attente : ' || app.ev_title(e, 'fr'), 'Waiting list: ' || app.ev_title(e, 'en'),
      'L''événement est complet. Nous vous prévenons si une place se libère.', 'The event is full. We will tell you if a place opens up.');
  end if;
end $$;

-- A member registers from their own area.
create function public.ev_register_me(p_plan uuid, p_guests integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans; x public.persons; r public.ev_registrations;
begin
  select * into p from public.ev_plans where id = p_plan;
  if not found or not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into x from public.persons where organization_id = p.organization_id and profile_id = (select auth.uid()) and archived_at is null;
  if x.id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if not app.ev_window_open(p, 'member') then raise exception 'closed' using errcode = '22023'; end if;
  select * into r from public.ev_registrations where plan_id = p.id and person_id = x.id and status <> 'cancelled';
  if found then return jsonb_build_object('status', 'already', 'id', r.id); end if;
  begin
    r := app.ev_register(p, x.id, x.profile_id, x.first_name, x.last_name, x.phone, nullif(lower(btrim(coalesce(x.email, ''))), ''), p_guests, 'member', false);
  exception when unique_violation then
    return jsonb_build_object('status', 'already_contact');
  end;
  perform app.ev_confirm(r);
  return jsonb_build_object('status', r.status, 'id', r.id);
end $$;

-- What the public registration page needs to know. Nothing about who registered.
create function public.ev_public_registration(p_slug text, p_event_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.organizations; e public.events; p public.ev_plans; v_cap integer; v_taken integer;
begin
  select o0.* into o from public.organizations o0 where o0.slug = lower(btrim(coalesce(p_slug, ''))) and o0.status = 'active' and app._module_enabled(o0.id, 'events');
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select * into e from public.events where organization_id = o.id and slug = p_event_slug and status = 'published' and is_public and archived_at is null;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select * into p from public.ev_plans where event_id = e.id;
  v_cap := case when p.id is null then null else app.ev_capacity(p) end;
  v_taken := case when p.id is null then 0 else app.ev_taken(p.id) end;
  return jsonb_build_object(
    'status', case when p.id is null or p.registration_mode <> 'open' or not coalesce((select s.public_registration from public.ev_settings s where s.organization_id = o.id), true)
                   then 'none' when app.ev_window_open(p, 'public') then 'open'
                   when p.registration_opens_at > now() then 'not_yet' else 'closed' end,
    'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'venue', e.venue,
    'closes_at', p.registration_closes_at, 'opens_at', p.registration_opens_at,
    'fee', coalesce(p.fee_amount, 0), 'currency', coalesce(p.fee_currency, 'USD'), 'max_guests', coalesce(p.max_guests, 0),
    'full', v_cap is not null and v_taken >= v_cap, 'waitlist', coalesce(p.waitlist, false),
    'places_left', case when v_cap is null then null else greatest(v_cap - v_taken, 0) end);
end $$;

-- A visitor registers on the website. Rate-limited; a filled trap field is accepted silently and ignored.
create function public.ev_register_public(p_slug text, p_event_slug text, p_first_name text, p_last_name text, p_phone text, p_email text,
  p_guests integer, p_consent boolean, p_trap text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.organizations; e public.events; p public.ev_plans; r public.ev_registrations;
  v_first text := nullif(btrim(regexp_replace(coalesce(p_first_name, ''), '[[:space:]]+', ' ', 'g')), '');
  v_last  text := nullif(btrim(regexp_replace(coalesce(p_last_name, ''), '[[:space:]]+', ' ', 'g')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
begin
  select o0.* into o from public.organizations o0 where o0.slug = lower(btrim(coalesce(p_slug, ''))) and o0.status = 'active' and app._module_enabled(o0.id, 'events');
  if found then
    select * into e from public.events where organization_id = o.id and slug = p_event_slug and status = 'published' and is_public and archived_at is null;
    if found then select * into p from public.ev_plans where event_id = e.id; end if;
  end if;
  if p.id is null or not app.ev_window_open(p, 'public')
     or not coalesce((select s.public_registration from public.ev_settings s where s.organization_id = o.id), true) then
    return jsonb_build_object('status', 'closed');
  end if;
  if nullif(btrim(coalesce(p_trap, '')), '') is not null then return jsonb_build_object('status', 'registered'); end if;
  if v_first is null or v_last is null or length(v_first) > 80 or length(v_last) > 80 or v_first ~ '[[:cntrl:]]' or v_last ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_email is null and v_phone is null then raise exception 'give_contact' using errcode = '22023'; end if;
  if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$') then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 ().-]{5,30}$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if not coalesce(p_consent, false) then raise exception 'consent_required' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ev_public:' || o.id::text, 0));
  if (select count(*) from public.ev_registrations x where x.organization_id = o.id and x.source = 'public' and x.created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.ev_registrations x where x.organization_id = o.id and x.source = 'public' and x.created_at > now() - interval '1 day') >= 1000 then
    raise exception 'too_many' using errcode = '22023';
  end if;
  -- Already registered with this address or number: nothing is revealed; the ticket is e-mailed again when possible.
  select * into r from public.ev_registrations x where x.plan_id = p.id and x.status <> 'cancelled'
    and ((v_email is not null and lower(x.email) = v_email) or (v_phone is not null and regexp_replace(x.phone, '[^0-9]', '', 'g') = regexp_replace(v_phone, '[^0-9]', '', 'g')))
  limit 1;
  if found then
    if r.ticket_sent_at is null or r.ticket_sent_at < now() - interval '1 hour' then
      perform app.ev_mail_visitor(r, 'Votre billet / Your ticket · ' || app.ev_title(e, 'fr'),
        'Voici le lien de votre billet.' || chr(10) || 'Here is the link to your ticket.', '/tickets/' || r.ticket_code);
    end if;
    return jsonb_build_object('status', 'already');
  end if;
  r := app.ev_register(p, null, null, v_first, v_last, v_phone, v_email, p_guests, 'public', true);
  perform app.ev_confirm(r);
  return jsonb_build_object('status', r.status, 'ticket', r.ticket_code);
end $$;

-- Staff register someone (a member chosen from the register, or a name at the desk). Dates do not apply; capacity does.
create function public.ev_register_staff(p_plan uuid, p_person uuid, p_first text, p_last text, p_phone text, p_email text, p_guests integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans := app.ev_manageable(p_plan); x public.persons; r public.ev_registrations;
begin
  if p.status <> 'approved' then raise exception 'registrations open once the event is approved' using errcode = '23514'; end if;
  if p_person is not null then
    select * into x from public.persons where id = p_person and organization_id = p.organization_id and archived_at is null;
    if x.id is null then raise exception 'unknown person' using errcode = '23503'; end if;
    if exists (select 1 from public.ev_registrations y where y.plan_id = p.id and y.person_id = x.id and y.status <> 'cancelled') then
      raise exception 'already registered' using errcode = '23505';
    end if;
    r := app.ev_register(p, x.id, x.profile_id, x.first_name, x.last_name, x.phone, nullif(lower(btrim(coalesce(x.email, ''))), ''), p_guests, 'staff', false);
  else
    if nullif(btrim(coalesce(p_first, '')), '') is null or nullif(btrim(coalesce(p_last, '')), '') is null then raise exception 'give the name' using errcode = '23514'; end if;
    if nullif(btrim(coalesce(p_phone, '')), '') is null and nullif(btrim(coalesce(p_email, '')), '') is null then raise exception 'give a phone or an e-mail' using errcode = '23514'; end if;
    r := app.ev_register(p, null, null, left(btrim(p_first), 80), left(btrim(p_last), 80), nullif(left(btrim(coalesce(p_phone, '')), 40), ''),
                         nullif(left(lower(btrim(coalesce(p_email, ''))), 200), ''), p_guests, 'staff', false);
  end if;
  perform app.ev_confirm(r);
  return r.id;
end $$;

-- Places freed: the waiting list moves up, in order.
create function app.ev_promote(p_plan uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans; r public.ev_registrations; v_cap integer; e public.events;
begin
  select * into p from public.ev_plans where id = p_plan;
  v_cap := app.ev_capacity(p);
  select * into e from public.events where id = p.event_id;
  for r in select * from public.ev_registrations x where x.plan_id = p_plan and x.status = 'waitlisted' order by x.created_at loop
    exit when v_cap is not null and app.ev_taken(p_plan) + 1 + r.guests > v_cap;
    perform app.ev_flow(true);
    update public.ev_registrations set status = 'registered' where id = r.id;
    perform app.ev_flow(false);
    r.status := 'registered';
    perform app.ev_tell(r, 'event_place', 'Une place s''est libérée : ' || app.ev_title(e, 'fr'), 'A place opened up: ' || app.ev_title(e, 'en'),
      'Vous êtes inscrit(e). Votre billet : ' || r.ticket_code || '.', 'You are registered. Your ticket: ' || r.ticket_code || '.');
  end loop;
end $$;

create function app.ev_cancel(p_reg public.ev_registrations) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_reg.status = 'cancelled' then return; end if;
  if p_reg.checked_in_at is not null then raise exception 'already checked in' using errcode = '23514'; end if;
  perform app.ev_flow(true);
  update public.ev_registrations set status = 'cancelled', cancelled_at = now() where id = p_reg.id;
  perform app.ev_flow(false);
  if p_reg.status = 'registered' then perform app.ev_promote(p_reg.plan_id); end if;
end $$;

create function public.ev_cancel_registration(p_registration uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.ev_registrations; p public.ev_plans;
begin
  select * into r from public.ev_registrations where id = p_registration for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from public.ev_plans where id = r.plan_id;
  if not coalesce(app.ev_can_manage(p.branch_id, p.ministry_id)
                  or (app.is_active() and (r.profile_id = (select auth.uid()) or r.person_id = any (app.my_person_ids()))), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app.ev_cancel(r);
end $$;

-- The ticket page: what a ticket holder may see about their own ticket.
create function public.ev_ticket(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.ev_registrations; p public.ev_plans; e public.events; o public.organizations; v_paid numeric;
begin
  if coalesce(p_code, '') !~ '^[A-HJ-NP-Z2-9]{12}$' then return jsonb_build_object('status', 'not_found'); end if;
  select * into r from public.ev_registrations where ticket_code = p_code;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  select * into p from public.ev_plans where id = r.plan_id;
  select * into e from public.events where id = p.event_id;
  select * into o from public.organizations where id = r.organization_id;
  select coalesce(sum(x.amount), 0) into v_paid from public.ev_payments x where x.registration_id = r.id and x.fin_status <> 'rejected' and x.currency = p.fee_currency;
  return jsonb_build_object('status', 'found', 'church', o.name, 'church_slug', o.slug, 'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'venue', e.venue,
    'event_slug', case when e.is_public and e.status = 'published' then e.slug end,
    'name', r.first_name || ' ' || r.last_name, 'guests', r.guests, 'registration', r.status, 'plan', p.status,
    'checked_in', r.checked_in_at is not null, 'fee', p.fee_amount * (1 + r.guests), 'paid', v_paid, 'currency', p.fee_currency,
    'can_cancel', r.status <> 'cancelled' and r.checked_in_at is null and p.status = 'approved' and e.starts_at > now(),
    'can_rate', r.status = 'registered' and p.status in ('approved', 'closed') and e.starts_at <= now()
                and not exists (select 1 from public.ev_feedback f where f.registration_id = r.id),
    'rated', exists (select 1 from public.ev_feedback f where f.registration_id = r.id));
end $$;

create function public.ev_cancel_ticket(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.ev_registrations; p public.ev_plans; e public.events;
begin
  if coalesce(p_code, '') !~ '^[A-HJ-NP-Z2-9]{12}$' then return 'not_found'; end if;
  select * into r from public.ev_registrations where ticket_code = p_code for update;
  if not found then return 'not_found'; end if;
  select * into p from public.ev_plans where id = r.plan_id;
  select * into e from public.events where id = p.event_id;
  if r.status = 'cancelled' then return 'done'; end if;
  if r.checked_in_at is not null or p.status <> 'approved' or e.starts_at <= now() then return 'too_late'; end if;
  perform app.ev_cancel(r);
  return 'done';
end $$;

create function public.ev_rate(p_code text, p_rating integer, p_comment text) returns text
language plpgsql security definer set search_path = '' as $$
declare r public.ev_registrations; p public.ev_plans; e public.events; v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
begin
  if coalesce(p_code, '') !~ '^[A-HJ-NP-Z2-9]{12}$' then return 'not_found'; end if;
  select * into r from public.ev_registrations where ticket_code = p_code;
  if not found then return 'not_found'; end if;
  select * into p from public.ev_plans where id = r.plan_id;
  select * into e from public.events where id = p.event_id;
  if r.status <> 'registered' or p.status not in ('approved', 'closed') or e.starts_at > now() then return 'not_yet'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'invalid_rating' using errcode = '22023'; end if;
  if v_comment is not null and (length(v_comment) > 1000 or v_comment ~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]') then raise exception 'invalid_comment' using errcode = '22023'; end if;
  if exists (select 1 from public.ev_feedback f where f.registration_id = r.id) then return 'already'; end if;
  perform app.ev_flow(true);
  insert into public.ev_feedback (organization_id, plan_id, registration_id, rating, comment) values (r.organization_id, r.plan_id, r.id, p_rating, v_comment);
  perform app.ev_flow(false);
  return 'done';
end $$;

-- ---------------------------------------------------------------------------
-- Door
-- ---------------------------------------------------------------------------
create function public.ev_check_in(p_plan uuid, p_code text, p_registration uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.ev_plans; r public.ev_registrations; v_session public.attendance_sessions;
begin
  select * into p from public.ev_plans where id = p_plan;
  if not found or not app.ev_can_check_in(p.branch_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_registration is not null then
    select * into r from public.ev_registrations where id = p_registration and plan_id = p.id for update;
  else
    select * into r from public.ev_registrations where ticket_code = upper(btrim(coalesce(p_code, ''))) and plan_id = p.id for update;
  end if;
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  if p.status <> 'approved' then return jsonb_build_object('status', 'not_open', 'name', r.first_name || ' ' || r.last_name); end if;
  if r.status <> 'registered' then return jsonb_build_object('status', r.status, 'name', r.first_name || ' ' || r.last_name); end if;
  if r.checked_in_at is not null then
    return jsonb_build_object('status', 'already', 'name', r.first_name || ' ' || r.last_name, 'at', r.checked_in_at, 'by', r.checked_in_by_name, 'guests', r.guests);
  end if;
  perform app.ev_flow(true);
  update public.ev_registrations set checked_in_at = now(), checked_in_by_name = app.my_name() where id = r.id;
  perform app.ev_flow(false);
  -- Members are counted in the event's attendance session while it is open.
  if r.person_id is not null and p.session_id is not null then
    select * into v_session from public.attendance_sessions where id = p.session_id;
    if v_session.status = 'open' then
      insert into public.attendance_records (organization_id, branch_id, session_id, person_id) values (p.organization_id, v_session.branch_id, v_session.id, r.person_id)
      on conflict (session_id, person_id) do nothing;
    end if;
  end if;
  return jsonb_build_object('status', 'checked_in', 'name', r.first_name || ' ' || r.last_name, 'guests', r.guests,
    'due', greatest(p.fee_amount * (1 + r.guests) - coalesce((select sum(x.amount) from public.ev_payments x where x.registration_id = r.id and x.fin_status <> 'rejected'
                                                                 and x.currency = p.fee_currency), 0), 0),
    'currency', p.fee_currency);
end $$;

create function public.ev_undo_check_in(p_registration uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.ev_registrations; p public.ev_plans;
begin
  select * into r from public.ev_registrations where id = p_registration for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  p := app.ev_manageable(r.plan_id);
  if r.checked_in_at is null then return; end if;
  perform app.ev_flow(true);
  update public.ev_registrations set checked_in_at = null, checked_in_by_name = null where id = r.id;
  perform app.ev_flow(false);
end $$;

-- ---------------------------------------------------------------------------
-- Fees: one payment = one pending income entry in finance + its receipt.
-- ---------------------------------------------------------------------------
create function public.ev_record_payment(p_registration uuid, p_amount numeric, p_currency text, p_received_on date, p_method text, p_reference text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.ev_registrations; p public.ev_plans; e public.events; v_account uuid; v_entry uuid; v_id uuid; v_year text; v_seq integer; v_receipt text;
begin
  select * into r from public.ev_registrations where id = p_registration;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  p := app.ev_manageable(r.plan_id);
  if r.status = 'cancelled' then raise exception 'this registration is cancelled' using errcode = '23514'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'invalid amount' using errcode = '23514'; end if;
  if p_currency not in ('USD', 'CDF') or p_method not in ('cash', 'mobile_money', 'bank', 'other') then raise exception 'invalid payment' using errcode = '23514'; end if;
  if p_received_on is null or p_received_on > current_date then raise exception 'a payment is not recorded in advance' using errcode = '23514'; end if;
  select s.finance_account_id into v_account from public.ev_settings s where s.organization_id = r.organization_id;
  if v_account is null then raise exception 'choose the finance account in the events settings first' using errcode = '23514'; end if;
  select * into e from public.events where id = p.event_id;
  v_year := to_char(p_received_on, 'YYYY');
  perform pg_advisory_xact_lock(hashtext('ev_receipt:' || r.organization_id::text || ':' || v_year));
  select coalesce(max(substring(x.receipt_number from '[0-9]+$')::integer), 0) + 1 into v_seq
  from public.ev_payments x where x.organization_id = r.organization_id and x.receipt_number like 'EVR-' || v_year || '-%';
  v_receipt := 'EVR-' || v_year || '-' || lpad(v_seq::text, 5, '0');
  insert into public.fin_entries (organization_id, account_id, entry_date, direction, currency, amount, category, item_label, note, entered_by_name, project_id, person_id)
  values (r.organization_id, v_account, p_received_on, 'in', p_currency, round(p_amount, 2), 'Événements', left('Inscription · ' || app.ev_title(e, 'fr'), 160),
          left('Reçu ' || v_receipt || ' · ' || r.first_name || ' ' || r.last_name || ' · ' || p_method || coalesce(' · ' || nullif(btrim(coalesce(p_reference, '')), ''), ''), 600),
          app.my_name(), p.fin_project_id, r.person_id)
  returning id into v_entry;
  perform app.ev_flow(true);
  insert into public.ev_payments (organization_id, registration_id, fin_entry_id, receipt_number, amount, currency, received_on, method, reference, received_by_name)
  values (r.organization_id, r.id, v_entry, v_receipt, round(p_amount, 2), p_currency, p_received_on, p_method, nullif(left(btrim(coalesce(p_reference, '')), 120), ''), app.my_name())
  returning id into v_id;
  perform app.ev_flow(false);
  return v_id;
end $$;

create function app.ev_fin_status_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and exists (select 1 from public.ev_payments x where x.fin_entry_id = new.id) then
    perform set_config('app.ev_flow', 'on', true);
    update public.ev_payments set fin_status = new.status where fin_entry_id = new.id;
    perform set_config('app.ev_flow', 'off', true);
  end if;
  return null;
end $$;
create trigger ev_fin_status_sync after update of status on public.fin_entries for each row execute function app.ev_fin_status_sync();

-- ---------------------------------------------------------------------------
-- Reminders, the day before (run every hour by the scheduler).
-- ---------------------------------------------------------------------------
create function app.ev_remind() returns integer
language plpgsql security definer set search_path = '' as $$
declare r public.ev_registrations; e public.events; n integer := 0;
begin
  for r in select x.* from public.ev_registrations x join public.ev_plans p on p.id = x.plan_id join public.events ev on ev.id = p.event_id
           where x.status = 'registered' and x.reminded_at is null and p.status = 'approved'
             and ev.starts_at > now() and ev.starts_at <= now() + interval '24 hours'
           limit 500 loop
    select ev.* into e from public.events ev join public.ev_plans p on p.event_id = ev.id where p.id = r.plan_id;
    perform app.ev_tell(r, 'event_reminder', 'Rappel : ' || app.ev_title(e, 'fr'), 'Reminder: ' || app.ev_title(e, 'en'),
      'L''événement commence bientôt' || coalesce(' · ' || e.venue, '') || '. Votre billet : ' || r.ticket_code || '.',
      'The event starts soon' || coalesce(' · ' || e.venue, '') || '. Your ticket: ' || r.ticket_code || '.');
    perform app.ev_flow(true);
    update public.ev_registrations set reminded_at = now() where id = r.id;
    perform app.ev_flow(false);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------
-- Dashboard
-- ---------------------------------------------------------------------------
create function public.ev_dashboard(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (select p.* from public.ev_plans p where p.organization_id = p_organization_id and p.id = any (app.ev_visible_plan_ids()))
  select case when not exists (select 1 from public.organizations o where o.id = p_organization_id and o.id = any (app.org_ids())) then null else jsonb_build_object(
    'upcoming', (select count(*) from mine m join public.events e on e.id = m.event_id where m.status = 'approved' and e.starts_at > now()),
    'waiting_approval', (select count(*) from mine m where m.status = 'submitted'),
    'drafts', (select count(*) from mine m where m.status in ('draft', 'returned')),
    'registered', (select coalesce(sum(1 + r.guests), 0) from public.ev_registrations r join mine m on m.id = r.plan_id join public.events e on e.id = m.event_id
                   where r.status = 'registered' and e.starts_at > now()),
    'waitlisted', (select count(*) from public.ev_registrations r join mine m on m.id = r.plan_id where r.status = 'waitlisted'),
    'checked_in_90d', (select count(*) from public.ev_registrations r join mine m on m.id = r.plan_id where r.checked_in_at > now() - interval '90 days'),
    'fees', coalesce((select jsonb_object_agg(cur, amt) from (select x.currency cur, sum(x.amount) amt from public.ev_payments x
                        join public.ev_registrations r on r.id = x.registration_id join mine m on m.id = r.plan_id
                        where x.fin_status <> 'rejected' and x.received_on > current_date - 90 group by x.currency) y), '{}'::jsonb),
    'rating', (select round(avg(f.rating)::numeric, 1) from public.ev_feedback f join mine m on m.id = f.plan_id where f.created_at > now() - interval '365 days'),
    'ratings', (select count(*) from public.ev_feedback f join mine m on m.id = f.plan_id where f.created_at > now() - interval '365 days')
  ) end
$$;

-- Per event: places, check-ins, money and ratings in one call.
create function public.ev_plan_summary(p_plan uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not (p_plan = any (app.ev_visible_plan_ids())) then null else jsonb_build_object(
    'taken', app.ev_taken(p.id), 'capacity', app.ev_capacity(p),
    'registrations', (select count(*) from public.ev_registrations r where r.plan_id = p.id and r.status = 'registered'),
    'waitlisted', (select count(*) from public.ev_registrations r where r.plan_id = p.id and r.status = 'waitlisted'),
    'cancelled', (select count(*) from public.ev_registrations r where r.plan_id = p.id and r.status = 'cancelled'),
    'checked_in', (select count(*) from public.ev_registrations r where r.plan_id = p.id and r.checked_in_at is not null),
    'checked_in_people', (select coalesce(sum(1 + r.guests), 0) from public.ev_registrations r where r.plan_id = p.id and r.checked_in_at is not null),
    'by_source', coalesce((select jsonb_object_agg(source, n) from (select r.source, count(*) n from public.ev_registrations r
                            where r.plan_id = p.id and r.status = 'registered' group by r.source) y), '{}'::jsonb),
    'budget', coalesce((select jsonb_object_agg(k, v) from (select b.direction || ':' || b.currency k, sum(b.amount) v from public.ev_budget_lines b
                         where b.plan_id = p.id group by b.direction, b.currency) y), '{}'::jsonb),
    'fees_received', coalesce((select jsonb_object_agg(cur, amt) from (select x.currency cur, sum(x.amount) amt from public.ev_payments x
                                join public.ev_registrations r on r.id = x.registration_id where r.plan_id = p.id and x.fin_status <> 'rejected' group by x.currency) y), '{}'::jsonb),
    'actual', coalesce((select jsonb_object_agg(k, v) from (select f.direction || ':' || f.currency k, sum(f.amount) v from public.fin_entries f
                         where p.fin_project_id is not null and f.project_id = p.fin_project_id and f.status = 'validated' group by f.direction, f.currency) y), '{}'::jsonb),
    'rating', (select round(avg(f.rating)::numeric, 1) from public.ev_feedback f where f.plan_id = p.id),
    'ratings', (select count(*) from public.ev_feedback f where f.plan_id = p.id),
    'session_attendance', (select count(*) from public.attendance_records a where p.session_id is not null and a.session_id = p.session_id)
  ) end
  from public.ev_plans p where p.id = p_plan
$$;

-- What a member sees in their own area: events they may register for, and their own registrations.
create function public.ev_member_events(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select x.id, x.profile_id from public.persons x
              where x.organization_id = p_organization_id and x.profile_id = (select auth.uid()) and x.archived_at is null and app.is_active())
  select coalesce(jsonb_agg(jsonb_build_object(
      'plan_id', p.id, 'title', e.title, 'starts_at', e.starts_at, 'ends_at', e.ends_at, 'venue', e.venue, 'kind', p.kind,
      'fee', p.fee_amount, 'currency', p.fee_currency, 'max_guests', p.max_guests, 'plan_status', p.status,
      'open', app.ev_window_open(p, 'member'),
      'full', app.ev_capacity(p) is not null and app.ev_taken(p.id) >= app.ev_capacity(p), 'waitlist', p.waitlist,
      'mine', (select jsonb_build_object('id', r.id, 'status', r.status, 'ticket', r.ticket_code, 'guests', r.guests, 'checked_in', r.checked_in_at is not null)
               from public.ev_registrations r where r.plan_id = p.id and r.person_id = me.id and r.status <> 'cancelled' limit 1))
    order by e.starts_at), '[]'::jsonb)
  from me
  join public.ev_plans p on p.organization_id = p_organization_id
  join public.events e on e.id = p.event_id
  where (p.status = 'approved' and p.registration_mode in ('members', 'open') and coalesce(e.ends_at, e.starts_at + interval '3 hours') > now())
     or exists (select 1 from public.ev_registrations r where r.plan_id = p.id and r.person_id = me.id and r.status <> 'cancelled'
                  and coalesce(e.ends_at, e.starts_at) > now() - interval '30 days')
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function app.ev_new_code(), app.ev_slug(uuid, text), app.ev_title(public.events, text), app.ev_taken(uuid), app.ev_capacity(public.ev_plans),
  app.ev_window_open(public.ev_plans, text), app.ev_site_link(uuid, text), app.ev_mail_visitor(public.ev_registrations, text, text, text),
  app.ev_tell(public.ev_registrations, text, text, text, text, text), app.ev_manageable(uuid),
  app.ev_register(public.ev_plans, uuid, uuid, text, text, text, text, integer, text, boolean), app.ev_confirm(public.ev_registrations),
  app.ev_promote(uuid), app.ev_cancel(public.ev_registrations), app.ev_fin_status_sync(), app.ev_remind() from public;
revoke all on function public.ev_save_settings(uuid, uuid, boolean),
  public.ev_create_event(uuid, uuid, boolean, text, text, text, timestamptz, timestamptz, boolean, text, uuid), public.ev_plan_event(uuid, uuid, text),
  public.ev_save_plan(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, integer, text, timestamptz, timestamptz, integer, boolean, integer, numeric, text),
  public.ev_add_programme(uuid, timestamptz, text, text, text), public.ev_remove_programme(uuid), public.ev_add_budget_line(uuid, text, text, numeric, text),
  public.ev_remove_budget_line(uuid), public.ev_add_team(uuid, uuid, text), public.ev_remove_team(uuid), public.ev_answer_team(uuid, boolean),
  public.ev_submit_plan(uuid), public.ev_decide_plan(uuid, text, text), public.ev_cancel_plan(uuid), public.ev_close_plan(uuid, text),
  public.ev_request_booking(uuid, uuid, timestamptz, timestamptz), public.ev_add_task(uuid, text, text, uuid, date),
  public.ev_register_me(uuid, integer), public.ev_register_staff(uuid, uuid, text, text, text, text, integer), public.ev_cancel_registration(uuid),
  public.ev_check_in(uuid, text, uuid), public.ev_undo_check_in(uuid), public.ev_record_payment(uuid, numeric, text, date, text, text),
  public.ev_dashboard(uuid), public.ev_plan_summary(uuid), public.ev_member_events(uuid) from public, anon;
grant execute on function public.ev_save_settings(uuid, uuid, boolean),
  public.ev_create_event(uuid, uuid, boolean, text, text, text, timestamptz, timestamptz, boolean, text, uuid), public.ev_plan_event(uuid, uuid, text),
  public.ev_save_plan(uuid, text, text, text, timestamptz, timestamptz, boolean, text, text, integer, text, timestamptz, timestamptz, integer, boolean, integer, numeric, text),
  public.ev_add_programme(uuid, timestamptz, text, text, text), public.ev_remove_programme(uuid), public.ev_add_budget_line(uuid, text, text, numeric, text),
  public.ev_remove_budget_line(uuid), public.ev_add_team(uuid, uuid, text), public.ev_remove_team(uuid), public.ev_answer_team(uuid, boolean),
  public.ev_submit_plan(uuid), public.ev_decide_plan(uuid, text, text), public.ev_cancel_plan(uuid), public.ev_close_plan(uuid, text),
  public.ev_request_booking(uuid, uuid, timestamptz, timestamptz), public.ev_add_task(uuid, text, text, uuid, date),
  public.ev_register_me(uuid, integer), public.ev_register_staff(uuid, uuid, text, text, text, text, integer), public.ev_cancel_registration(uuid),
  public.ev_check_in(uuid, text, uuid), public.ev_undo_check_in(uuid), public.ev_record_payment(uuid, numeric, text, date, text, text),
  public.ev_dashboard(uuid), public.ev_plan_summary(uuid), public.ev_member_events(uuid) to authenticated;
revoke all on function public.ev_public_registration(text, text), public.ev_register_public(text, text, text, text, text, text, integer, boolean, text),
  public.ev_ticket(text), public.ev_cancel_ticket(text), public.ev_rate(text, integer, text) from public;
grant execute on function public.ev_public_registration(text, text), public.ev_register_public(text, text, text, text, text, text, integer, boolean, text),
  public.ev_ticket(text), public.ev_cancel_ticket(text), public.ev_rate(text, integer, text) to anon, authenticated;
