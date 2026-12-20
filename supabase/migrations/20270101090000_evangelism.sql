-- EYANO Church OS · Division 14, evangelism and soul winning (core).
-- Strategy and plans with approval, campaigns with approval, team assignments
-- (teams are ministries of Division 06), field activity reports, voluntary Gospel
-- responses with consent, new-believer follow-up, discipleship referral, connecting
-- a person to a local church, campaign reports and funding through finance.
--
-- Safeguards in the schema: no contact detail is required; contact details are kept
-- only with consent to follow-up (and, for a minor, a guardian's consent); nobody is
-- classified as a convert, member or disciple by a field report: a response records
-- what the person asked for, and its follow-up status what has actually happened.
-- Withdrawing consent stops follow-up and erases the contact details. Dashboards show
-- counts only, never a person. Field counts are labelled self-reported.

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create table public.evangelism_settings (
  organization_id     uuid primary key references public.organizations (id),
  first_contact_days  integer not null default 3 check (first_contact_days between 1 and 30),
  retention_months    integer not null default 24 check (retention_months between 3 and 120),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid
);

-- ---------------------------------------------------------------------------
-- Strategy, plans, campaigns
-- ---------------------------------------------------------------------------
create table public.evangelism_strategies (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  year             integer not null check (year between 2020 and 2100),
  title            text not null check (char_length(btrim(title)) between 3 and 160),
  vision           text check (vision is null or char_length(vision) <= 3000),
  objectives       text check (objectives is null or char_length(objectives) <= 4000),
  target_reached   integer check (target_reached between 0 and 10000000),
  target_responses integer check (target_responses between 0 and 1000000),
  target_followed  integer check (target_followed between 0 and 1000000),
  budget_usd       numeric(14, 2) check (budget_usd >= 0),
  status           text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned')),
  evaluation       text check (evaluation is null or char_length(evaluation) <= 4000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, year)
);

create table public.evangelism_plans (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  strategy_id      uuid not null,
  branch_id        uuid,
  period           text not null check (period ~ '^(q[1-4]|m([1-9]|1[0-2]))$'),
  title            text not null check (char_length(btrim(title)) between 3 and 160),
  objectives       text check (objectives is null or char_length(objectives) <= 3000),
  owner_person_id  uuid,
  target_reached   integer check (target_reached between 0 and 10000000),
  target_responses integer check (target_responses between 0 and 1000000),
  budget_usd       numeric(14, 2) check (budget_usd >= 0),
  status           text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, strategy_id) references public.evangelism_strategies (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, owner_person_id) references public.persons (organization_id, id)
);
create index evangelism_plans_strategy_idx on public.evangelism_plans (strategy_id, period);

create table public.evangelism_campaigns (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id),
  branch_id              uuid not null,
  plan_id                uuid,
  title                  text not null check (char_length(btrim(title)) between 3 and 160),
  category               text not null check (category in ('street', 'door_to_door', 'community', 'workplace', 'university', 'crusade', 'church_planting', 'mission_trip', 'digital', 'seasonal')),
  description            text check (description is null or char_length(description) <= 3000),
  theme                  text check (theme is null or char_length(theme) <= 200),
  bible_refs             text check (bible_refs is null or char_length(bible_refs) <= 300),
  target_community       text check (target_community is null or char_length(target_community) <= 300),
  location               text check (location is null or char_length(location) <= 300),
  starts_on              date not null,
  ends_on                date not null,
  pastor_person_id       uuid,
  coordinator_person_id  uuid,
  budget_usd             numeric(14, 2) check (budget_usd >= 0),
  logistics              text check (logistics is null or char_length(logistics) <= 2000),
  prayer_programme       text check (prayer_programme is null or char_length(prayer_programme) <= 2000),
  minors_involved        boolean not null default false,
  safeguarding_note      text check (safeguarding_note is null or char_length(safeguarding_note) <= 2000),
  status                 text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned', 'completed', 'cancelled')),
  evaluation             text check (evaluation is null or char_length(evaluation) <= 4000),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  created_by             uuid,
  updated_by             uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, plan_id) references public.evangelism_plans (organization_id, id),
  foreign key (organization_id, pastor_person_id) references public.persons (organization_id, id),
  foreign key (organization_id, coordinator_person_id) references public.persons (organization_id, id),
  check (ends_on >= starts_on)
);
create index evangelism_campaigns_org_idx on public.evangelism_campaigns (organization_id, starts_on desc);
create index evangelism_campaigns_branch_idx on public.evangelism_campaigns (branch_id);

create table public.campaign_locations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  campaign_id      uuid not null,
  name             text not null check (char_length(btrim(name)) between 1 and 160),
  area             text check (area is null or char_length(area) <= 200),
  notes            text check (notes is null or char_length(notes) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, campaign_id) references public.evangelism_campaigns (organization_id, id)
);
create index campaign_locations_campaign_idx on public.campaign_locations (campaign_id);

-- A team (a ministry) or a person, sent to a campaign, a place, a day, with a responsibility.
create table public.evangelism_assignments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  campaign_id      uuid not null,
  ministry_id      uuid,
  person_id        uuid,
  location_id      uuid,
  on_date          date,
  responsibility   text check (responsibility is null or char_length(responsibility) <= 300),
  is_leader        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, campaign_id) references public.evangelism_campaigns (organization_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, location_id) references public.campaign_locations (organization_id, id),
  check ((ministry_id is null) <> (person_id is null))
);
create index evangelism_assignments_campaign_idx on public.evangelism_assignments (campaign_id);

