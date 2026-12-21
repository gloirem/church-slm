-- Division 12 · Church Intelligence & Governance · 04 · documents and meetings: functions.

create function app.gov_manager(p_org uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.is_active() and p_org = any (app.permission_org_ids('governance.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
end $$;
revoke all on function app.gov_manager(uuid) from public;

create function app.gov_file_name(p_name text) returns text
language sql immutable set search_path = '' as $$
  select left(coalesce(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[^A-Za-z0-9._-]+', '-', 'g'), '-.'), ''), 'fichier'), 120)
$$;
revoke all on function app.gov_file_name(text) from public;

-- ---------------------------------------------------------------------------
-- Documents

create function public.gov_doc_create(p_organization_id uuid, p_branch_id uuid, p_kind text, p_title text, p_description text, p_access_level text,
  p_effective_on date, p_review_on date, p_expires_on date, p_owner_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_year text := to_char(current_date, 'YYYY'); v_seq integer;
begin
  perform app.gov_manager(p_organization_id);
  if p_branch_id is not null and not exists (select 1 from public.branches b where b.id = p_branch_id and b.organization_id = p_organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_expires_on is not null and p_effective_on is not null and p_expires_on < p_effective_on then raise exception 'invalid dates' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gov_doc:' || p_organization_id::text, 0));
  select coalesce(max(substr(d.reference, 10)::integer), 0) + 1 into v_seq from public.gov_documents d
  where d.organization_id = p_organization_id and d.reference like 'DOC-' || v_year || '-%';
  perform app.gov_flow(true);
  insert into public.gov_documents (organization_id, branch_id, reference, kind, title, description, access_level, effective_on, review_on, expires_on, owner_name)
  values (p_organization_id, p_branch_id, 'DOC-' || v_year || '-' || lpad(v_seq::text, 4, '0'), p_kind, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''),
          coalesce(p_access_level, 'leaders'), p_effective_on, p_review_on, p_expires_on, nullif(btrim(coalesce(p_owner_name, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

create function public.gov_doc_update(p_document uuid, p_title text, p_description text, p_access_level text, p_effective_on date, p_review_on date,
  p_expires_on date, p_owner_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.gov_documents;
begin
  select * into d from public.gov_documents where id = p_document for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(d.organization_id);
  if d.status = 'archived' then raise exception 'archived' using errcode = 'P0001'; end if;
  if p_expires_on is not null and p_effective_on is not null and p_expires_on < p_effective_on then raise exception 'invalid dates' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  update public.gov_documents set title = btrim(p_title), description = nullif(btrim(coalesce(p_description, '')), ''), access_level = p_access_level,
    effective_on = p_effective_on, review_on = p_review_on, expires_on = p_expires_on, owner_name = nullif(btrim(coalesce(p_owner_name, '')), '')
  where id = d.id;
end $$;

-- The people named on a restricted document (replaces the list).
create function public.gov_doc_readers_set(p_document uuid, p_profiles uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.gov_documents;
begin
  select * into d from public.gov_documents where id = p_document;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(d.organization_id);
  if exists (select 1 from unnest(coalesce(p_profiles, '{}')) x(p)
             where not exists (select 1 from public.role_assignments ra where ra.profile_id = x.p and ra.organization_id = d.organization_id and ra.revoked_at is null)) then
    raise exception 'unknown person' using errcode = '22023';
  end if;
  perform app.gov_flow(true);
  delete from public.gov_document_readers where document_id = d.id and not (profile_id = any (coalesce(p_profiles, '{}')));
  insert into public.gov_document_readers (document_id, organization_id, profile_id)
  select d.id, d.organization_id, x.p from unnest(coalesce(p_profiles, '{}')) x(p) on conflict do nothing;
end $$;

-- A new draft version: text, a file, or both. Returns the path where the file must be put (or null).
create function public.gov_doc_add_version(p_document uuid, p_note text, p_body text, p_file_name text, p_mime_type text, p_size integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.gov_documents; v_id uuid := gen_random_uuid(); v_path text; v_next integer;
begin
  select * into d from public.gov_documents where id = p_document for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(d.organization_id);
  if d.status = 'archived' then raise exception 'archived' using errcode = 'P0001'; end if;
  if exists (select 1 from public.gov_document_versions v where v.document_id = d.id and v.status = 'draft') then
    raise exception 'a draft version already waits' using errcode = 'P0001';
  end if;
  if nullif(btrim(coalesce(p_body, '')), '') is null and p_file_name is null then raise exception 'text or file required' using errcode = '22023'; end if;
  select coalesce(max(v.version), 0) + 1 into v_next from public.gov_document_versions v where v.document_id = d.id;
  if p_file_name is not null then v_path := d.organization_id || '/' || d.id || '/' || v_id || '/' || app.gov_file_name(p_file_name); end if;
  perform app.gov_flow(true);
  insert into public.gov_document_versions (id, organization_id, document_id, version, note, body, storage_path, file_name, mime_type, size_bytes, author_profile_id, author_name)
  values (v_id, d.organization_id, d.id, v_next, nullif(btrim(coalesce(p_note, '')), ''), nullif(btrim(coalesce(p_body, '')), ''), v_path,
          case when p_file_name is null then null else left(p_file_name, 200) end, p_mime_type, p_size, (select auth.uid()), app.my_name());
  return jsonb_build_object('id', v_id, 'version', v_next, 'storage_path', v_path);
end $$;

-- A draft version is thrown away (its file is removed by the app first).
create function public.gov_doc_drop_draft(p_version uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.gov_document_versions;
begin
  select * into v from public.gov_document_versions where id = p_version for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(v.organization_id);
  if v.status <> 'draft' then raise exception 'an approved version is kept' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  delete from public.gov_document_versions where id = v.id;
end $$;

-- Approval by someone other than the version's author: it becomes the document's current text.
create function public.gov_doc_approve(p_version uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.gov_document_versions; d public.gov_documents;
begin
  select * into v from public.gov_document_versions where id = p_version for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into d from public.gov_documents where id = v.document_id for update;
  if not (app.is_active() and d.organization_id = any (app.permission_org_ids('governance.approve')) and app.gov_doc_readable(d.id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v.author_profile_id = (select auth.uid()) then raise exception 'nobody approves their own version' using errcode = '42501'; end if;
  if v.status <> 'draft' or d.status = 'archived' then raise exception 'not a draft' using errcode = 'P0001'; end if;
  if v.storage_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'governance-documents' and o.name = v.storage_path) then
    raise exception 'the file was not put' using errcode = 'P0001';
  end if;
  perform app.gov_flow(true);
  update public.gov_document_versions set status = 'superseded' where document_id = d.id and status = 'approved';
  update public.gov_document_versions set status = 'approved', approved_at = now(), approved_by_name = app.my_name() where id = v.id;
  update public.gov_documents set status = 'approved', current_version = v.version where id = d.id;
end $$;

create function public.gov_doc_archive(p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.gov_documents;
begin
  select * into d from public.gov_documents where id = p_document for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(d.organization_id);
  if d.status = 'archived' then raise exception 'archived' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  delete from public.gov_document_versions where document_id = d.id and status = 'draft' and storage_path is null;
  update public.gov_documents set status = 'archived' where id = d.id;
end $$;

-- ---------------------------------------------------------------------------
-- Meetings

create function app.gov_meeting_for_manager(p_meeting uuid) returns public.gov_meetings
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings;
begin
  select * into m from public.gov_meetings where id = p_meeting for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(m.organization_id);
  return m;
end $$;
revoke all on function app.gov_meeting_for_manager(uuid) from public;

create function app.gov_tell_person(p_org uuid, p_person uuid, p_source text, p_fr text, p_en text, p_body_fr text, p_body_en text, p_link text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.persons p where p.id = p_person and p.profile_id is not null) then
    perform app.comm_notice(p_org, p_person, null, null, 'service', p_source, p_fr, p_en, p_body_fr, p_body_en, p_link, false);
  end if;
end $$;
revoke all on function app.gov_tell_person(uuid, uuid, text, text, text, text, text, text) from public;

create function public.gov_meeting_save(p_meeting uuid, p_organization_id uuid, p_branch_id uuid, p_body text, p_title text, p_starts_at timestamptz,
  p_ends_at timestamptz, p_location text, p_online_link text, p_confidential boolean, p_quorum integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings; v_id uuid;
begin
  perform app.gov_manager(p_organization_id);
  if p_branch_id is not null and not exists (select 1 from public.branches b where b.id = p_branch_id and b.organization_id = p_organization_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app.gov_flow(true);
  if p_meeting is null then
    insert into public.gov_meetings (organization_id, branch_id, body, title, starts_at, ends_at, location, online_link, confidential, quorum, organiser_name)
    values (p_organization_id, p_branch_id, p_body, btrim(p_title), p_starts_at, p_ends_at, nullif(btrim(coalesce(p_location, '')), ''),
            nullif(btrim(coalesce(p_online_link, '')), ''), coalesce(p_confidential, false), p_quorum, app.my_name())
    returning id into v_id;
    return v_id;
  end if;
  m := app.gov_meeting_for_manager(p_meeting);
  if m.organization_id <> p_organization_id then raise exception 'not allowed' using errcode = '42501'; end if;
  if m.status <> 'planned' then raise exception 'meeting already held or cancelled' using errcode = 'P0001'; end if;
  update public.gov_meetings set branch_id = p_branch_id, body = p_body, title = btrim(p_title), starts_at = p_starts_at, ends_at = p_ends_at,
    location = nullif(btrim(coalesce(p_location, '')), ''), online_link = nullif(btrim(coalesce(p_online_link, '')), ''),
    confidential = coalesce(p_confidential, false), quorum = p_quorum
  where id = m.id;
  return m.id;
end $$;

create function public.gov_meeting_invite(p_meeting uuid, p_person uuid, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings; v_id uuid;
begin
  m := app.gov_meeting_for_manager(p_meeting);
  if m.status <> 'planned' then raise exception 'meeting already held or cancelled' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.persons p where p.id = p_person and p.organization_id = m.organization_id and p.archived_at is null) then
    raise exception 'unknown person' using errcode = '22023';
  end if;
  perform app.gov_flow(true);
  insert into public.gov_meeting_invitees (organization_id, meeting_id, person_id, role) values (m.organization_id, m.id, p_person, coalesce(p_role, 'member'))
  on conflict (meeting_id, person_id) do update set role = excluded.role
  returning id into v_id;
  perform app.gov_tell_person(m.organization_id, p_person, 'meeting', 'Invitation : ' || m.title, 'Invitation: ' || m.title,
    'Vous êtes invité(e) à cette réunion. Ouvrez « Mes réunions » pour l’ordre du jour et pour répondre.',
    'You are invited to this meeting. Open “My meetings” for the agenda and to answer.', '/me/meetings');
  return v_id;
end $$;

create function public.gov_meeting_uninvite(p_invitee uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.gov_meeting_invitees; m public.gov_meetings;
begin
  select * into i from public.gov_meeting_invitees where id = p_invitee;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  m := app.gov_meeting_for_manager(i.meeting_id);
  if m.status <> 'planned' then raise exception 'meeting already held or cancelled' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  delete from public.gov_meeting_invitees where id = i.id;
end $$;

-- The invitee answers for themself.
create function public.gov_meeting_answer(p_meeting uuid, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.gov_meeting_invitees; m public.gov_meetings;
begin
  if p_answer not in ('accepted', 'declined') then raise exception 'invalid answer' using errcode = '22023'; end if;
  select * into i from public.gov_meeting_invitees where meeting_id = p_meeting and person_id = any (app.my_person_ids()) for update;
  if not found or not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into m from public.gov_meetings where id = p_meeting;
  if m.status <> 'planned' then raise exception 'meeting already held or cancelled' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  update public.gov_meeting_invitees set answer = p_answer, updated_at = now() where id = i.id;
end $$;

create function public.gov_agenda_add(p_meeting uuid, p_title text, p_presenter text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings; v_id uuid;
begin
  m := app.gov_meeting_for_manager(p_meeting);
  if m.status = 'cancelled' or m.minutes_status = 'approved' then raise exception 'closed' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  insert into public.gov_agenda_items (organization_id, meeting_id, position, title, presenter)
  values (m.organization_id, m.id, coalesce((select max(a.position) from public.gov_agenda_items a where a.meeting_id = m.id), 0) + 10, btrim(p_title),
          nullif(btrim(coalesce(p_presenter, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

create function public.gov_agenda_remove(p_item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.gov_agenda_items; m public.gov_meetings;
begin
  select * into a from public.gov_agenda_items where id = p_item;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  m := app.gov_meeting_for_manager(a.meeting_id);
  if m.status <> 'planned' then raise exception 'meeting already held or cancelled' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  delete from public.gov_agenda_items where id = a.id;
end $$;

create function public.gov_agenda_note(p_item uuid, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.gov_agenda_items; m public.gov_meetings;
begin
  select * into a from public.gov_agenda_items where id = p_item;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  m := app.gov_meeting_for_manager(a.meeting_id);
  if m.minutes_status = 'approved' or m.status = 'cancelled' then raise exception 'closed' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  update public.gov_agenda_items set notes = nullif(btrim(coalesce(p_notes, '')), '') where id = a.id;
end $$;

create function public.gov_meeting_attendance(p_invitee uuid, p_attendance text) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.gov_meeting_invitees; m public.gov_meetings;
begin
  if p_attendance not in ('present', 'absent', 'excused') then raise exception 'invalid' using errcode = '22023'; end if;
  select * into i from public.gov_meeting_invitees where id = p_invitee;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  m := app.gov_meeting_for_manager(i.meeting_id);
  if m.status = 'cancelled' or m.minutes_status = 'approved' or m.starts_at > now() + interval '1 hour' then raise exception 'not now' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  update public.gov_meeting_invitees set attendance = p_attendance, updated_at = now() where id = i.id;
end $$;

-- Marks the meeting held, or cancels it with a reason (invitees are told).
create function public.gov_meeting_close(p_meeting uuid, p_status text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings; i record;
begin
  m := app.gov_meeting_for_manager(p_meeting);
  if m.status <> 'planned' then raise exception 'meeting already held or cancelled' using errcode = 'P0001'; end if;
  if p_status = 'held' then
    if m.starts_at > now() + interval '1 hour' then raise exception 'not started' using errcode = 'P0001'; end if;
    perform app.gov_flow(true);
    update public.gov_meetings set status = 'held' where id = m.id;
  elsif p_status = 'cancelled' then
    if nullif(btrim(coalesce(p_reason, '')), '') is null then raise exception 'reason required' using errcode = '22023'; end if;
    perform app.gov_flow(true);
    update public.gov_meetings set status = 'cancelled', cancel_reason = btrim(p_reason) where id = m.id;
    for i in select person_id from public.gov_meeting_invitees where meeting_id = m.id loop
      perform app.gov_tell_person(m.organization_id, i.person_id, 'meeting', 'Réunion annulée : ' || m.title, 'Meeting cancelled: ' || m.title,
        btrim(p_reason), btrim(p_reason), '/me/meetings');
    end loop;
  else
    raise exception 'invalid' using errcode = '22023';
  end if;
end $$;

create function public.gov_minutes_save(p_meeting uuid, p_minutes text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings;
begin
  m := app.gov_meeting_for_manager(p_meeting);
  if m.status <> 'held' then raise exception 'meeting not held' using errcode = 'P0001'; end if;
  if m.minutes_status = 'approved' then raise exception 'minutes approved' using errcode = 'P0001'; end if;
  if nullif(btrim(coalesce(p_minutes, '')), '') is null then raise exception 'minutes required' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  update public.gov_meetings set minutes = btrim(p_minutes), minutes_status = 'draft', minutes_by = (select auth.uid()), minutes_by_name = app.my_name() where id = m.id;
end $$;

-- Approval of the minutes by someone other than their writer: minutes and resolutions are then fixed.
create function public.gov_minutes_approve(p_meeting uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings; i record;
begin
  select * into m from public.gov_meetings where id = p_meeting for update;
  if not found or not (app.is_active() and m.organization_id = any (app.permission_org_ids('governance.approve')) and app.gov_meeting_readable(m.id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if m.minutes_by = (select auth.uid()) then raise exception 'nobody approves minutes they wrote' using errcode = '42501'; end if;
  if m.minutes_status <> 'draft' then raise exception 'no minutes to approve' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  update public.gov_meetings set minutes_status = 'approved', minutes_approved_at = now(), minutes_approved_by_name = app.my_name() where id = m.id;
  for i in select person_id from public.gov_meeting_invitees where meeting_id = m.id loop
    perform app.gov_tell_person(m.organization_id, i.person_id, 'meeting', 'Procès-verbal approuvé : ' || m.title, 'Minutes approved: ' || m.title,
      'Le procès-verbal de la réunion est disponible dans « Mes réunions ».', 'The minutes of the meeting are available in “My meetings”.', '/me/meetings');
  end loop;
end $$;

create function public.gov_resolution_add(p_meeting uuid, p_title text, p_text text, p_for integer, p_against integer, p_abstain integer, p_outcome text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings; v_id uuid; v_year text; v_seq integer;
begin
  m := app.gov_meeting_for_manager(p_meeting);
  if m.status <> 'held' or m.minutes_status = 'approved' then raise exception 'not now' using errcode = 'P0001'; end if;
  v_year := to_char(m.starts_at, 'YYYY');
  perform pg_advisory_xact_lock(hashtextextended('gov_res:' || m.organization_id::text, 0));
  select coalesce(max(substr(r.number, 10)::integer), 0) + 1 into v_seq from public.gov_resolutions r
  where r.organization_id = m.organization_id and r.number like 'RES-' || v_year || '-%';
  if v_seq > 999 then raise exception 'too many' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  insert into public.gov_resolutions (organization_id, meeting_id, number, title, text, votes_for, votes_against, votes_abstain, outcome, recorded_by_name)
  values (m.organization_id, m.id, 'RES-' || v_year || '-' || lpad(v_seq::text, 3, '0'), btrim(p_title), btrim(p_text), p_for, p_against, p_abstain, p_outcome, app.my_name())
  returning id into v_id;
  return v_id;
end $$;

create function public.gov_resolution_remove(p_resolution uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gov_resolutions;
begin
  select * into r from public.gov_resolutions where id = p_resolution;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_meeting_for_manager(r.meeting_id);
  if exists (select 1 from public.gov_actions a where a.resolution_id = r.id) then raise exception 'actions depend on it' using errcode = 'P0001'; end if;
  perform app.gov_flow(true);
  delete from public.gov_resolutions where id = r.id;
end $$;

create function public.gov_action_add(p_meeting uuid, p_resolution uuid, p_title text, p_person uuid, p_due_on date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m public.gov_meetings; v_id uuid;
begin
  m := app.gov_meeting_for_manager(p_meeting);
  if m.status = 'cancelled' then raise exception 'cancelled' using errcode = 'P0001'; end if;
  if p_resolution is not null and not exists (select 1 from public.gov_resolutions r where r.id = p_resolution and r.meeting_id = m.id) then
    raise exception 'unknown resolution' using errcode = '22023';
  end if;
  if p_person is not null and not exists (select 1 from public.persons p where p.id = p_person and p.organization_id = m.organization_id and p.archived_at is null) then
    raise exception 'unknown person' using errcode = '22023';
  end if;
  perform app.gov_flow(true);
  insert into public.gov_actions (organization_id, meeting_id, resolution_id, title, person_id, due_on)
  values (m.organization_id, m.id, p_resolution, btrim(p_title), p_person, p_due_on) returning id into v_id;
  if p_person is not null then
    perform app.gov_tell_person(m.organization_id, p_person, 'meeting', 'Action confiée : ' || btrim(p_title), 'Action assigned: ' || btrim(p_title),
      'Suite à la réunion « ' || m.title || ' ».' || coalesce(' Échéance : ' || to_char(p_due_on, 'DD/MM/YYYY') || '.', ''),
      'Following the meeting “' || m.title || '”.' || coalesce(' Due: ' || to_char(p_due_on, 'YYYY-MM-DD') || '.', ''), '/me/meetings');
  end if;
  return v_id;
end $$;

-- Closes an action: by a governance manager, or by the person it was given to.
create function public.gov_action_update(p_action uuid, p_status text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.gov_actions;
begin
  if p_status not in ('done', 'cancelled', 'open') then raise exception 'invalid' using errcode = '22023'; end if;
  select * into a from public.gov_actions where id = p_action for update;
  if not found or not coalesce(app.is_active() and (a.organization_id = any (app.permission_org_ids('governance.manage'))
                                                     or (a.person_id = any (app.my_person_ids()) and p_status = 'done')), false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app.gov_flow(true);
  update public.gov_actions set status = p_status, done_note = nullif(btrim(coalesce(p_note, '')), ''),
    done_at = case when p_status = 'open' then null else now() end, done_by_name = case when p_status = 'open' then null else app.my_name() end,
    updated_at = now()
  where id = a.id;
end $$;

-- An invitee's meetings, agenda, minutes once approved, resolutions, and the actions given to them.
create function public.gov_my_meetings(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'meetings', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'title', m.title, 'body', m.body, 'starts_at', m.starts_at, 'ends_at', m.ends_at, 'location', m.location, 'online_link', m.online_link,
        'status', m.status, 'cancel_reason', m.cancel_reason, 'role', i.role, 'answer', i.answer, 'attendance', i.attendance,
        'agenda', (select coalesce(jsonb_agg(jsonb_build_object('title', a.title, 'presenter', a.presenter) order by a.position), '[]'::jsonb) from public.gov_agenda_items a where a.meeting_id = m.id),
        'minutes', case when m.minutes_status = 'approved' then m.minutes end,
        'minutes_approved_at', m.minutes_approved_at,
        'resolutions', case when m.minutes_status = 'approved' then (select coalesce(jsonb_agg(jsonb_build_object('number', r.number, 'title', r.title, 'text', r.text, 'outcome', r.outcome) order by r.number), '[]'::jsonb)
                                                                    from public.gov_resolutions r where r.meeting_id = m.id) else '[]'::jsonb end)
        order by m.starts_at desc), '[]'::jsonb)
      from public.gov_meeting_invitees i join public.gov_meetings m on m.id = i.meeting_id
      where app.is_active() and m.organization_id = p_organization_id and i.person_id = any (app.my_person_ids()) and m.starts_at > now() - interval '400 days'),
    'actions', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'due_on', a.due_on, 'status', a.status, 'meeting', m.title) order by a.due_on nulls last), '[]'::jsonb)
      from public.gov_actions a join public.gov_meetings m on m.id = a.meeting_id
      where app.is_active() and a.organization_id = p_organization_id and a.person_id = any (app.my_person_ids()) and (a.status = 'open' or a.done_at > now() - interval '60 days'))
  )
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.gov_doc_create(uuid, uuid, text, text, text, text, date, date, date, text)',
    'public.gov_doc_update(uuid, text, text, text, date, date, date, text)',
    'public.gov_doc_readers_set(uuid, uuid[])',
    'public.gov_doc_add_version(uuid, text, text, text, text, integer)',
    'public.gov_doc_drop_draft(uuid)', 'public.gov_doc_approve(uuid)', 'public.gov_doc_archive(uuid)',
    'public.gov_meeting_save(uuid, uuid, uuid, text, text, timestamptz, timestamptz, text, text, boolean, integer)',
    'public.gov_meeting_invite(uuid, uuid, text)', 'public.gov_meeting_uninvite(uuid)', 'public.gov_meeting_answer(uuid, text)',
    'public.gov_agenda_add(uuid, text, text)', 'public.gov_agenda_remove(uuid)', 'public.gov_agenda_note(uuid, text)',
    'public.gov_meeting_attendance(uuid, text)', 'public.gov_meeting_close(uuid, text, text)',
    'public.gov_minutes_save(uuid, text)', 'public.gov_minutes_approve(uuid)',
    'public.gov_resolution_add(uuid, text, text, integer, integer, integer, text)', 'public.gov_resolution_remove(uuid)',
    'public.gov_action_add(uuid, uuid, text, uuid, date)', 'public.gov_action_update(uuid, text, text)',
    'public.gov_my_meetings(uuid)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
