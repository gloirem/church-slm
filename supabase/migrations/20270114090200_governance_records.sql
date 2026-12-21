-- Division 12 · Church Intelligence & Governance · 03 · governance documents and meetings.
-- Documents (constitution, statutes, policies, appointments, decisions, minutes,
-- resolutions, correspondence, procedures) keep every version; a version is
-- approved by someone other than its author and is never changed afterwards.
-- Meetings of the board and leadership: invitations, agenda, attendance, minutes
-- approved by someone other than their writer, resolutions with their votes, and
-- assigned actions. Writes go through the functions of 20270114090300.

create table public.gov_documents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid,
  reference        text not null check (reference ~ '^DOC-[0-9]{4}-[0-9]{4}$'),
  kind             text not null check (kind in ('constitution', 'statutes', 'policy', 'appointment', 'board_decision', 'minutes', 'resolution',
                                                 'correspondence', 'procedure', 'other')),
  title            text not null check (char_length(btrim(title)) between 2 and 200),
  description      text check (description is null or char_length(description) <= 2000),
  access_level     text not null default 'leaders' check (access_level in ('members', 'leaders', 'restricted')),
  status           text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  current_version  integer,
  effective_on     date,
  review_on        date,
  expires_on       date,
  owner_name       text check (owner_name is null or char_length(owner_name) <= 120),
  meeting_id       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, reference),
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index gov_documents_org_idx on public.gov_documents (organization_id, kind, status);