-- What a team did in the field. Counts are self-reported; client_ref makes a resend harmless.
create table public.outreach_activities (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  campaign_id      uuid not null,
  location_id      uuid,
  activity_on      date not null,
  people_reached   integer not null default 0 check (people_reached between 0 and 1000000),
  prayers          integer not null default 0 check (prayers between 0 and 1000000),
  info_requests    integer not null default 0 check (info_requests between 0 and 1000000),
  decisions        integer not null default 0 check (decisions between 0 and 1000000),
  team_present     integer check (team_present between 0 and 10000),
  notes            text check (notes is null or char_length(notes) <= 2000),
  needs_pastor     boolean not null default false,
  reported_by      uuid,
  reported_by_name text,
  client_ref       uuid not null,
  created_at       timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, client_ref),
  foreign key (organization_id, campaign_id) references public.evangelism_campaigns (organization_id, id),
  foreign key (organization_id, location_id) references public.campaign_locations (organization_id, id)
);
create index outreach_activities_campaign_idx on public.outreach_activities (campaign_id, activity_on);

-- One person who chose to leave a response. Name and contact only if given, contact only with consent.
create table public.gospel_responses (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id),
  branch_id            uuid not null,
  reference            text not null,
  campaign_id          uuid,
  activity_id          uuid,
  responded_on         date not null default current_date,
  place                text check (place is null or char_length(place) <= 200),
  requests             text[] not null check (array_length(requests, 1) >= 1 and requests <@ array['prayer', 'information', 'decision', 'follow_up']),
  full_name            text check (full_name is null or char_length(btrim(full_name)) between 2 and 160),
  phone                text check (phone is null or char_length(phone) <= 40),
  email                text check (email is null or char_length(email) <= 200),
  channel              text check (channel in ('phone', 'sms', 'whatsapp', 'email', 'visit')),
  language             text check (language in ('fr', 'en', 'sw', 'ln', 'lu', 'kg', 'other')),
  age_band             text not null default 'adult' check (age_band in ('adult', 'minor', 'unknown')),
  guardian_consent     boolean not null default false,
  consent_follow_up    boolean not null default false,
  consent_at           timestamptz,
  consent_withdrawn_at timestamptz,
  follow_up_status     text check (follow_up_status in ('awaiting_assignment', 'assigned', 'first_contact_pending', 'contacted', 'scheduled', 'discipleship_invited',
                                                         'discipleship_started', 'connected', 'paused', 'declined', 'closed')),
  worker_person_id     uuid,
  due_on               date,
  person_id            uuid,
  connected_branch_id  uuid,
  prayer_request       text check (prayer_request is null or char_length(prayer_request) <= 1000),
  recorded_by          uuid,
  recorded_by_name     text,
  client_ref           uuid not null,
  anonymised_at        timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  unique (organization_id, id),
  unique (organization_id, reference),
  unique (organization_id, client_ref),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, campaign_id) references public.evangelism_campaigns (organization_id, id),
  foreign key (organization_id, activity_id) references public.outreach_activities (organization_id, id),
  foreign key (organization_id, worker_person_id) references public.persons (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, connected_branch_id) references public.branches (organization_id, id),
  -- Contact details are kept only with consent; a minor's only with a guardian's consent too.
  check ((phone is null and email is null) or (consent_follow_up and (age_band <> 'minor' or guardian_consent))),
  check (consent_follow_up = (consent_at is not null)),
  check ((follow_up_status is null) = (not consent_follow_up and consent_withdrawn_at is null) or follow_up_status in ('declined', 'closed'))
);
create index gospel_responses_org_idx on public.gospel_responses (organization_id, responded_on desc);
create index gospel_responses_worker_idx on public.gospel_responses (worker_person_id) where worker_person_id is not null;
create index gospel_responses_campaign_idx on public.gospel_responses (campaign_id);

create table public.follow_up_interactions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  response_id      uuid not null,
  kind             text not null check (kind in ('call', 'visit', 'message', 'meeting', 'attempt')),
  happened_on      date not null default current_date,
  outcome          text not null check (char_length(btrim(outcome)) between 2 and 300),
  notes            text check (notes is null or char_length(notes) <= 2000),
  next_on          date,
  by_profile       uuid,
  by_name          text,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, response_id) references public.gospel_responses (organization_id, id)
);
create index follow_up_interactions_response_idx on public.follow_up_interactions (response_id, happened_on);

create table public.discipleship_referrals (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  response_id        uuid not null,
  target             text not null check (target in ('bible_study', 'new_believers', 'pathway', 'programme', 'small_group', 'mentor')),
  target_label       text check (target_label is null or char_length(target_label) <= 200),
  mentor_person_id   uuid,
  consent_confirmed  boolean not null check (consent_confirmed),
  status             text not null default 'invited' check (status in ('invited', 'started', 'declined')),
  by_name            text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  foreign key (organization_id, response_id) references public.gospel_responses (organization_id, id),
  foreign key (organization_id, mentor_person_id) references public.persons (organization_id, id)
);
create index discipleship_referrals_response_idx on public.discipleship_referrals (response_id);

create table public.campaign_reports (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  campaign_id      uuid not null,
  kind             text not null check (kind in ('daily', 'final')),
  report_on        date not null,
  summary          text not null check (char_length(btrim(summary)) between 5 and 4000),
  challenges       text check (challenges is null or char_length(challenges) <= 2000),
  expenditure_usd  numeric(14, 2) check (expenditure_usd >= 0),
  by_name          text,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  foreign key (organization_id, campaign_id) references public.evangelism_campaigns (organization_id, id)
);
create index campaign_reports_campaign_idx on public.campaign_reports (campaign_id, report_on);

create table public.evangelism_approvals (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  object_type      text not null check (object_type in ('strategy', 'plan', 'campaign')),
  object_id        uuid not null,
  decision         text not null check (decision in ('submitted', 'approved', 'returned', 'completed', 'cancelled')),
  note             text check (note is null or char_length(note) <= 1000),
  actor            uuid,
  actor_name       text,
  created_at       timestamptz not null default now()
);
create index evangelism_approvals_object_idx on public.evangelism_approvals (object_id, created_at);

