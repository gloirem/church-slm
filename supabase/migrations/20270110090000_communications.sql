-- ===========================================================================
-- Division 09 · Communications & Engagement — tables, rules, policies.
-- Owner's decisions (21 Dec 2026): in-app and e-mail now (SMS and WhatsApp
-- prepared, switched off); Resend for e-mail, key kept in Vault by the owner;
-- church-wide and branch-wide messages are approved by someone other than the
-- author; e-mail only after the person opts in, per topic.
-- ===========================================================================

-- Settings, one row per church. E-mail stays off until a sender address and
-- the public address of the site (for links) are set.
create table public.comm_settings (
  organization_id  uuid primary key references public.organizations (id),
  sender_name      text not null check (char_length(btrim(sender_name)) between 2 and 80),
  from_email       text check (from_email is null or (char_length(from_email) <= 200 and from_email = lower(btrim(from_email))
                                                      and from_email ~ '^[^@[:space:]<>"]+@[a-z0-9.-]+\.[a-z]{2,}$')),
  reply_to         text check (reply_to is null or (char_length(reply_to) <= 200 and reply_to = lower(btrim(reply_to))
                                                    and reply_to ~ '^[^@[:space:]<>"]+@[a-z0-9.-]+\.[a-z]{2,}$')),
  site_url         text check (site_url is null or site_url ~ '^https://[a-z0-9.-]+(:[0-9]{2,5})?$'),
  email_enabled    boolean not null default false,
  daily_email_cap  integer not null default 100 check (daily_email_cap between 1 and 100000),
  policy_version   text not null default 'v1' check (policy_version ~ '^[A-Za-z0-9._-]{1,20}$'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  check (not email_enabled or (from_email is not null and site_url is not null))
);

-- Consent register: append-only; the latest row per recipient, topic and
-- channel is the current choice. A recipient is a person of the church, or a
-- login without a person record (an external Academy student or instructor).
create table public.comm_consents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  person_id        uuid,
  profile_id       uuid references public.profiles (id),
  topic            text not null check (topic in ('announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving')),
  channel          text not null check (channel in ('email', 'sms', 'whatsapp')),
  status           text not null check (status in ('granted', 'withdrawn')),
  captured_via     text not null check (captured_via in ('self_service', 'paper_form', 'verbal', 'email_link')),
  policy_version   text not null,
  recorded_by_name text,
  recorded_at      timestamptz not null default clock_timestamp(),
  check (person_id is not null or profile_id is not null),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index comm_consents_person_idx on public.comm_consents (person_id, topic, channel, recorded_at desc) where person_id is not null;
create index comm_consents_profile_idx on public.comm_consents (organization_id, profile_id, topic, channel, recorded_at desc) where profile_id is not null;
create index comm_consents_org_idx on public.comm_consents (organization_id, recorded_at desc);

create table public.comm_templates (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  name             text not null check (char_length(btrim(name)) between 2 and 80),
  topic            text not null check (topic in ('announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving')),
  subject          text not null check (char_length(btrim(subject)) between 2 and 160),
  body             text not null check (char_length(btrim(body)) between 2 and 8000),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, name)
);