create table public.gov_document_versions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  document_id      uuid not null,
  version          integer not null check (version >= 1),
  note             text check (note is null or char_length(note) <= 1000),
  body             text check (body is null or char_length(body) <= 200000),
  storage_path     text unique,
  file_name        text check (file_name is null or char_length(file_name) <= 200),
  mime_type        text check (mime_type is null or mime_type in ('application/pdf', 'image/jpeg', 'image/png',
                                       'application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  size_bytes       integer check (size_bytes is null or size_bytes between 1 and 20971520),
  status           text not null default 'draft' check (status in ('draft', 'approved', 'superseded')),
  author_profile_id uuid,
  author_name      text not null,
  approved_at      timestamptz,
  approved_by_name text,
  created_at       timestamptz not null default now(),
  unique (document_id, version),
  foreign key (organization_id, document_id) references public.gov_documents (organization_id, id),
  check (body is not null or storage_path is not null),
  check ((status = 'draft') = (approved_at is null))
);
create index gov_document_versions_doc_idx on public.gov_document_versions (document_id, version desc);

create table public.gov_document_readers (
  document_id     uuid not null,
  organization_id uuid not null references public.organizations (id),
  profile_id      uuid not null references public.profiles (id),
  created_at      timestamptz not null default now(),
  primary key (document_id, profile_id),
  foreign key (organization_id, document_id) references public.gov_documents (organization_id, id)
);

create table public.gov_meetings (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid,
  body             text not null check (body in ('board', 'council', 'leadership', 'general_assembly', 'committee', 'other')),
  title            text not null check (char_length(btrim(title)) between 2 and 200),
  starts_at        timestamptz not null,
  ends_at          timestamptz,
  location         text check (location is null or char_length(location) <= 200),
  online_link      text check (online_link is null or (online_link ~ '^https://[^[:space:]]+$' and char_length(online_link) <= 500)),
  confidential     boolean not null default false,
  quorum           integer check (quorum is null or quorum between 1 and 500),
  status           text not null default 'planned' check (status in ('planned', 'held', 'cancelled')),
  cancel_reason    text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  minutes          text check (minutes is null or char_length(minutes) <= 100000),
  minutes_status   text not null default 'none' check (minutes_status in ('none', 'draft', 'approved')),
  minutes_by       uuid,
  minutes_by_name  text,
  minutes_approved_at timestamptz,
  minutes_approved_by_name text,
  organiser_name   text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (ends_at is null or ends_at > starts_at),
  check (status <> 'cancelled' or cancel_reason is not null),
  check ((minutes_status = 'approved') = (minutes_approved_at is not null))
);
create index gov_meetings_org_idx on public.gov_meetings (organization_id, starts_at desc);

alter table public.gov_documents add constraint gov_documents_meeting_fk foreign key (organization_id, meeting_id) references public.gov_meetings (organization_id, id);

create table public.gov_meeting_invitees (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  meeting_id       uuid not null,
  person_id        uuid not null,
  role             text not null default 'member' check (role in ('chair', 'secretary', 'member', 'guest')),
  answer           text not null default 'invited' check (answer in ('invited', 'accepted', 'declined')),
  attendance       text check (attendance in ('present', 'absent', 'excused')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (meeting_id, person_id),
  foreign key (organization_id, meeting_id) references public.gov_meetings (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);

create table public.gov_agenda_items (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  meeting_id       uuid not null,
  position         integer not null,
  title            text not null check (char_length(btrim(title)) between 2 and 300),
  presenter        text check (presenter is null or char_length(presenter) <= 120),
  notes            text check (notes is null or char_length(notes) <= 10000),
  created_at       timestamptz not null default now(),
  foreign key (organization_id, meeting_id) references public.gov_meetings (organization_id, id)
);
create index gov_agenda_items_meeting_idx on public.gov_agenda_items (meeting_id, position);

create table public.gov_resolutions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  meeting_id       uuid not null,
  number           text not null check (number ~ '^RES-[0-9]{4}-[0-9]{3}$'),
  title            text not null check (char_length(btrim(title)) between 2 and 300),
  text             text not null check (char_length(btrim(text)) between 2 and 10000),
  votes_for        integer check (votes_for between 0 and 10000),
  votes_against    integer check (votes_against between 0 and 10000),
  votes_abstain    integer check (votes_abstain between 0 and 10000),
  outcome          text not null check (outcome in ('adopted', 'rejected', 'deferred')),
  recorded_by_name text not null,
  created_at       timestamptz not null default now(),
  unique (organization_id, number),
  unique (organization_id, id),
  foreign key (organization_id, meeting_id) references public.gov_meetings (organization_id, id)
);

create table public.gov_actions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  meeting_id       uuid not null,
  resolution_id    uuid,
  title            text not null check (char_length(btrim(title)) between 2 and 300),
  person_id        uuid,
  due_on           date,
  status           text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  done_note        text check (done_note is null or char_length(done_note) <= 2000),
  done_at          timestamptz,
  done_by_name     text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (organization_id, meeting_id) references public.gov_meetings (organization_id, id),
  foreign key (organization_id, resolution_id) references public.gov_resolutions (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check ((status = 'open') = (done_at is null))
);
create index gov_actions_org_idx on public.gov_actions (organization_id, status, due_on);
create index gov_actions_person_idx on public.gov_actions (person_id) where status = 'open';

alter table public.gov_documents enable row level security;
alter table public.gov_document_versions enable row level security;
alter table public.gov_document_readers enable row level security;
alter table public.gov_meetings enable row level security;
alter table public.gov_meeting_invitees enable row level security;
alter table public.gov_agenda_items enable row level security;
alter table public.gov_resolutions enable row level security;
alter table public.gov_actions enable row level security;
grant all on public.gov_documents, public.gov_document_versions, public.gov_document_readers, public.gov_meetings, public.gov_meeting_invitees,
  public.gov_agenda_items, public.gov_resolutions, public.gov_actions to service_role;
grant select on public.gov_documents, public.gov_document_versions, public.gov_document_readers, public.gov_meetings, public.gov_meeting_invitees,
  public.gov_agenda_items, public.gov_resolutions, public.gov_actions to authenticated;

create trigger gov_documents_lock_tenant before update on public.gov_documents for each row execute function app.lock_tenant_key();
create trigger gov_document_versions_lock_tenant before update on public.gov_document_versions for each row execute function app.lock_tenant_key();
create trigger gov_document_readers_lock_tenant before update on public.gov_document_readers for each row execute function app.lock_tenant_key();
create trigger gov_meetings_lock_tenant before update on public.gov_meetings for each row execute function app.lock_tenant_key();
create trigger gov_meeting_invitees_lock_tenant before update on public.gov_meeting_invitees for each row execute function app.lock_tenant_key();
create trigger gov_agenda_items_lock_tenant before update on public.gov_agenda_items for each row execute function app.lock_tenant_key();
create trigger gov_resolutions_lock_tenant before update on public.gov_resolutions for each row execute function app.lock_tenant_key();
create trigger gov_actions_lock_tenant before update on public.gov_actions for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.gov_documents for each row execute function app.stamp();
create trigger zz_stamp before insert or update on public.gov_meetings for each row execute function app.stamp();

create trigger gov_documents_guard before insert or update or delete on public.gov_documents for each row execute function app.gov_flow_guard();
create trigger gov_document_versions_guard before insert or update or delete on public.gov_document_versions for each row execute function app.gov_flow_guard();
create trigger gov_document_readers_guard before insert or update or delete on public.gov_document_readers for each row execute function app.gov_flow_guard();
create trigger gov_meetings_guard before insert or update or delete on public.gov_meetings for each row execute function app.gov_flow_guard();
create trigger gov_meeting_invitees_guard before insert or update or delete on public.gov_meeting_invitees for each row execute function app.gov_flow_guard();
create trigger gov_agenda_items_guard before insert or update or delete on public.gov_agenda_items for each row execute function app.gov_flow_guard();
create trigger gov_resolutions_guard before insert or update or delete on public.gov_resolutions for each row execute function app.gov_flow_guard();
create trigger gov_actions_guard before insert or update or delete on public.gov_actions for each row execute function app.gov_flow_guard();

-- An approved version and an adopted resolution never change, even by the database owner's functions.
create function app.gov_version_frozen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then raise exception 'an approved version is kept' using errcode = '42501'; end if;
    return old;
  end if;
  if old.status <> 'draft' and (new.body is distinct from old.body or new.storage_path is distinct from old.storage_path or new.version <> old.version
      or new.note is distinct from old.note or new.approved_at is distinct from old.approved_at or new.status = 'draft') then
    raise exception 'an approved version is kept as it is' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger gov_document_versions_frozen before update or delete on public.gov_document_versions for each row execute function app.gov_version_frozen();

create function app.gov_resolution_frozen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.gov_meetings m where m.id = old.meeting_id and m.minutes_status = 'approved') then
    raise exception 'resolutions of approved minutes are kept as they are' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger gov_resolutions_frozen before update or delete on public.gov_resolutions for each row execute function app.gov_resolution_frozen();

create trigger audit after insert or update or delete on public.gov_documents for each row execute function app.audit();
create trigger audit after insert or update or delete on public.gov_document_versions for each row execute function app.audit('body');
create trigger audit after insert or update or delete on public.gov_document_readers for each row execute function app.audit();
create trigger audit after insert or update or delete on public.gov_meetings for each row execute function app.audit('minutes');
create trigger audit after insert or update or delete on public.gov_meeting_invitees for each row execute function app.audit();
create trigger audit after insert or update or delete on public.gov_resolutions for each row execute function app.audit('text');
create trigger audit after insert or update or delete on public.gov_actions for each row execute function app.audit('done_note');

-- ---------------------------------------------------------------------------
-- Who reads what
--   managers (governance.manage): everything of their church
--   leaders (governance.view / governance.approve): approved documents at "members" or "leaders" level,
--     drafts too for approvers; meetings that are not confidential
--   named readers: the restricted documents they are named on
--   members with a login: approved documents at "members" level
--   invitees: their meetings, through public.gov_my_meetings

create function app.gov_doc_readable(p_doc uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gov_documents d
    where d.id = p_doc and app.is_active() and (
      d.organization_id = any (app.permission_org_ids('governance.manage'))
      or (d.status = 'approved' and (
            (d.access_level in ('members', 'leaders') and d.organization_id = any (app.permission_org_ids('governance.view') || app.permission_org_ids('governance.approve')))
            or (d.access_level = 'members' and exists (select 1 from public.persons p where p.organization_id = d.organization_id and p.id = any (app.my_person_ids())))
            or exists (select 1 from public.gov_document_readers r where r.document_id = d.id and r.profile_id = (select auth.uid()))))
      or (d.status = 'draft' and d.access_level <> 'restricted' and d.organization_id = any (app.permission_org_ids('governance.approve')))
      or (d.status = 'draft' and d.access_level = 'restricted' and d.organization_id = any (app.permission_org_ids('governance.approve'))
          and exists (select 1 from public.gov_document_readers r where r.document_id = d.id and r.profile_id = (select auth.uid())))))
$$;
revoke all on function app.gov_doc_readable(uuid) from public;
grant execute on function app.gov_doc_readable(uuid) to authenticated;

create function app.gov_version_readable(p_version uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gov_document_versions v join public.gov_documents d on d.id = v.document_id
    where v.id = p_version and app.gov_doc_readable(d.id)
      and (v.status <> 'draft' or d.organization_id = any (app.permission_org_ids('governance.manage') || app.permission_org_ids('governance.approve'))))
$$;
revoke all on function app.gov_version_readable(uuid) from public;
grant execute on function app.gov_version_readable(uuid) to authenticated;

create function app.gov_meeting_readable(p_meeting uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.gov_meetings m
    where m.id = p_meeting and app.is_active() and (
      m.organization_id = any (app.permission_org_ids('governance.manage'))
      or (not m.confidential and m.organization_id = any (app.permission_org_ids('governance.view') || app.permission_org_ids('governance.approve')))
      or exists (select 1 from public.gov_meeting_invitees i where i.meeting_id = m.id and i.person_id = any (app.my_person_ids()))))
$$;
revoke all on function app.gov_meeting_readable(uuid) from public;
grant execute on function app.gov_meeting_readable(uuid) to authenticated;

create policy gov_documents_select on public.gov_documents for select to authenticated using (app.gov_doc_readable(id));
create policy gov_document_versions_select on public.gov_document_versions for select to authenticated using (app.gov_version_readable(id));
create policy gov_document_readers_select on public.gov_document_readers for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('governance.manage'))::uuid[]) or profile_id = (select auth.uid()));
create policy gov_meetings_select on public.gov_meetings for select to authenticated using (app.gov_meeting_readable(id));
create policy gov_meeting_invitees_select on public.gov_meeting_invitees for select to authenticated using (app.gov_meeting_readable(meeting_id));
create policy gov_agenda_items_select on public.gov_agenda_items for select to authenticated using (app.gov_meeting_readable(meeting_id));
create policy gov_resolutions_select on public.gov_resolutions for select to authenticated using (app.gov_meeting_readable(meeting_id));
create policy gov_actions_select on public.gov_actions for select to authenticated
  using (app.gov_meeting_readable(meeting_id) or person_id = any ((select app.my_person_ids())::uuid[]));