alter table public.fin_requests add column campaign_id uuid,
  add foreign key (organization_id, campaign_id) references public.evangelism_campaigns (organization_id, id);
create index fin_requests_campaign_idx on public.fin_requests (campaign_id) where campaign_id is not null;

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
-- Campaigns the caller works on in the field: assigned in person, or through a team (ministry) they belong to.
create function app.field_campaign_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct a.campaign_id), '{}')
  from public.evangelism_assignments a
  where a.person_id = any (app.my_person_ids())
     or a.ministry_id in (select mm.ministry_id from public.ministry_members mm where mm.left_on is null and mm.person_id = any (app.my_person_ids()))
$$;
-- Campaigns the caller may see: field work, or evangelism.view on the campaign's branch.
create function app.campaign_read_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.field_campaign_ids() || coalesce((select array_agg(c.id) from public.evangelism_campaigns c where c.branch_id = any (app.branch_ids('evangelism.view'))), '{}')
$$;
revoke all on function app.field_campaign_ids(), app.campaign_read_ids() from public;
grant execute on function app.field_campaign_ids(), app.campaign_read_ids() to authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['evangelism_settings', 'evangelism_strategies', 'evangelism_plans', 'evangelism_campaigns', 'campaign_locations', 'evangelism_assignments',
                           'gospel_responses', 'discipleship_referrals'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  foreach t in array array['outreach_activities', 'follow_up_interactions', 'campaign_reports', 'evangelism_approvals'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
  end loop;
  foreach t in array array['evangelism_settings', 'evangelism_strategies', 'evangelism_plans', 'evangelism_campaigns', 'campaign_locations', 'evangelism_assignments',
                           'outreach_activities', 'gospel_responses', 'follow_up_interactions', 'discipleship_referrals', 'campaign_reports', 'evangelism_approvals'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['evangelism_settings', 'evangelism_strategies', 'evangelism_plans', 'evangelism_campaigns', 'campaign_locations', 'evangelism_assignments',
                           'outreach_activities', 'campaign_reports'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;
-- Who responded and what they said stays out of the general audit log.
create trigger audit after insert or update or delete on public.gospel_responses for each row execute function app.audit('full_name', 'phone', 'email', 'place', 'prayer_request');
create trigger audit after insert or update or delete on public.follow_up_interactions for each row execute function app.audit('notes', 'outcome');
create trigger audit after insert or update or delete on public.discipleship_referrals for each row execute function app.audit('target_label');
create trigger evangelism_approvals_append_only before update or delete on public.evangelism_approvals for each row execute function app.append_only();
create trigger outreach_activities_append_only before update or delete on public.outreach_activities for each row execute function app.append_only();
create trigger campaign_reports_append_only before update or delete on public.campaign_reports for each row execute function app.append_only();

-- Plans and campaigns move from draft to approved only through evangelism_submit / evangelism_decide.
create function app.guard_evangelism_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.evangelism_flow', true), '') <> 'on' then
    if tg_op = 'INSERT' and new.status <> 'draft' then raise exception 'a plan starts as a draft' using errcode = '23514'; end if;
    if tg_op = 'UPDATE' and new.status is distinct from old.status then raise exception 'a plan changes state through its own actions' using errcode = '42501'; end if;
    if tg_op = 'UPDATE' and old.status in ('submitted', 'approved', 'completed', 'cancelled')
       and (to_jsonb(new) - array['evaluation', 'updated_at', 'updated_by']) <> (to_jsonb(old) - array['evaluation', 'updated_at', 'updated_by']) then
      raise exception 'a submitted or approved plan is not changed' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger evangelism_strategies_guard before insert or update on public.evangelism_strategies for each row execute function app.guard_evangelism_status();
create trigger evangelism_plans_guard before insert or update on public.evangelism_plans for each row execute function app.guard_evangelism_status();
create trigger evangelism_campaigns_guard before insert or update on public.evangelism_campaigns for each row execute function app.guard_evangelism_status();

-- Field reports and responses: only on an approved campaign, stamped with the reporter.
create function app.evangelism_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.evangelism_campaigns; s public.evangelism_settings; n integer;
begin
  if tg_table_name = 'outreach_activities' then
    select * into c from public.evangelism_campaigns where id = new.campaign_id;
    if c.status not in ('approved', 'completed') then raise exception 'the campaign is not approved' using errcode = '23514'; end if;
    if new.activity_on > current_date then raise exception 'an activity cannot be dated in the future' using errcode = '23514'; end if;
    new.reported_by := (select auth.uid()); new.reported_by_name := app.my_name();
  elsif tg_table_name = 'gospel_responses' then
    if new.campaign_id is not null then
      select * into c from public.evangelism_campaigns where id = new.campaign_id;
      if c.status not in ('approved', 'completed') then raise exception 'the campaign is not approved' using errcode = '23514'; end if;
      new.branch_id := c.branch_id;
    end if;
    if new.responded_on > current_date then raise exception 'a response cannot be dated in the future' using errcode = '23514'; end if;
    perform pg_advisory_xact_lock(hashtext(new.organization_id::text || 'GR'));
    select coalesce(max(substring(r.reference from '\d+$')::int), 0) + 1 into n from public.gospel_responses r
    where r.organization_id = new.organization_id and r.reference like 'GR-' || to_char(current_date, 'YYYY') || '-%';
    new.reference := 'GR-' || to_char(current_date, 'YYYY') || '-' || lpad(n::text, 4, '0');
    new.recorded_by := (select auth.uid()); new.recorded_by_name := app.my_name();
    new.consent_at := case when new.consent_follow_up then now() end;
    new.consent_withdrawn_at := null; new.person_id := null; new.connected_branch_id := null; new.anonymised_at := null; new.worker_person_id := null;
    new.full_name := nullif(btrim(new.full_name), ''); new.phone := nullif(btrim(new.phone), ''); new.email := nullif(btrim(new.email), '');
    if new.consent_follow_up then
      select * into s from public.evangelism_settings where organization_id = new.organization_id;
      new.follow_up_status := 'awaiting_assignment';
      new.due_on := new.responded_on + coalesce(s.first_contact_days, 3);
    else
      new.follow_up_status := null; new.due_on := null; new.channel := null;
    end if;
  elsif tg_table_name = 'follow_up_interactions' then
    if new.happened_on > current_date then raise exception 'an interaction cannot be dated in the future' using errcode = '23514'; end if;
    if exists (select 1 from public.gospel_responses r where r.id = new.response_id and (r.consent_withdrawn_at is not null or not r.consent_follow_up)) then
      raise exception 'no follow-up without consent' using errcode = '23514';
    end if;
    new.by_profile := (select auth.uid()); new.by_name := app.my_name();
  elsif tg_table_name = 'campaign_reports' then
    new.by_name := app.my_name();
  elsif tg_table_name = 'discipleship_referrals' then
    if exists (select 1 from public.gospel_responses r where r.id = new.response_id and (r.consent_withdrawn_at is not null or not r.consent_follow_up)) then
      raise exception 'no referral without consent' using errcode = '23514';
    end if;
    new.by_name := app.my_name();
  end if;
  return new;
end $$;
create trigger outreach_activities_before before insert on public.outreach_activities for each row execute function app.evangelism_before_insert();
create trigger gospel_responses_before before insert on public.gospel_responses for each row execute function app.evangelism_before_insert();
create trigger follow_up_interactions_before before insert on public.follow_up_interactions for each row execute function app.evangelism_before_insert();
create trigger campaign_reports_before before insert on public.campaign_reports for each row execute function app.evangelism_before_insert();
create trigger discipleship_referrals_before before insert on public.discipleship_referrals for each row execute function app.evangelism_before_insert();

-- A response changes only through the follow-up functions (except its prayer text and place, by those who may read it).
create function app.guard_gospel_response() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.evangelism_flow', true), '') <> 'on'
     and (to_jsonb(new) - array['place', 'prayer_request', 'language', 'updated_at', 'updated_by'])
         <> (to_jsonb(old) - array['place', 'prayer_request', 'language', 'updated_at', 'updated_by']) then
    raise exception 'a response changes through the follow-up actions' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger gospel_responses_guard before update on public.gospel_responses for each row execute function app.guard_gospel_response();

-- An interaction moves an assigned follow-up forward: contacted, or scheduled when a next date is set.
create function app.evangelism_after_interaction() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set follow_up_status = case when new.next_on is not null then 'scheduled' else 'contacted' end, due_on = new.next_on
  where id = new.response_id and follow_up_status in ('assigned', 'first_contact_pending', 'contacted', 'scheduled') and new.kind <> 'attempt';
  update public.gospel_responses set follow_up_status = 'first_contact_pending', due_on = coalesce(new.next_on, due_on)
  where id = new.response_id and follow_up_status = 'assigned' and new.kind = 'attempt';
  perform set_config('app.evangelism_flow', 'off', true);
  return null;
end $$;
create trigger follow_up_interactions_after after insert on public.follow_up_interactions for each row execute function app.evangelism_after_interaction();
revoke all on function app.guard_evangelism_status(), app.evangelism_before_insert(), app.guard_gospel_response(), app.evangelism_after_interaction() from public;

-- ---------------------------------------------------------------------------
-- Row rules
-- ---------------------------------------------------------------------------
create policy evangelism_settings_select on public.evangelism_settings for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('evangelism.view'))::uuid[]));

create policy evangelism_strategies_select on public.evangelism_strategies for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and (organization_id = any ((select app.permission_org_ids('evangelism.view'))::uuid[])
         or exists (select 1 from public.branches b where b.organization_id = evangelism_strategies.organization_id and b.id = any ((select app.branch_ids('evangelism.view'))::uuid[]))
         or cardinality((select app.field_campaign_ids())) > 0));
