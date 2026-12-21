-- ===========================================================================
-- Division 09 · Communications & Engagement — actions, notices and sending.
-- ===========================================================================

-- Settings ---------------------------------------------------------------------
create function public.comm_save_settings(p_organization_id uuid, p_sender_name text, p_from_email text, p_reply_to text, p_site_url text,
  p_email_enabled boolean, p_daily_cap integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (app.is_active() and p_organization_id = any (app.permission_org_ids('comms.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.comm_flow(true);
  insert into public.comm_settings (organization_id, sender_name, from_email, reply_to, site_url, email_enabled, daily_email_cap)
  values (p_organization_id, btrim(p_sender_name), nullif(lower(btrim(coalesce(p_from_email, ''))), ''), nullif(lower(btrim(coalesce(p_reply_to, ''))), ''),
          nullif(rtrim(lower(btrim(coalesce(p_site_url, ''))), '/'), ''), coalesce(p_email_enabled, false), coalesce(p_daily_cap, 100))
  on conflict (organization_id) do update set sender_name = excluded.sender_name, from_email = excluded.from_email, reply_to = excluded.reply_to,
    site_url = excluded.site_url, email_enabled = excluded.email_enabled, daily_email_cap = excluded.daily_email_cap;
  perform app.comm_flow(false);
end $$;

-- Consent ----------------------------------------------------------------------
create function app.comm_consented(p_org uuid, p_person uuid, p_profile uuid, p_topic text, p_channel text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.status = 'granted' from public.comm_consents c
                   where c.organization_id = p_org and c.topic = p_topic and c.channel = p_channel
                     and ((p_person is not null and c.person_id = p_person) or (p_profile is not null and c.profile_id = p_profile))
                   order by c.recorded_at desc, c.id desc limit 1), false)
$$;

-- The caller's identity in a church: their person record if they have one,
-- otherwise their login when they study or teach at its Academy.
create function app.comm_me(p_org uuid) returns table (person_id uuid, profile_id uuid)
language sql stable security definer set search_path = '' as $$
  select (select p.id from public.persons p where p.organization_id = p_org and p.profile_id = (select auth.uid()) and p.archived_at is null limit 1),
         (select auth.uid())
  where (select auth.uid()) is not null and app.is_active()
    and (exists (select 1 from public.persons p where p.organization_id = p_org and p.profile_id = (select auth.uid()) and p.archived_at is null)
         or exists (select 1 from public.academy_students s where s.organization_id = p_org and s.profile_id = (select auth.uid()))
         or exists (select 1 from public.academy_instructors i where i.organization_id = p_org and i.profile_id = (select auth.uid())))
$$;

create function public.comm_my_preferences(p_organization_id uuid) returns table (topic text, channel text, granted boolean, recorded_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.topic, ch.channel, app.comm_consented(p_organization_id, me.person_id, me.profile_id, t.topic, ch.channel),
         (select max(c.recorded_at) from public.comm_consents c where c.organization_id = p_organization_id and c.topic = t.topic and c.channel = ch.channel
            and (c.person_id = me.person_id or c.profile_id = me.profile_id))
  from app.comm_me(p_organization_id) me
  cross join unnest(array['announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving']) t(topic)
  cross join unnest(array['email']) ch(channel)
$$;

create function public.comm_set_my_consent(p_organization_id uuid, p_topic text, p_channel text, p_granted boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me record;
begin
  select * into me from app.comm_me(p_organization_id);
  if me.profile_id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_channel <> 'email' then raise exception 'this channel is not offered yet' using errcode = '23514'; end if;
  if p_topic not in ('announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving') then raise exception 'unknown topic' using errcode = '23514'; end if;
  if app.comm_consented(p_organization_id, me.person_id, me.profile_id, p_topic, p_channel) = coalesce(p_granted, false) then return; end if;
  perform app.comm_flow(true);
  insert into public.comm_consents (organization_id, person_id, profile_id, topic, channel, status, captured_via, policy_version, recorded_by_name)
  values (p_organization_id, me.person_id, me.profile_id, p_topic, p_channel, case when p_granted then 'granted' else 'withdrawn' end, 'self_service',
          coalesce((select s.policy_version from public.comm_settings s where s.organization_id = p_organization_id), 'v1'), app.my_name());
  perform app.comm_flow(false);
end $$;

-- Staff record a consent given on paper or by voice for a person of the church.
create function public.comm_record_consent(p_person uuid, p_topic text, p_channel text, p_granted boolean, p_captured_via text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.persons;
begin
  select * into p from public.persons where id = p_person and archived_at is null;
  if not found or not (app.is_active() and (p.organization_id = any (app.permission_org_ids('comms.manage')) or p.primary_branch_id = any (app.branch_ids('comms.manage')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_captured_via not in ('paper_form', 'verbal') then raise exception 'record how the consent was given' using errcode = '23514'; end if;
  if p_channel <> 'email' then raise exception 'this channel is not offered yet' using errcode = '23514'; end if;
  if p_topic not in ('announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving') then raise exception 'unknown topic' using errcode = '23514'; end if;
  perform app.comm_flow(true);
  insert into public.comm_consents (organization_id, person_id, profile_id, topic, channel, status, captured_via, policy_version, recorded_by_name)
  values (p.organization_id, p.id, p.profile_id, p_topic, p_channel, case when p_granted then 'granted' else 'withdrawn' end, p_captured_via,
          coalesce((select s.policy_version from public.comm_settings s where s.organization_id = p.organization_id), 'v1'), app.my_name());
  perform app.comm_flow(false);
end $$;

-- Messages ---------------------------------------------------------------------
create function public.comm_save_message(p_id uuid, p_organization_id uuid, p_audience text, p_branch uuid, p_ministry uuid, p_group uuid, p_class uuid,
  p_person_types text[], p_topic text, p_subject text, p_body text, p_channels text[], p_scheduled_for timestamptz, p_people uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.comm_messages; v_id uuid;
begin
  if not app.comm_can_address(p_organization_id, p_audience, p_branch, p_ministry, p_group, p_class) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_scheduled_for is not null and p_scheduled_for < now() - interval '5 minutes' then raise exception 'a message is not scheduled in the past' using errcode = '23514'; end if;
  if p_audience = 'people' and (p_people is null or cardinality(p_people) = 0 or cardinality(p_people) > 500
     or exists (select 1 from unnest(p_people) x where not exists (select 1 from public.persons p where p.id = x and p.organization_id = p_organization_id and p.archived_at is null))) then
    raise exception 'choose between 1 and 500 people of this church' using errcode = '23514';
  end if;
  perform app.comm_flow(true);
  if p_id is null then
    insert into public.comm_messages (organization_id, audience, branch_id, ministry_id, group_id, class_id, person_types, topic, subject, body, channels, scheduled_for, author_name)
    values (p_organization_id, p_audience, case when p_audience = 'branch' then p_branch end, case when p_audience = 'ministry' then p_ministry end,
            case when p_audience = 'group' then p_group end, case when p_audience = 'class' then p_class end,
            coalesce(p_person_types, array['member', 'staff']), p_topic, btrim(p_subject), btrim(p_body), (select array_agg(distinct c order by c) from unnest(p_channels) c),
            p_scheduled_for, app.my_name())
    returning id into v_id;
  else
    select * into m from public.comm_messages where id = p_id for update;
    if not found or m.created_by <> (select auth.uid()) or m.organization_id <> p_organization_id then raise exception 'not allowed' using errcode = '42501'; end if;
    if m.status not in ('draft', 'returned') then raise exception 'only a draft or a returned message is edited' using errcode = '23514'; end if;
    update public.comm_messages set audience = p_audience, branch_id = case when p_audience = 'branch' then p_branch end,
      ministry_id = case when p_audience = 'ministry' then p_ministry end, group_id = case when p_audience = 'group' then p_group end,
      class_id = case when p_audience = 'class' then p_class end, person_types = coalesce(p_person_types, array['member', 'staff']), topic = p_topic,
      subject = btrim(p_subject), body = btrim(p_body), channels = (select array_agg(distinct c order by c) from unnest(p_channels) c), scheduled_for = p_scheduled_for,
      status = 'draft', return_reason = null
    where id = m.id;
    v_id := m.id;
    delete from public.comm_message_people where message_id = v_id;
  end if;
  if p_audience = 'people' then
    insert into public.comm_message_people (organization_id, message_id, person_id) select p_organization_id, v_id, x from (select distinct unnest(p_people) x) y;
  end if;
  perform app.comm_flow(false);
  return v_id;
end $$;

-- Who receives a message: one row per recipient, deduplicated.
create function app.comm_recipients(p_message uuid) returns table (person_id uuid, student_id uuid, profile_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  with m as (select * from public.comm_messages where id = p_message),
  people as (
    select p.id from public.persons p, m where p.organization_id = m.organization_id and p.archived_at is null and m.audience = 'church' and p.person_type = any (m.person_types)
    union select p.id from public.persons p, m where p.organization_id = m.organization_id and p.archived_at is null and m.audience = 'branch'
      and p.primary_branch_id = m.branch_id and p.person_type = any (m.person_types)
    union select mm.person_id from public.ministry_members mm, m where m.audience = 'ministry' and mm.ministry_id = m.ministry_id and mm.left_on is null
    union select gm.person_id from public.small_group_members gm, m where m.audience = 'group' and gm.group_id = m.group_id and gm.left_on is null
    union select g.leader_person_id from public.small_groups g, m where m.audience = 'group' and g.id = m.group_id and g.leader_person_id is not null
    union select mp.person_id from public.comm_message_people mp, m where mp.message_id = m.id
    union select s.person_id from public.academy_enrolments e join public.academy_students s on s.id = e.student_id, m
      where m.audience = 'class' and e.class_id = m.class_id and e.status = 'enrolled' and s.person_id is not null)
  select p.id, null::uuid, p.profile_id, p.first_name || ' ' || p.last_name from public.persons p where p.id in (select id from people) and p.archived_at is null
  union all
  select null, s.id, s.profile_id, s.first_name || ' ' || s.last_name
  from public.academy_enrolments e join public.academy_students s on s.id = e.student_id, m
  where m.audience = 'class' and e.class_id = m.class_id and e.status = 'enrolled' and s.person_id is null and s.status = 'active'
$$;

-- Turn a released message into notifications and queued e-mails.
create function app.comm_materialize(p_message uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare m public.comm_messages; r record; n integer := 0; v_email_on boolean;
begin
  select * into m from public.comm_messages where id = p_message for update;
  if m.status not in ('submitted', 'approved', 'draft', 'returned') then return 0; end if;
  select coalesce(s.email_enabled, false) into v_email_on from public.comm_settings s where s.organization_id = m.organization_id;
  perform app.comm_flow(true);
  for r in select * from app.comm_recipients(m.id) loop
    n := n + 1;
    if 'in_app' = any (m.channels) then
      if r.profile_id is null then
        insert into public.comm_deliveries (organization_id, message_id, kind, channel, topic, person_id, student_id, recipient_name, status, skip_reason)
        values (m.organization_id, m.id, 'message', 'in_app', m.topic, r.person_id, r.student_id, r.name, 'skipped', 'no_login');
      else
        insert into public.notifications (organization_id, profile_id, topic, title, body, link, message_id, source_kind)
        values (m.organization_id, r.profile_id, m.topic, m.subject, m.body, '/me/inbox', m.id, 'message');
        insert into public.comm_deliveries (organization_id, message_id, kind, channel, topic, person_id, profile_id, student_id, recipient_name, status, sent_at)
        values (m.organization_id, m.id, 'message', 'in_app', m.topic, r.person_id, r.profile_id, r.student_id, r.name, 'sent', now());
      end if;
    end if;
    if 'email' = any (m.channels) then
      insert into public.comm_deliveries (organization_id, message_id, kind, channel, topic, person_id, profile_id, student_id, recipient_name, status, skip_reason)
      values (m.organization_id, m.id, 'message', 'email', m.topic, r.person_id, r.profile_id, r.student_id, r.name,
              case when coalesce(v_email_on, false) then 'queued' else 'skipped' end, case when coalesce(v_email_on, false) then null else 'provider_off' end);
    end if;
  end loop;
  update public.comm_messages set status = 'sent', sent_at = now(), recipients = n where id = m.id;
  perform app.comm_flow(false);
  return n;
end $$;

create function app.comm_release(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.comm_messages;
begin
  select * into m from public.comm_messages where id = p_message;
  if m.scheduled_for is not null and m.scheduled_for > now() then
    perform app.comm_flow(true);
    update public.comm_messages set status = 'approved' where id = m.id;
    perform app.comm_flow(false);
  else
    perform app.comm_materialize(m.id);
  end if;
end $$;

create function public.comm_submit_message(p_message uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.comm_messages;
begin
  select * into m from public.comm_messages where id = p_message for update;
  if not found or m.created_by <> (select auth.uid()) then raise exception 'not allowed' using errcode = '42501'; end if;
  if m.status not in ('draft', 'returned') then raise exception 'already submitted' using errcode = '23514'; end if;
  if not app.comm_can_address(m.organization_id, m.audience, m.branch_id, m.ministry_id, m.group_id, m.class_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if m.audience = 'people' and exists (select 1 from public.comm_message_people mp join public.persons p on p.id = mp.person_id
                                       where mp.message_id = m.id and not (m.organization_id = any (app.permission_org_ids('comms.send')) or p.primary_branch_id = any (app.branch_ids('comms.send')))) then
    raise exception 'some of these people are outside your branches' using errcode = '42501';
  end if;
  perform app.comm_flow(true);
  if m.audience in ('church', 'branch', 'people') then
    update public.comm_messages set status = 'submitted', needs_approval = true, submitted_at = now() where id = m.id;
    perform app.comm_flow(false);
    return 'submitted';
  end if;
  update public.comm_messages set needs_approval = false, submitted_at = now() where id = m.id;
  perform app.comm_flow(false);
  perform app.comm_release(m.id);
  return (select status from public.comm_messages where id = m.id);
end $$;

create function public.comm_decide_message(p_message uuid, p_decision text, p_reason text) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.comm_messages;
begin
  select * into m from public.comm_messages where id = p_message for update;
  if not found or not app.comm_can_approve(m.organization_id, m.audience, m.branch_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if m.created_by = (select auth.uid()) then raise exception 'nobody approves their own message' using errcode = '42501'; end if;
  if m.status <> 'submitted' then raise exception 'not waiting for approval' using errcode = '23514'; end if;
  perform app.comm_flow(true);
  if p_decision = 'approved' then
    update public.comm_messages set decided_by_name = app.my_name(), decided_at = now() where id = m.id;
    perform app.comm_flow(false);
    perform app.comm_release(m.id);
  elsif p_decision = 'returned' then
    if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
    update public.comm_messages set status = 'returned', return_reason = left(btrim(p_reason), 500), decided_by_name = app.my_name(), decided_at = now() where id = m.id;
    perform app.comm_flow(false);
  else
    raise exception 'unknown decision' using errcode = '23514';
  end if;
  return (select status from public.comm_messages where id = m.id);
end $$;

create function public.comm_cancel_message(p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.comm_messages;
begin
  select * into m from public.comm_messages where id = p_message for update;
  if not found or not (m.created_by = (select auth.uid()) or app.comm_can_approve(m.organization_id, m.audience, m.branch_id)) then raise exception 'not allowed' using errcode = '42501'; end if;
  if m.status not in ('draft', 'submitted', 'approved', 'returned') then raise exception 'already sent' using errcode = '23514'; end if;
  perform app.comm_flow(true);
  update public.comm_messages set status = 'cancelled' where id = m.id;
  perform app.comm_flow(false);
end $$;

-- Stop e-mails of a sent message that have not gone yet.
create function public.comm_stop_message(p_message uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare m public.comm_messages; n integer;
begin
  select * into m from public.comm_messages where id = p_message;
  if not found or not (m.created_by = (select auth.uid()) or app.comm_can_approve(m.organization_id, m.audience, m.branch_id)) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.comm_flow(true);
  update public.comm_deliveries set status = 'skipped', skip_reason = 'cancelled' where message_id = m.id and status = 'queued';
  get diagnostics n = row_count;
  perform app.comm_flow(false);
  return n;
end $$;

-- Inbox ------------------------------------------------------------------------
create function public.comm_mark_read(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if (select auth.uid()) is null then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.comm_flow(true);
  update public.notifications set read_at = now()
  where profile_id = (select auth.uid()) and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics n = row_count;
  perform app.comm_flow(false);
  return n;
end $$;

-- Automatic notices ------------------------------------------------------------
-- One notice to one recipient, in their language when known: an in-app line
-- when they have a login, and a queued e-mail when asked (consent is checked
-- at sending time). Never carries pastoral, counselling or giving detail.
create function app.comm_notice(p_org uuid, p_person uuid, p_student uuid, p_profile uuid, p_topic text, p_source text,
  p_title_fr text, p_title_en text, p_body_fr text, p_body_en text, p_link text, p_email boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_profile uuid := p_profile; v_locale text; v_name text; v_title text; v_body text; v_prev text := current_setting('app.comm_flow', true);
begin
  if p_person is not null then
    select coalesce(v_profile, p.profile_id), p.preferred_locale, p.first_name || ' ' || p.last_name into v_profile, v_locale, v_name
    from public.persons p where p.id = p_person and p.archived_at is null;
    if v_name is null then return; end if;
  elsif p_student is not null then
    select coalesce(v_profile, s.profile_id), s.first_name || ' ' || s.last_name into v_profile, v_name from public.academy_students s where s.id = p_student;
  end if;
  v_title := case when v_locale = 'en' then coalesce(p_title_en, p_title_fr) else p_title_fr end;
  v_body := case when v_locale = 'en' then coalesce(p_body_en, p_body_fr) else p_body_fr end;
  perform set_config('app.comm_flow', 'on', true);
  if v_profile is not null then
    insert into public.notifications (organization_id, profile_id, topic, title, body, link, source_kind)
    values (p_org, v_profile, p_topic, left(v_title, 200), left(v_body, 8000), p_link, p_source);
  end if;
  if p_email and (p_person is not null or p_student is not null or v_profile is not null)
     and coalesce((select s.email_enabled from public.comm_settings s where s.organization_id = p_org), false) then
    insert into public.comm_deliveries (organization_id, kind, channel, topic, person_id, profile_id, student_id, recipient_name, subject, body, link)
    values (p_org, 'notice', 'email', p_topic, p_person, v_profile, case when p_person is null then p_student end, v_name, left(v_title, 200), left(v_body, 8000), p_link);
  end if;
  perform set_config('app.comm_flow', coalesce(v_prev, 'off'), true);
end $$;

create function app.comm_on_service_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.comm_notice(new.organization_id, new.person_id, null, null, 'service', 'service_assignment',
    'Nouvelle affectation de service', 'New service assignment',
    'Vous êtes inscrit(e) au programme d''un culte. Ouvrez votre espace pour confirmer ou demander un remplaçant.',
    'You have been put on the programme of a service. Open your area to confirm or ask for a substitute.', '/me', true);
  return null;
end $$;
create trigger comm_notice after insert on public.service_assignments for each row execute function app.comm_on_service_assignment();

create function app.comm_on_academy_announcement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select s.person_id, s.id as student_id from public.academy_students s
    where s.organization_id = new.organization_id and s.status = 'active'
      and (new.class_id is null or exists (select 1 from public.academy_enrolments e where e.student_id = s.id and e.class_id = new.class_id and e.status = 'enrolled'))
      and (s.profile_id is null or s.profile_id <> coalesce(new.created_by, '00000000-0000-0000-0000-000000000000'::uuid))
  loop
    perform app.comm_notice(new.organization_id, r.person_id, case when r.person_id is null then r.student_id end, null, 'academy', 'academy_announcement',
      new.title, new.title, new.body, new.body, '/me/academy', true);
  end loop;
  return null;
end $$;
create trigger comm_notice after insert on public.academy_announcements for each row execute function app.comm_on_academy_announcement();

create function app.comm_on_enrolment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students; v_fr text; v_en text;
begin
  if new.status is not distinct from old.status then return null; end if;
  if new.status = 'enrolled' and old.status = 'requested' then v_fr := 'Inscription acceptée'; v_en := 'Enrolment accepted';
  elsif new.status = 'declined' then v_fr := 'Demande d''inscription non retenue'; v_en := 'Enrolment request declined';
  elsif new.status in ('completed', 'failed') then v_fr := 'Résultat de votre cours disponible'; v_en := 'Your course result is available';
  else return null; end if;
  select * into s from public.academy_students where id = new.student_id;
  perform app.comm_notice(new.organization_id, s.person_id, case when s.person_id is null then s.id end, null, 'academy', 'academy_enrolment',
    v_fr, v_en, 'Ouvrez « Mon Académie » pour voir le détail.', 'Open “My Academy” for the details.', '/me/academy', true);
  return null;
end $$;
create trigger comm_notice after update of status on public.academy_enrolments for each row execute function app.comm_on_enrolment();

create function app.comm_on_grading() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students;
begin
  if not (old.status = 'submitted' and new.status = 'graded') then return null; end if;
  select st.* into s from public.academy_enrolments e join public.academy_students st on st.id = e.student_id where e.id = new.enrolment_id;
  perform app.comm_notice(new.organization_id, s.person_id, case when s.person_id is null then s.id end, null, 'academy', 'academy_grade',
    'Travail corrigé', 'Work graded', 'Votre formateur a corrigé un travail. Ouvrez votre cours pour voir la note.',
    'Your instructor has graded a piece of work. Open your course to see the score.', '/me/academy/' || new.enrolment_id::text, true);
  return null;
end $$;
create trigger comm_notice after update of status on public.academy_submissions for each row execute function app.comm_on_grading();

create function app.comm_on_certificate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.academy_students;
begin
  if new.status <> 'valid' then return null; end if;
  select * into s from public.academy_students where id = new.student_id;
  perform app.comm_notice(new.organization_id, s.person_id, case when s.person_id is null then s.id end, null, 'academy', 'academy_certificate',
    'Certificat délivré', 'Certificate issued', 'Votre certificat « ' || new.title || ' » est prêt.', 'Your certificate “' || new.title || '” is ready.',
    '/me/academy/certificate/' || new.id::text, true);
  return null;
end $$;
create trigger comm_notice after insert on public.academy_certificates for each row execute function app.comm_on_certificate();

create function app.comm_on_ministry_announcement() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select mm.person_id from public.ministry_members mm join public.persons p on p.id = mm.person_id
           where mm.ministry_id = new.ministry_id and mm.left_on is null
             and (p.profile_id is null or p.profile_id <> coalesce(new.created_by, '00000000-0000-0000-0000-000000000000'::uuid)) loop
    perform app.comm_notice(new.organization_id, r.person_id, null, null, 'ministries', 'ministry_announcement', new.title, new.title, new.body, new.body, '/me/inbox', true);
  end loop;
  return null;
end $$;
create trigger comm_notice after insert on public.ministry_announcements for each row execute function app.comm_on_ministry_announcement();

create function app.comm_on_encouragement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.comm_notice(new.organization_id, new.person_id, null, null, 'reading', 'reading_encouragement',
    'Vous avez reçu un encouragement', 'You received an encouragement', null, null, '/me/reading', false);
  return null;
end $$;
create trigger comm_notice after insert on public.reading_encouragements for each row execute function app.comm_on_encouragement();

create function app.comm_on_care_reminder() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.assigned_profile_id is null or (tg_op = 'UPDATE' and new.assigned_profile_id is not distinct from old.assigned_profile_id) or new.status <> 'open' then
    return null;
  end if;
  perform app.comm_notice(new.organization_id, null, null, new.assigned_profile_id, 'staff', 'care_reminder',
    'Un suivi vous est assigné', 'A follow-up is assigned to you', null, null, '/app/care', false);
  return null;
end $$;
create trigger comm_notice after insert or update of assigned_profile_id on public.care_reminders for each row execute function app.comm_on_care_reminder();

-- Invitation e-mails -------------------------------------------------------------
-- Whoever holds a fresh invitation token (shown once, to the person who created
-- the invitation) may have the platform e-mail it to the invited address.
create function public.comm_email_invitation(p_kind text, p_token text, p_link text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_hash text := encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex'); v_org uuid; v_email text; v_church text; v_id uuid;
        v_subject text; v_body text;
begin
  if not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_kind = 'staff' then
    select i.organization_id, i.email into v_org, v_email from public.invitations i
    where i.token_hash = v_hash and i.status = 'pending' and i.expires_at > now() and i.invited_by = (select auth.uid());
  elsif p_kind = 'student' then
    select s.organization_id, s.invite_email into v_org, v_email from public.academy_students s where s.invite_token_hash = v_hash and s.invite_expires_at > now();
  elsif p_kind = 'instructor' then
    select i.organization_id, i.invite_email into v_org, v_email from public.academy_instructors i where i.invite_token_hash = v_hash and i.invite_expires_at > now();
  end if;
  if v_org is null or not (v_org = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_token, '') !~ '^[A-Za-z0-9_-]{20,100}$' or p_link !~ '^https://[a-z0-9.-]+(:[0-9]{2,5})?/((fr|en)/)?invitation/[A-Za-z0-9_-]+$'
     or right(p_link, char_length(p_token) + 12) <> '/invitation/' || p_token then
    raise exception 'invalid link' using errcode = '22023';
  end if;
  if not coalesce((select s.email_enabled from public.comm_settings s where s.organization_id = v_org), false) then
    raise exception 'e-mail is not set up for this church' using errcode = '23514';
  end if;
  select o.name into v_church from public.organizations o where o.id = v_org;
  v_subject := 'Invitation · ' || v_church;
  v_body := 'Bonjour,' || chr(10) || chr(10) || v_church || ' vous invite à créer votre accès'
            || case p_kind when 'student' then ' à l''Académie' when 'instructor' then ' à l''Académie (formateur)' else '' end
            || '. Ouvrez ce lien dans les 14 jours :' || chr(10) || p_link || chr(10) || chr(10)
            || 'Hello,' || chr(10) || chr(10) || v_church || ' invites you to create your access. Open this link within 14 days:' || chr(10) || p_link;
  perform app.comm_flow(true);
  insert into public.comm_deliveries (organization_id, kind, channel, to_email, recipient_name, subject, body)
  values (v_org, 'invitation', 'email', v_email, v_email, v_subject, v_body) returning id into v_id;
  perform app.comm_flow(false);
  return v_id;
end $$;

-- Unsubscribe (public) -------------------------------------------------------------
create function public.comm_unsubscribe(p_token text, p_all boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.comm_deliveries; v_church text; v_profile uuid; t text;
begin
  if coalesce(p_token, '') !~ '^[0-9a-f]{32}$' then return jsonb_build_object('status', 'not_found'); end if;
  select * into d from public.comm_deliveries where unsubscribe_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if not found or d.topic is null then return jsonb_build_object('status', 'not_found'); end if;
  v_profile := coalesce(d.profile_id, (select s.profile_id from public.academy_students s where s.id = d.student_id));
  if d.person_id is null and v_profile is null then return jsonb_build_object('status', 'not_found'); end if;
  select o.name into v_church from public.organizations o where o.id = d.organization_id;
  perform app.comm_flow(true);
  for t in select x from unnest(case when p_all then array['announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving'] else array[d.topic] end) x loop
    if app.comm_consented(d.organization_id, d.person_id, v_profile, t, 'email') then
      insert into public.comm_consents (organization_id, person_id, profile_id, topic, channel, status, captured_via, policy_version)
      values (d.organization_id, d.person_id, v_profile, t, 'email', 'withdrawn', 'email_link',
              coalesce((select s.policy_version from public.comm_settings s where s.organization_id = d.organization_id), 'v1'));
    end if;
  end loop;
  update public.comm_deliveries set status = 'skipped', skip_reason = 'no_consent'
  where status = 'queued' and channel = 'email' and organization_id = d.organization_id
    and (topic = d.topic or p_all) and ((d.person_id is not null and person_id = d.person_id) or (v_profile is not null and profile_id = v_profile));
  perform app.comm_flow(false);
  return jsonb_build_object('status', 'done', 'church', v_church, 'topic', d.topic, 'all', coalesce(p_all, false));
end $$;

-- Sending (run by the scheduler) -----------------------------------------------------
-- The provider key lives in the encrypted Vault under the name resend_api_key,
-- stored there by the owner. Without it nothing leaves; e-mails wait.
create function app.comm_provider_key() returns text
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  if to_regclass('vault.decrypted_secrets') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v using 'resend_api_key';
  return nullif(btrim(coalesce(v, '')), '');
end $$;
create function app.comm_platform_daily_cap() returns integer language sql immutable set search_path = '' as $$ select 100 $$;

create function app.comm_html(p_text text) returns text
language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(replace(coalesce(p_text, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), chr(10), '<br>')
$$;

create function app.comm_dispatch() returns integer
language plpgsql security definer set search_path = '' as $$
declare d public.comm_deliveries; s public.comm_settings; m public.comm_messages; v_key text := app.comm_provider_key(); v_to text; v_subject text; v_body text;
        v_link text; v_token text; v_footer text; v_req bigint; v_payload jsonb; n integer := 0; v_platform integer;
begin
  if v_key is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return 0; end if;
  perform set_config('app.comm_flow', 'on', true);
  select count(*) into v_platform from public.comm_deliveries x where x.channel = 'email' and x.sent_at >= date_trunc('day', now()) or (x.channel = 'email' and x.status = 'sending');
  for d in select * from public.comm_deliveries x where x.status = 'queued' and x.channel = 'email' and x.next_attempt_at <= now()
           order by x.next_attempt_at, x.created_at limit 200 for update skip locked loop
    exit when v_platform >= app.comm_platform_daily_cap();
    select * into s from public.comm_settings where organization_id = d.organization_id;
    if s.organization_id is null or not s.email_enabled then
      update public.comm_deliveries set status = 'skipped', skip_reason = 'provider_off' where id = d.id; continue;
    end if;
    if (select count(*) from public.comm_deliveries x where x.organization_id = d.organization_id and x.channel = 'email'
          and (x.sent_at >= date_trunc('day', now()) or x.status = 'sending')) >= s.daily_email_cap then
      continue;
    end if;
    if d.kind = 'invitation' then
      v_to := d.to_email;
    elsif d.person_id is not null then
      select nullif(lower(btrim(p.email)), '') into v_to from public.persons p where p.id = d.person_id and p.archived_at is null;
    elsif d.student_id is not null then
      select nullif(lower(btrim(st.email)), '') into v_to from public.academy_students st where st.id = d.student_id;
    else
      select nullif(lower(btrim(u.email)), '') into v_to from auth.users u where u.id = d.profile_id;
    end if;
    if v_to is null or v_to !~ '^[^@[:space:]<>"]+@[^@[:space:]<>"]+\.[^@[:space:]<>"]+$' then
      update public.comm_deliveries set status = 'skipped', skip_reason = 'no_address' where id = d.id; continue;
    end if;
    if d.kind <> 'invitation' and not app.comm_consented(d.organization_id, d.person_id,
         coalesce(d.profile_id, (select st.profile_id from public.academy_students st where st.id = d.student_id)), d.topic, 'email') then
      update public.comm_deliveries set status = 'skipped', skip_reason = 'no_consent' where id = d.id; continue;
    end if;
    if d.kind = 'message' then
      select * into m from public.comm_messages where id = d.message_id;
      v_subject := m.subject; v_body := m.body; v_link := null;
    else
      v_subject := d.subject; v_body := coalesce(d.body, ''); v_link := case when d.link like '/%' then s.site_url || d.link else d.link end;
    end if;
    if d.kind <> 'invitation' then
      v_token := md5(gen_random_uuid()::text || clock_timestamp()::text);
      v_footer := s.sender_name || chr(10) || 'Ne plus recevoir ces messages / Unsubscribe: ' || s.site_url || '/unsubscribe/' || v_token;
    else
      v_token := null; v_footer := s.sender_name;
    end if;
    v_payload := jsonb_build_object(
      'from', s.sender_name || ' <' || s.from_email || '>', 'to', jsonb_build_array(v_to), 'subject', v_subject,
      'text', v_body || case when v_link is not null then chr(10) || chr(10) || v_link else '' end || chr(10) || chr(10) || '—' || chr(10) || v_footer,
      'html', '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2933">' || app.comm_html(v_body)
              || case when v_link is not null then '<p><a href="' || app.comm_html(v_link) || '">' || app.comm_html(v_link) || '</a></p>' else '' end
              || '<hr style="border:none;border-top:1px solid #ddd;margin:24px 0"><p style="font-size:12px;color:#667">' || app.comm_html(v_footer) || '</p></div>')
      || case when s.reply_to is not null then jsonb_build_object('reply_to', s.reply_to) else '{}'::jsonb end
      || case when v_token is not null then jsonb_build_object('headers', jsonb_build_object('List-Unsubscribe', '<' || s.site_url || '/unsubscribe/' || v_token || '>')) else '{}'::jsonb end;
    execute 'select net.http_post(url := $1, body := $2, params := ''{}''::jsonb, headers := $3, timeout_milliseconds := 10000)' into v_req
      using 'https://api.resend.com/emails', v_payload, jsonb_build_object('Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json');
    update public.comm_deliveries set status = 'sending', request_id = v_req, attempts = attempts + 1, next_attempt_at = now(),
      unsubscribe_hash = case when v_token is not null then encode(sha256(convert_to(v_token, 'UTF8')), 'hex') else unsubscribe_hash end
    where id = d.id;
    n := n + 1; v_platform := v_platform + 1;
  end loop;
  perform set_config('app.comm_flow', 'off', true);
  return n;
end $$;

-- Read the provider's answers and settle each e-mail.
create function app.comm_collect() returns integer
language plpgsql security definer set search_path = '' as $$
declare d public.comm_deliveries; r record; n integer := 0;
begin
  if to_regclass('net._http_response') is null then return 0; end if;
  perform set_config('app.comm_flow', 'on', true);
  for d in select * from public.comm_deliveries x where x.status = 'sending' for update skip locked loop
    execute 'select status_code, content, timed_out, error_msg from net._http_response where id = $1' into r using d.request_id;
    if r is null then
      if d.next_attempt_at < now() - interval '15 minutes' then
        update public.comm_deliveries set status = case when d.attempts < 3 then 'queued' else 'failed' end, next_attempt_at = now() + interval '5 minutes',
          last_error = 'no answer from the provider' where id = d.id;
      end if;
      continue;
    end if;
    if r.status_code between 200 and 299 then
      update public.comm_deliveries set status = 'sent', sent_at = now(), last_error = null,
        provider_ref = left(coalesce((r.content::jsonb ->> 'id'), ''), 100),
        to_email = case when kind = 'invitation' then null else to_email end, body = case when kind = 'invitation' then null else body end
      where id = d.id;
    elsif (r.status_code is null or r.status_code = 429 or r.status_code >= 500) and d.attempts < 3 then
      update public.comm_deliveries set status = 'queued', next_attempt_at = now() + make_interval(mins => 5 * d.attempts),
        last_error = left(coalesce(r.error_msg, r.content, 'provider error'), 300) where id = d.id;
    else
      update public.comm_deliveries set status = 'failed', last_error = left(coalesce(r.error_msg, r.content, 'provider error'), 300),
        to_email = case when kind = 'invitation' then null else to_email end, body = case when kind = 'invitation' then null else body end
      where id = d.id;
    end if;
    n := n + 1;
  end loop;
  perform set_config('app.comm_flow', 'off', true);
  return n;
end $$;

create function app.comm_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  for v_id in select id from public.comm_messages where status = 'approved' and scheduled_for <= now() order by scheduled_for limit 20 loop
    perform app.comm_materialize(v_id);
  end loop;
  perform app.comm_collect();
  perform app.comm_dispatch();
end $$;

-- Report -------------------------------------------------------------------------
create function public.comm_dashboard(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not (p_organization_id = any (app.comm_view_org_ids()) or exists (
           select 1 from public.branches b where b.organization_id = p_organization_id and b.id = any (app.comm_view_branch_ids()))) then null else jsonb_build_object(
    'provider_ready', app.comm_provider_key() is not null,
    'email_enabled', coalesce((select s.email_enabled from public.comm_settings s where s.organization_id = p_organization_id), false),
    'waiting_approval', (select count(*) from public.comm_messages m where m.organization_id = p_organization_id and m.status = 'submitted'),
    'scheduled', (select count(*) from public.comm_messages m where m.organization_id = p_organization_id and m.status = 'approved'),
    'sent_30d', (select count(*) from public.comm_messages m where m.organization_id = p_organization_id and m.status = 'sent' and m.sent_at > now() - interval '30 days'),
    'deliveries', coalesce((select jsonb_object_agg(k, n) from (select d.channel || ':' || d.status as k, count(*) as n from public.comm_deliveries d
                            where d.organization_id = p_organization_id and d.created_at > now() - interval '30 days' group by d.channel, d.status) x), '{}'::jsonb),
    'skipped', coalesce((select jsonb_object_agg(skip_reason, n) from (select d.skip_reason, count(*) n from public.comm_deliveries d
                         where d.organization_id = p_organization_id and d.status = 'skipped' and d.created_at > now() - interval '30 days' group by d.skip_reason) x), '{}'::jsonb),
    'opt_ins', coalesce((select jsonb_object_agg(topic, n) from (
                 select t.topic, count(*) filter (where c.status = 'granted') n from (
                   select distinct on (coalesce(c0.person_id, c0.profile_id), c0.topic, c0.channel) c0.* from public.comm_consents c0
                   where c0.organization_id = p_organization_id and c0.channel = 'email'
                   order by coalesce(c0.person_id, c0.profile_id), c0.topic, c0.channel, c0.recorded_at desc, c0.id desc) c
                 right join unnest(array['announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving']) t(topic) on t.topic = c.topic
                 group by t.topic) y), '{}'::jsonb),
    'reachable', jsonb_build_object(
      'people', (select count(*) from public.persons p where p.organization_id = p_organization_id and p.archived_at is null),
      'with_login', (select count(*) from public.persons p where p.organization_id = p_organization_id and p.archived_at is null and p.profile_id is not null),
      'with_email', (select count(*) from public.persons p where p.organization_id = p_organization_id and p.archived_at is null and nullif(btrim(coalesce(p.email, '')), '') is not null))
  ) end
$$;

-- Grants -------------------------------------------------------------------------
revoke all on function app.comm_consented(uuid, uuid, uuid, text, text), app.comm_me(uuid), app.comm_recipients(uuid), app.comm_materialize(uuid), app.comm_release(uuid),
  app.comm_notice(uuid, uuid, uuid, uuid, text, text, text, text, text, text, text, boolean), app.comm_on_service_assignment(), app.comm_on_academy_announcement(),
  app.comm_on_enrolment(), app.comm_on_grading(), app.comm_on_certificate(), app.comm_on_ministry_announcement(), app.comm_on_encouragement(), app.comm_on_care_reminder(),
  app.comm_provider_key(), app.comm_platform_daily_cap(), app.comm_html(text), app.comm_dispatch(), app.comm_collect(), app.comm_tick() from public;
revoke all on function public.comm_save_settings(uuid, text, text, text, text, boolean, integer), public.comm_my_preferences(uuid), public.comm_set_my_consent(uuid, text, text, boolean),
  public.comm_record_consent(uuid, text, text, boolean, text),
  public.comm_save_message(uuid, uuid, text, uuid, uuid, uuid, uuid, text[], text, text, text, text[], timestamptz, uuid[]), public.comm_submit_message(uuid),
  public.comm_decide_message(uuid, text, text), public.comm_cancel_message(uuid), public.comm_stop_message(uuid), public.comm_mark_read(uuid[]),
  public.comm_email_invitation(text, text, text), public.comm_dashboard(uuid) from public, anon;
grant execute on function public.comm_save_settings(uuid, text, text, text, text, boolean, integer), public.comm_my_preferences(uuid), public.comm_set_my_consent(uuid, text, text, boolean),
  public.comm_record_consent(uuid, text, text, boolean, text),
  public.comm_save_message(uuid, uuid, text, uuid, uuid, uuid, uuid, text[], text, text, text, text[], timestamptz, uuid[]), public.comm_submit_message(uuid),
  public.comm_decide_message(uuid, text, text), public.comm_cancel_message(uuid), public.comm_stop_message(uuid), public.comm_mark_read(uuid[]),
  public.comm_email_invitation(text, text, text), public.comm_dashboard(uuid) to authenticated;
revoke all on function public.comm_unsubscribe(text, boolean) from public;
grant execute on function public.comm_unsubscribe(text, boolean) to anon, authenticated;