-- A message to a group of people. Drafts belong to their author; everything
-- after the draft goes through the flow functions.
create table public.comm_messages (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  audience         text not null check (audience in ('church', 'branch', 'ministry', 'group', 'class', 'people')),
  branch_id        uuid,
  ministry_id      uuid,
  group_id         uuid,
  class_id         uuid,
  person_types     text[] not null default array['member', 'staff']
                   check (cardinality(person_types) >= 1 and person_types <@ array['member', 'visitor', 'student', 'staff', 'contact']),
  topic            text not null check (topic in ('announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving')),
  subject          text not null check (char_length(btrim(subject)) between 2 and 160),
  body             text not null check (char_length(btrim(body)) between 2 and 8000),
  channels         text[] not null check (cardinality(channels) between 1 and 2 and channels <@ array['in_app', 'email']),
  status           text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned', 'sent', 'cancelled')),
  needs_approval   boolean not null default false,
  scheduled_for    timestamptz,
  author_name      text,
  submitted_at     timestamptz,
  decided_by_name  text,
  decided_at       timestamptz,
  return_reason    text check (return_reason is null or char_length(return_reason) <= 500),
  sent_at          timestamptz,
  recipients       integer check (recipients >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (organization_id, group_id) references public.small_groups (organization_id, id),
  foreign key (organization_id, class_id) references public.academy_classes (organization_id, id),
  check ((audience = 'branch') = (branch_id is not null)),
  check ((audience = 'ministry') = (ministry_id is not null)),
  check ((audience = 'group') = (group_id is not null)),
  check ((audience = 'class') = (class_id is not null)),
  check ((status = 'sent') = (sent_at is not null)),
  check (status <> 'returned' or return_reason is not null)
);
create index comm_messages_org_idx on public.comm_messages (organization_id, created_at desc);
create index comm_messages_due_idx on public.comm_messages (scheduled_for) where status = 'approved';

create table public.comm_message_people (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  message_id       uuid not null,
  person_id        uuid not null,
  unique (message_id, person_id),
  foreign key (organization_id, message_id) references public.comm_messages (organization_id, id) on delete cascade,
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);

-- Outbox: one row per recipient and channel. Addresses are read at sending
-- time from the person or student record, except for invitations, whose
-- address and text are wiped once the e-mail has gone (or failed).
create table public.comm_deliveries (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  message_id       uuid,
  kind             text not null check (kind in ('message', 'notice', 'invitation')),
  channel          text not null check (channel in ('in_app', 'email', 'sms', 'whatsapp')),
  topic            text check (topic in ('announcements', 'events', 'ministries', 'groups', 'reading', 'academy', 'service', 'giving')),
  person_id        uuid,
  profile_id       uuid references public.profiles (id),
  student_id       uuid,
  to_email         text,
  recipient_name   text,
  subject          text check (subject is null or char_length(subject) <= 200),
  body             text check (body is null or char_length(body) <= 8000),
  link             text check (link is null or link ~ '^(/|https://)'),
  status           text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  skip_reason      text check (skip_reason in ('no_consent', 'no_address', 'no_login', 'cap', 'provider_off', 'cancelled')),
  attempts         integer not null default 0 check (attempts between 0 and 10),
  next_attempt_at  timestamptz not null default now(),
  request_id       bigint,
  provider_ref     text,
  last_error       text check (last_error is null or char_length(last_error) <= 300),
  unsubscribe_hash text unique check (unsubscribe_hash is null or unsubscribe_hash ~ '^[0-9a-f]{64}$'),
  created_at       timestamptz not null default now(),
  sent_at          timestamptz,
  foreign key (organization_id, message_id) references public.comm_messages (organization_id, id) on delete cascade,
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, student_id) references public.academy_students (organization_id, id),
  check ((status = 'skipped') = (skip_reason is not null)),
  check (kind <> 'invitation' or (channel = 'email' and (to_email is not null or status in ('sent', 'failed', 'skipped')))),
  check (kind = 'invitation' or person_id is not null or profile_id is not null or student_id is not null)
);
create index comm_deliveries_due_idx on public.comm_deliveries (next_attempt_at) where status = 'queued';
create index comm_deliveries_sending_idx on public.comm_deliveries (request_id) where status = 'sending';
create index comm_deliveries_message_idx on public.comm_deliveries (message_id);
create index comm_deliveries_org_idx on public.comm_deliveries (organization_id, created_at desc);

-- In-app inbox of a login.
create table public.notifications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  profile_id       uuid not null references public.profiles (id),
  topic            text not null,
  title            text not null check (char_length(btrim(title)) between 1 and 200),
  body             text check (body is null or char_length(body) <= 8000),
  link             text check (link is null or link ~ '^/[A-Za-z0-9/_?=&.%-]*$'),
  message_id       uuid,
  source_kind      text not null check (source_kind ~ '^[a-z_]{2,40}$'),
  read_at          timestamptz,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, message_id) references public.comm_messages (organization_id, id) on delete set null (message_id)
);
create index notifications_profile_idx on public.notifications (profile_id, created_at desc);
create index notifications_unread_idx on public.notifications (profile_id) where read_at is null;