create policy evangelism_strategies_insert on public.evangelism_strategies for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[]));
create policy evangelism_strategies_update on public.evangelism_strategies for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[]));

create policy evangelism_plans_select on public.evangelism_plans for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('evangelism.view'))::uuid[]) or branch_id = any ((select app.branch_ids('evangelism.view'))::uuid[]));
create policy evangelism_plans_insert on public.evangelism_plans for insert to authenticated
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[])) or branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));
create policy evangelism_plans_update on public.evangelism_plans for update to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[])) or branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]))
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[])) or branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));

create policy evangelism_campaigns_select on public.evangelism_campaigns for select to authenticated
  using (id = any ((select app.campaign_read_ids())::uuid[]));
create policy evangelism_campaigns_insert on public.evangelism_campaigns for insert to authenticated
  with check (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));
create policy evangelism_campaigns_update on public.evangelism_campaigns for update to authenticated
  using (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])) with check (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));

do $$
declare t text;
begin
  foreach t in array array['campaign_locations', 'evangelism_assignments'] loop
    execute format('create policy %I on public.%I for select to authenticated using (campaign_id = any ((select app.campaign_read_ids())::uuid[]))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (exists (select 1 from public.evangelism_campaigns c where c.id = campaign_id and c.branch_id = any ((select app.branch_ids(''evangelism.manage''))::uuid[])))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (exists (select 1 from public.evangelism_campaigns c where c.id = campaign_id and c.branch_id = any ((select app.branch_ids(''evangelism.manage''))::uuid[])))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (exists (select 1 from public.evangelism_campaigns c where c.id = campaign_id and c.branch_id = any ((select app.branch_ids(''evangelism.manage''))::uuid[])))', t || '_delete', t);
  end loop;