-- ---------------------------------------------------------------------------
-- Private file store (owner approval: 21 Dec 2026). Path: <org>/<document>/<version>/<file name>.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('governance-documents', 'governance-documents', false, 20971520,
        array['application/pdf', 'image/jpeg', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function app.gov_file_readable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gov_document_versions v where v.storage_path = p_path and app.gov_version_readable(v.id))
$$;
-- The file of a draft version, put once by the person who created the version, within the hour.
create function app.gov_file_writable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gov_document_versions v
                 where v.storage_path = p_path and v.status = 'draft' and v.author_profile_id = (select auth.uid())
                   and v.created_at > now() - interval '1 hour'
                   and v.organization_id = any (app.permission_org_ids('governance.manage')))
$$;
revoke all on function app.gov_file_readable(text), app.gov_file_writable(text) from public;
grant execute on function app.gov_file_readable(text), app.gov_file_writable(text) to authenticated;

create policy "governance-documents read" on storage.objects for select to authenticated
  using (bucket_id = 'governance-documents' and (select app.gov_file_readable(name)));
create policy "governance-documents put" on storage.objects for insert to authenticated
  with check (bucket_id = 'governance-documents' and (select app.gov_file_writable(name)));
create policy "governance-documents remove" on storage.objects for delete to authenticated
  using (bucket_id = 'governance-documents' and (select app.gov_file_writable(name)));