alter table public.comm_settings enable row level security;
alter table public.comm_consents enable row level security;
alter table public.comm_templates enable row level security;
alter table public.comm_messages enable row level security;
alter table public.comm_message_people enable row level security;
alter table public.comm_deliveries enable row level security;
alter table public.notifications enable row level security;

grant all on public.comm_settings, public.comm_consents, public.comm_templates, public.comm_messages, public.comm_message_people,
  public.comm_deliveries, public.notifications to service_role;
grant select on public.comm_settings, public.comm_consents, public.comm_templates, public.comm_messages, public.comm_message_people,
  public.comm_deliveries, public.notifications to authenticated;
grant insert, update on public.comm_templates to authenticated;

-- Stamps, tenant lock, audit, append-only, flow guard -------------------------
create trigger comm_settings_lock_tenant before update on public.comm_settings for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.comm_settings for each row execute function app.stamp();
create trigger comm_templates_lock_tenant before update on public.comm_templates for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.comm_templates for each row execute function app.stamp();
create trigger comm_messages_lock_tenant before update on public.comm_messages for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.comm_messages for each row execute function app.stamp();
create trigger comm_deliveries_lock_tenant before update on public.comm_deliveries for each row execute function app.lock_tenant_key();
create trigger notifications_lock_tenant before update on public.notifications for each row execute function app.lock_tenant_key();
create trigger comm_consents_lock_tenant before update on public.comm_consents for each row execute function app.lock_tenant_key();
create trigger comm_message_people_lock_tenant before update on public.comm_message_people for each row execute function app.lock_tenant_key();
create trigger audit after insert or update or delete on public.comm_settings for each row execute function app.audit();
create trigger audit after insert or update or delete on public.comm_templates for each row execute function app.audit();
create trigger audit after insert or update or delete on public.comm_messages for each row execute function app.audit('body');
create trigger audit after insert on public.comm_consents for each row execute function app.audit();
create trigger comm_consents_append_only before update or delete on public.comm_consents for each row execute function app.append_only();

create function app.comm_flow_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.comm_flow', true), '') <> 'on' then
    raise exception 'this record changes through its own actions' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger comm_settings_guard before insert or update or delete on public.comm_settings for each row execute function app.comm_flow_guard();
create trigger comm_consents_guard before insert on public.comm_consents for each row execute function app.comm_flow_guard();
create trigger comm_messages_guard before insert or update or delete on public.comm_messages for each row execute function app.comm_flow_guard();
create trigger comm_message_people_guard before insert or update or delete on public.comm_message_people for each row execute function app.comm_flow_guard();
create trigger comm_deliveries_guard before insert or update or delete on public.comm_deliveries for each row execute function app.comm_flow_guard();
create trigger notifications_guard before insert or update or delete on public.notifications for each row execute function app.comm_flow_guard();
revoke all on function app.comm_flow_guard() from public;