end $$;

create policy outreach_activities_select on public.outreach_activities for select to authenticated
  using (campaign_id = any ((select app.campaign_read_ids())::uuid[]));
create policy outreach_activities_insert on public.outreach_activities for insert to authenticated
  with check (campaign_id = any ((select app.field_campaign_ids())::uuid[])
              or exists (select 1 from public.evangelism_campaigns c where c.id = campaign_id and c.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])));

create policy campaign_reports_select on public.campaign_reports for select to authenticated
  using (campaign_id = any ((select app.campaign_read_ids())::uuid[]));
create policy campaign_reports_insert on public.campaign_reports for insert to authenticated
  with check (campaign_id = any ((select app.field_campaign_ids())::uuid[])
              or exists (select 1 from public.evangelism_campaigns c where c.id = campaign_id and c.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])));

-- Responses: coordinators of the branch, the person who recorded it, the assigned follow-up worker. Nobody else.
create policy gospel_responses_select on public.gospel_responses for select to authenticated
  using (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]) or recorded_by = (select auth.uid())
         or worker_person_id = any ((select app.my_person_ids())::uuid[]));
create policy gospel_responses_insert on public.gospel_responses for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and ((campaign_id is not null and (campaign_id = any ((select app.field_campaign_ids())::uuid[])
                     or exists (select 1 from public.evangelism_campaigns c where c.id = campaign_id and c.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]))))
                   or (campaign_id is null and branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]))));
create policy gospel_responses_update on public.gospel_responses for update to authenticated
  using (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]) or worker_person_id = any ((select app.my_person_ids())::uuid[]))
  with check (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]) or worker_person_id = any ((select app.my_person_ids())::uuid[]));

create policy follow_up_interactions_select on public.follow_up_interactions for select to authenticated
  using (exists (select 1 from public.gospel_responses r where r.id = response_id
                 and (r.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]) or r.worker_person_id = any ((select app.my_person_ids())::uuid[]))));
create policy follow_up_interactions_insert on public.follow_up_interactions for insert to authenticated
  with check (exists (select 1 from public.gospel_responses r where r.id = response_id
                      and (r.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]) or r.worker_person_id = any ((select app.my_person_ids())::uuid[]))));
create policy discipleship_referrals_select on public.discipleship_referrals for select to authenticated
  using (exists (select 1 from public.gospel_responses r where r.id = response_id
                 and (r.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]) or r.worker_person_id = any ((select app.my_person_ids())::uuid[]))));
create policy discipleship_referrals_insert on public.discipleship_referrals for insert to authenticated
  with check (exists (select 1 from public.gospel_responses r where r.id = response_id
                      and (r.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]) or r.worker_person_id = any ((select app.my_person_ids())::uuid[]))));
create policy discipleship_referrals_update on public.discipleship_referrals for update to authenticated
  using (exists (select 1 from public.gospel_responses r where r.id = response_id
                 and (r.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]) or r.worker_person_id = any ((select app.my_person_ids())::uuid[]))));

create policy evangelism_approvals_select on public.evangelism_approvals for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('evangelism.view'))::uuid[])
         or exists (select 1 from public.evangelism_campaigns c where c.id = object_id and c.branch_id = any ((select app.branch_ids('evangelism.view'))::uuid[])));

grant insert, update on public.evangelism_strategies, public.evangelism_plans, public.evangelism_campaigns, public.campaign_locations, public.evangelism_assignments,
  public.gospel_responses, public.discipleship_referrals to authenticated;
grant delete on public.campaign_locations, public.evangelism_assignments to authenticated;
grant insert on public.outreach_activities, public.campaign_reports, public.follow_up_interactions to authenticated;