create function app.comm_flow(p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform set_config('app.comm_flow', case when p_on then 'on' else 'off' end, true);
end $$;
revoke all on function app.comm_flow(boolean) from public;

-- Scope helpers --------------------------------------------------------------
create function app.comm_view_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(select unnest(app.permission_org_ids('comms.view')) union select unnest(app.permission_org_ids('comms.approve'))
               union select unnest(app.permission_org_ids('comms.manage')))
$$;
create function app.comm_view_branch_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(select unnest(app.branch_ids('comms.view')) union select unnest(app.branch_ids('comms.approve'))
               union select unnest(app.branch_ids('comms.send')))
$$;
-- May the caller address this audience? Leaders reach their own ministry,
-- small group or class; comms.send covers the rest within its scope.
create function app.comm_can_address(p_org uuid, p_audience text, p_branch uuid, p_ministry uuid, p_group uuid, p_class uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and p_org = any (app.org_ids()) and case p_audience
    when 'church' then p_org = any (app.permission_org_ids('comms.send'))
    when 'branch' then p_branch = any (app.branch_ids('comms.send'))
    when 'people' then p_org = any (app.permission_org_ids('comms.send')) or cardinality(app.branch_ids('comms.send')) > 0
    when 'ministry' then p_ministry = any (app.ministry_lead_ids()) or p_org = any (app.permission_org_ids('comms.send'))
    when 'group' then p_group = any (app.led_group_ids())
                      or exists (select 1 from public.small_groups g where g.id = p_group and g.branch_id = any (app.branch_ids('comms.send')))
    when 'class' then p_class = any (app.academy_taught_class_ids()) or p_class = any (app.academy_class_manage_ids())
                      or exists (select 1 from public.academy_classes c where c.id = p_class and c.branch_id = any (app.branch_ids('comms.send')))
    else false end
$$;
create function app.comm_can_approve(p_org uuid, p_audience text, p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and (p_org = any (app.permission_org_ids('comms.approve'))
         or (p_audience = 'branch' and p_branch = any (app.branch_ids('comms.approve'))))
$$;
revoke all on function app.comm_view_org_ids(), app.comm_view_branch_ids(), app.comm_can_address(uuid, text, uuid, uuid, uuid, uuid), app.comm_can_approve(uuid, text, uuid) from public;
grant execute on function app.comm_view_org_ids(), app.comm_view_branch_ids(), app.comm_can_address(uuid, text, uuid, uuid, uuid, uuid), app.comm_can_approve(uuid, text, uuid) to authenticated;

-- Policies -------------------------------------------------------------------
create policy comm_settings_select on public.comm_settings for select to authenticated
  using (organization_id = any ((select app.comm_view_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('comms.send'))::uuid[]));
create policy comm_consents_select on public.comm_consents for select to authenticated
  using (profile_id = (select auth.uid()) or person_id = any ((select app.my_person_ids())::uuid[])
         or organization_id = any ((select app.permission_org_ids('comms.manage'))::uuid[])
         or exists (select 1 from public.persons p where p.id = person_id and p.primary_branch_id = any ((select app.branch_ids('comms.manage'))::uuid[])));
create policy comm_templates_select on public.comm_templates for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and ((select app.is_active())
         and (organization_id = any ((select app.comm_view_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('comms.send'))::uuid[])
              or cardinality((select app.comm_view_branch_ids())::uuid[]) > 0 or cardinality((select app.ministry_lead_ids())::uuid[]) > 0
              or cardinality((select app.led_group_ids())::uuid[]) > 0 or cardinality((select app.academy_taught_class_ids())::uuid[]) > 0)));
create policy comm_templates_insert on public.comm_templates for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('comms.manage'))::uuid[]));
create policy comm_templates_update on public.comm_templates for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('comms.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('comms.manage'))::uuid[]));
create policy comm_messages_select on public.comm_messages for select to authenticated
  using (created_by = (select auth.uid())
         or (status <> 'draft' and (organization_id = any ((select app.comm_view_org_ids())::uuid[])
             or (audience = 'branch' and branch_id = any ((select app.comm_view_branch_ids())::uuid[]))
             or (audience = 'branch' and branch_id = any ((select app.branch_ids('comms.approve'))::uuid[])))));
create policy comm_message_people_select on public.comm_message_people for select to authenticated
  using (exists (select 1 from public.comm_messages m where m.id = message_id));
create policy comm_deliveries_select on public.comm_deliveries for select to authenticated
  using (organization_id = any ((select app.comm_view_org_ids())::uuid[])
         or exists (select 1 from public.comm_messages m where m.id = message_id and m.created_by = (select auth.uid())));
create policy notifications_select on public.notifications for select to authenticated
  using (profile_id = (select auth.uid()));