-- ---------------------------------------------------------------------------
-- Approval flow
-- ---------------------------------------------------------------------------
create function app.evangelism_object(p_type text, p_id uuid, out org uuid, out branch uuid, out status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_type = 'strategy' then select s.organization_id, null::uuid, s.status into org, branch, status from public.evangelism_strategies s where s.id = p_id;
  elsif p_type = 'plan' then select p.organization_id, p.branch_id, p.status into org, branch, status from public.evangelism_plans p where p.id = p_id;
  elsif p_type = 'campaign' then select c.organization_id, c.branch_id, c.status into org, branch, status from public.evangelism_campaigns c where c.id = p_id;
  end if;
end $$;
revoke all on function app.evangelism_object(text, uuid) from public;

create function app.evangelism_set_status(p_type text, p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.evangelism_flow', 'on', true);
  if p_type = 'strategy' then update public.evangelism_strategies set status = p_status where id = p_id;
  elsif p_type = 'plan' then update public.evangelism_plans set status = p_status where id = p_id;
  else update public.evangelism_campaigns set status = p_status where id = p_id;
  end if;
  perform set_config('app.evangelism_flow', 'off', true);
end $$;
revoke all on function app.evangelism_set_status(text, uuid, text) from public;

-- A coordinator submits a draft (or a returned plan). A campaign with minors needs its safeguarding note first.
create function public.evangelism_submit(p_type text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  select * into o from app.evangelism_object(p_type, p_id);
  if o.org is null then raise exception 'not found' using errcode = '42501'; end if;
  if not ((o.branch is null and o.org = any (app.permission_org_ids('evangelism.manage'))) or o.branch = any (app.branch_ids('evangelism.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if o.status not in ('draft', 'returned') then raise exception 'only a draft is submitted' using errcode = '23514'; end if;
  if p_type = 'campaign' and exists (select 1 from public.evangelism_campaigns c where c.id = p_id and c.minors_involved and nullif(btrim(coalesce(c.safeguarding_note, '')), '') is null) then
    raise exception 'a campaign with minors needs its safeguarding arrangements' using errcode = '23514';
  end if;
  perform app.evangelism_set_status(p_type, p_id, 'submitted');
  insert into public.evangelism_approvals (organization_id, object_type, object_id, decision, actor, actor_name) values (o.org, p_type, p_id, 'submitted', (select auth.uid()), app.my_name());
end $$;

-- The approver (senior pastor) approves or returns with a reason; a coordinator closes a campaign with its evaluation, or cancels it.
create function public.evangelism_decide(p_type text, p_id uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  select * into o from app.evangelism_object(p_type, p_id);
  if o.org is null then raise exception 'not found' using errcode = '42501'; end if;
  if p_decision in ('approved', 'returned') then
    if not (o.org = any (app.permission_org_ids('evangelism.approve'))) then raise exception 'not allowed' using errcode = '42501'; end if;
    if o.status <> 'submitted' then raise exception 'this plan is not waiting for a decision' using errcode = '23514'; end if;
    if p_decision = 'returned' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
  elsif p_decision in ('completed', 'cancelled') and p_type = 'campaign' then
    if not (o.branch = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
    if (p_decision = 'completed' and o.status <> 'approved') or (p_decision = 'cancelled' and o.status in ('completed', 'cancelled')) then
      raise exception 'not possible from this state' using errcode = '23514';
    end if;
    if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the evaluation or the reason' using errcode = '23514'; end if;
    if p_decision = 'completed' then
      perform set_config('app.evangelism_flow', 'on', true);
      update public.evangelism_campaigns set evaluation = left(btrim(p_note), 4000) where id = p_id;
      perform set_config('app.evangelism_flow', 'off', true);
    end if;
  else
    raise exception 'unknown decision' using errcode = '23514';
  end if;
  perform app.evangelism_set_status(p_type, p_id, p_decision);
  insert into public.evangelism_approvals (organization_id, object_type, object_id, decision, note, actor, actor_name)
  values (o.org, p_type, p_id, p_decision, nullif(left(btrim(coalesce(p_note, '')), 1000), ''), (select auth.uid()), app.my_name());
end $$;

-- ---------------------------------------------------------------------------
-- Follow-up
-- ---------------------------------------------------------------------------
create function public.evangelism_assign(p_response uuid, p_worker uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gospel_responses; s public.evangelism_settings;
begin
  select * into r from public.gospel_responses where id = p_response for update;
  if not found or not (r.branch_id = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not r.consent_follow_up or r.consent_withdrawn_at is not null or r.follow_up_status in ('declined', 'closed', 'paused') then
    raise exception 'no follow-up without consent' using errcode = '23514';
  end if;
  if not exists (select 1 from public.persons p where p.id = p_worker and p.organization_id = r.organization_id and p.archived_at is null and p.profile_id is not null) then
    raise exception 'the worker needs a login' using errcode = '23514';
  end if;
  select * into s from public.evangelism_settings where organization_id = r.organization_id;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set worker_person_id = p_worker,
    follow_up_status = case when follow_up_status in ('awaiting_assignment', 'assigned', 'first_contact_pending') then 'assigned' else follow_up_status end,
    due_on = case when follow_up_status in ('awaiting_assignment', 'assigned', 'first_contact_pending') then current_date + coalesce(s.first_contact_days, 3) else due_on end
  where id = r.id;
  perform set_config('app.evangelism_flow', 'off', true);
end $$;

-- The worker or a coordinator moves the follow-up on. "connected" goes through evangelism_connect, "declined" through evangelism_withdraw.
create function public.evangelism_set_followup(p_response uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gospel_responses;
begin
  select * into r from public.gospel_responses where id = p_response for update;
  if not found or not (r.branch_id = any (app.branch_ids('evangelism.manage')) or r.worker_person_id = any (app.my_person_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('contacted', 'scheduled', 'discipleship_invited', 'discipleship_started', 'paused', 'closed') then raise exception 'not a status set by hand' using errcode = '23514'; end if;
  if r.follow_up_status is null or r.follow_up_status in ('declined', 'closed') then raise exception 'no follow-up on this response' using errcode = '23514'; end if;
  if r.follow_up_status = 'awaiting_assignment' and p_status <> 'closed' then raise exception 'assign a worker first' using errcode = '23514'; end if;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set follow_up_status = p_status, due_on = case when p_status in ('paused', 'closed') then null else due_on end where id = r.id;
  perform set_config('app.evangelism_flow', 'off', true);
end $$;

-- The person asked to stop: no more follow-up, contact details erased at once.
create function public.evangelism_withdraw(p_response uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gospel_responses;
begin
  select * into r from public.gospel_responses where id = p_response for update;
  if not found or not (r.branch_id = any (app.branch_ids('evangelism.manage')) or r.worker_person_id = any (app.my_person_ids()) or r.recorded_by = (select auth.uid())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set consent_follow_up = false, consent_at = null, consent_withdrawn_at = now(), follow_up_status = 'declined',
    phone = null, email = null, channel = null, due_on = null where id = r.id;
  update public.discipleship_referrals set status = 'declined' where response_id = r.id and status = 'invited';
  perform set_config('app.evangelism_flow', 'off', true);
end $$;

-- The person chose to join a local church: a visitor record is created in that branch, with their consent.
create function public.evangelism_connect(p_response uuid, p_branch uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.gospel_responses; v_first text; v_last text; v_person uuid;
begin
  select * into r from public.gospel_responses where id = p_response for update;
  if not found or not (r.branch_id = any (app.branch_ids('evangelism.manage')) or r.worker_person_id = any (app.my_person_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not r.consent_follow_up or r.consent_withdrawn_at is not null then raise exception 'no follow-up without consent' using errcode = '23514'; end if;
  if r.full_name is null then raise exception 'the person''s name is needed' using errcode = '23514'; end if;
  if r.age_band = 'minor' and not r.guardian_consent then raise exception 'a guardian''s consent is needed' using errcode = '23514'; end if;
  if r.person_id is not null then return r.person_id; end if;
  if not exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = r.organization_id and b.status = 'active') then
    raise exception 'unknown branch' using errcode = '23503';
  end if;
  v_last := regexp_replace(btrim(r.full_name), '^.*\s', '');
  v_first := nullif(btrim(regexp_replace(btrim(r.full_name), '\s*\S+$', '')), '');
  insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, phone, email, preferred_locale)
  values (r.organization_id, p_branch, 'visitor', coalesce(v_first, v_last), v_last, r.phone, r.email, case when r.language in ('fr', 'en') then r.language end)
  returning id into v_person;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.gospel_responses set person_id = v_person, connected_branch_id = p_branch, follow_up_status = 'connected', due_on = null where id = r.id;
  perform set_config('app.evangelism_flow', 'off', true);
  return v_person;
end $$;

create function public.evangelism_save_settings(p_organization_id uuid, p_first_contact_days integer, p_retention_months integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (p_organization_id = any (app.permission_org_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.evangelism_settings (organization_id, first_contact_days, retention_months) values (p_organization_id, p_first_contact_days, p_retention_months)
  on conflict (organization_id) do update set first_contact_days = excluded.first_contact_days, retention_months = excluded.retention_months;
end $$;

-- Responses whose follow-up ended (or never started) are anonymised after the retention period.
create function public.evangelism_purge(p_organization_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare s public.evangelism_settings; n integer;
begin
  if not (p_organization_id = any (app.permission_org_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from public.evangelism_settings where organization_id = p_organization_id;
  perform set_config('app.evangelism_flow', 'on', true);
  with old as (
    update public.gospel_responses set full_name = null, phone = null, email = null, prayer_request = null, place = null, anonymised_at = now()
    where organization_id = p_organization_id and anonymised_at is null and person_id is null
      and (follow_up_status is null or follow_up_status in ('declined', 'closed'))
      and responded_on < current_date - make_interval(months => coalesce(s.retention_months, 24))
    returning id)
  select count(*) into n from old;
  update public.follow_up_interactions i set notes = null where i.organization_id = p_organization_id and i.notes is not null
    and exists (select 1 from public.gospel_responses r where r.id = i.response_id and r.anonymised_at is not null);
  perform set_config('app.evangelism_flow', 'off', true);
  return n;
end $$;

-- A campaign asks finance for money; the request then follows finance's own approval circuit.
create function public.evangelism_submit_request(p_campaign uuid, p_subject text, p_beneficiary text, p_currency text, p_amount numeric, p_due_on date, p_justification text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.evangelism_campaigns; a public.fin_accounts; v_id uuid;
begin
  select * into c from public.evangelism_campaigns where id = p_campaign;
  if not found or not (c.branch_id = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if c.status <> 'approved' then raise exception 'the campaign is not approved' using errcode = '23514'; end if;
  select x.* into a from public.fin_accounts x
  where x.organization_id = c.organization_id and x.archived_at is null and x.kind <> 'project' and x.branch_id = c.branch_id
  order by (x.kind = 'cash') desc, x.created_at limit 1;
  if not found then raise exception 'finance has no account for this branch' using errcode = '23514'; end if;
  v_id := app.fin_open_request(a, 'ponctuelle', 'prog', '[' || left(c.title, 60) || '] ' || p_subject, p_beneficiary, p_currency, p_amount, p_due_on, p_justification, null, false);
  update public.fin_requests set campaign_id = c.id where id = v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Dashboards: counts only
-- ---------------------------------------------------------------------------
create function public.evangelism_dashboard(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (select x.id from public.branches x where x.organization_id = p_organization_id and x.id = any (app.branch_ids('evangelism.view'))),
       c as (select * from public.evangelism_campaigns x where x.organization_id = p_organization_id and x.branch_id in (select id from b)),
       a as (select x.* from public.outreach_activities x join c on c.id = x.campaign_id where extract(year from x.activity_on) = p_year),
       r as (select x.* from public.gospel_responses x where x.organization_id = p_organization_id and x.branch_id in (select id from b) and extract(year from x.responded_on) = p_year)
  select case when not exists (select 1 from b) then null else jsonb_build_object(
    'campaigns', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from c where extract(year from c.starts_on) = p_year group by status) x),
    'reached', (select coalesce(sum(people_reached), 0) from a),
    'prayers', (select coalesce(sum(prayers), 0) from a),
    'info_requests', (select coalesce(sum(info_requests), 0) from a),
    'decisions_reported', (select coalesce(sum(decisions), 0) from a),
    'activities', (select count(*) from a),
    'responses', (select count(*) from r),
    'responses_by_request', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select unnest(requests) k, count(*) n from r group by 1) x),
    'consented', (select count(*) from r where consent_follow_up or consent_withdrawn_at is not null),
    'assigned', (select count(*) from r where worker_person_id is not null),
    'contacted', (select count(*) from r where follow_up_status in ('contacted', 'scheduled', 'discipleship_invited', 'discipleship_started', 'connected')
                                           or (follow_up_status in ('paused', 'closed') and exists (select 1 from public.follow_up_interactions i where i.response_id = r.id and i.kind <> 'attempt'))),
    'discipleship', (select count(distinct d.response_id) from public.discipleship_referrals d join r on r.id = d.response_id),
    'discipleship_started', (select count(*) from r where follow_up_status = 'discipleship_started'),
    'connected', (select count(*) from r where follow_up_status = 'connected'),
    'withdrawn', (select count(*) from r where consent_withdrawn_at is not null),
    'awaiting', (select count(*) from public.gospel_responses x where x.organization_id = p_organization_id and x.branch_id in (select id from b) and x.follow_up_status = 'awaiting_assignment'),
    'overdue', (select count(*) from public.gospel_responses x where x.organization_id = p_organization_id and x.branch_id in (select id from b)
                and x.follow_up_status in ('assigned', 'first_contact_pending', 'scheduled') and x.due_on < current_date),
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', m, 'reached', coalesce((select sum(people_reached) from a where extract(month from a.activity_on) = m), 0),
                                                             'responses', (select count(*) from r where extract(month from r.responded_on) = m)) order by m), '[]'::jsonb) from generate_series(1, 12) m),
    'by_branch', (select coalesce(jsonb_agg(jsonb_build_object('branch_id', bb.id, 'reached', coalesce((select sum(a.people_reached) from a join c on c.id = a.campaign_id where c.branch_id = bb.id), 0),
                                                              'responses', (select count(*) from r where r.branch_id = bb.id))), '[]'::jsonb) from b bb),
    'spent_usd', (select coalesce(round(sum(app.fin_usd(f.organization_id, f.amount, f.currency, coalesce(f.paid_on, f.created_at::date))), 2), 0)
                  from public.fin_requests f join c on c.id = f.campaign_id where f.status = 'paid' and extract(year from coalesce(f.paid_on, f.created_at::date)) = p_year),
    'strategy', (select jsonb_build_object('id', s.id, 'title', s.title, 'status', s.status, 'target_reached', s.target_reached, 'target_responses', s.target_responses, 'target_followed', s.target_followed)
                 from public.evangelism_strategies s where s.organization_id = p_organization_id and s.year = p_year)
  ) end
$$;

-- One campaign's figures, for those who may see the campaign.
create function public.campaign_summary(p_campaign uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not (p_campaign = any (app.campaign_read_ids())) then null else jsonb_build_object(
    'activities', (select count(*) from public.outreach_activities a where a.campaign_id = p_campaign),
    'reached', (select coalesce(sum(people_reached), 0) from public.outreach_activities a where a.campaign_id = p_campaign),
    'prayers', (select coalesce(sum(prayers), 0) from public.outreach_activities a where a.campaign_id = p_campaign),
    'decisions_reported', (select coalesce(sum(decisions), 0) from public.outreach_activities a where a.campaign_id = p_campaign),
    'responses', (select count(*) from public.gospel_responses r where r.campaign_id = p_campaign),
    'consented', (select count(*) from public.gospel_responses r where r.campaign_id = p_campaign and (r.consent_follow_up or r.consent_withdrawn_at is not null)),
    'followed', (select count(*) from public.gospel_responses r where r.campaign_id = p_campaign and r.follow_up_status in ('contacted', 'scheduled', 'discipleship_invited', 'discipleship_started', 'connected')),
    'committed_usd', (select coalesce(round(sum(app.fin_usd(f.organization_id, f.amount, f.currency, f.created_at::date)), 2), 0) from public.fin_requests f where f.campaign_id = p_campaign and f.status in ('in_progress', 'authorized')),
    'paid_usd', (select coalesce(round(sum(app.fin_usd(f.organization_id, f.amount, f.currency, coalesce(f.paid_on, f.created_at::date))), 2), 0) from public.fin_requests f where f.campaign_id = p_campaign and f.status = 'paid'),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('reference', f.reference, 'subject', f.subject, 'amount', f.amount, 'currency', f.currency, 'status', f.status) order by f.created_at desc), '[]'::jsonb)
                 from public.fin_requests f where f.campaign_id = p_campaign and exists (select 1 from public.evangelism_campaigns c where c.id = p_campaign and c.branch_id = any (app.branch_ids('evangelism.manage'))))
  ) end
$$;

-- People of the church who may be named as workers, pastors or coordinators (logins only for workers).
create function public.evangelism_people(p_organization_id uuid, p_query text)
returns table (id uuid, name text, has_login boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, concat_ws(' ', p.first_name, p.other_names, p.last_name), p.profile_id is not null
  from public.persons p
  where p.organization_id = p_organization_id and p.archived_at is null and cardinality(app.branch_ids('evangelism.manage')) > 0
    and p_organization_id = any (app.org_ids()) and char_length(btrim(coalesce(p_query, ''))) >= 2
    and concat_ws(' ', p.first_name, p.other_names, p.last_name) ilike '%' || btrim(p_query) || '%'
  order by p.last_name, p.first_name limit 20
$$;

-- The campaigns the caller works on in the field (for the field screen).
create function public.evangelism_my_campaigns() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select unnest(app.field_campaign_ids())
$$;

revoke all on function public.evangelism_my_campaigns(), public.evangelism_save_settings(uuid, integer, integer), public.evangelism_submit(text, uuid), public.evangelism_decide(text, uuid, text, text), public.evangelism_assign(uuid, uuid),
  public.evangelism_set_followup(uuid, text), public.evangelism_withdraw(uuid), public.evangelism_connect(uuid, uuid), public.evangelism_purge(uuid),
  public.evangelism_submit_request(uuid, text, text, text, numeric, date, text), public.evangelism_dashboard(uuid, integer), public.campaign_summary(uuid),
  public.evangelism_people(uuid, text) from public, anon;
grant execute on function public.evangelism_my_campaigns(), public.evangelism_save_settings(uuid, integer, integer), public.evangelism_submit(text, uuid), public.evangelism_decide(text, uuid, text, text), public.evangelism_assign(uuid, uuid),
  public.evangelism_set_followup(uuid, text), public.evangelism_withdraw(uuid), public.evangelism_connect(uuid, uuid), public.evangelism_purge(uuid),
  public.evangelism_submit_request(uuid, text, text, text, numeric, date, text), public.evangelism_dashboard(uuid, integer), public.campaign_summary(uuid),
  public.evangelism_people(uuid, text) to authenticated;
