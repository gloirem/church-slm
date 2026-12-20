-- EYANO Church OS · Division 14, evangelism extensions.
-- Missions (projects, partners and host churches, participants with safeguarding,
-- field reports and evaluation, funding through finance), prayer campaigns (schedule,
-- prayer points, personal commitments, voluntary prayer requests kept in pastoral care),
-- digital evangelism (content library, online response form, referral sources).
--
-- Missions use the same approval flow as campaigns (evangelism_submit / evangelism_decide).
-- A mission cannot be submitted without a leader and an emergency plan; with minors it
-- also needs its safeguarding measures, a vetted adult, and a guardian's consent for
-- every minor. Prayer requests stay in Division 03 (private by default): a prayer
-- campaign only counts them. The online form is off until a coordinator opens it on an
-- approved campaign; it keeps contact details only with consent, never for a minor,
-- and refuses floods.

-- ---------------------------------------------------------------------------
-- Missions
-- ---------------------------------------------------------------------------
create table public.mission_partners (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  name             text not null check (char_length(btrim(name)) between 2 and 160),
  kind             text not null default 'host_church' check (kind in ('host_church', 'organisation', 'sponsor', 'other')),
  city             text check (city is null or char_length(city) <= 120),
  country          text check (country is null or char_length(country) <= 120),
  contact_name     text check (contact_name is null or char_length(contact_name) <= 160),
  phone            text check (phone is null or char_length(phone) <= 40),
  email            text check (email is null or char_length(email) <= 200),
  notes            text check (notes is null or char_length(notes) <= 2000),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id)
);
create index mission_partners_org_idx on public.mission_partners (organization_id, name);

create table public.mission_projects (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  branch_id          uuid not null,
  title              text not null check (char_length(btrim(title)) between 3 and 160),
  scope              text not null check (scope in ('local', 'regional', 'national', 'international')),
  destination        text not null check (char_length(btrim(destination)) between 2 and 300),
  host_partner_id    uuid,
  starts_on          date not null,
  ends_on            date not null,
  purpose            text check (purpose is null or char_length(purpose) <= 3000),
  activities_plan    text check (activities_plan is null or char_length(activities_plan) <= 3000),
  travel             text check (travel is null or char_length(travel) <= 2000),
  accommodation      text check (accommodation is null or char_length(accommodation) <= 2000),
  equipment          text check (equipment is null or char_length(equipment) <= 2000),
  emergency_plan     text check (emergency_plan is null or char_length(emergency_plan) <= 2000),
  budget_usd         numeric(14, 2) check (budget_usd >= 0),
  leader_person_id   uuid,
  minors_involved    boolean not null default false,
  safeguarding_note  text check (safeguarding_note is null or char_length(safeguarding_note) <= 2000),
  status             text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'returned', 'completed', 'cancelled')),
  evaluation         text check (evaluation is null or char_length(evaluation) <= 4000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, host_partner_id) references public.mission_partners (organization_id, id),
  foreign key (organization_id, leader_person_id) references public.persons (organization_id, id),
  check (ends_on >= starts_on)
);
create index mission_projects_org_idx on public.mission_projects (organization_id, starts_on desc);
create index mission_projects_branch_idx on public.mission_projects (branch_id);

create table public.mission_participants (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id),
  mission_id           uuid not null,
  person_id            uuid not null,
  role                 text not null default 'member' check (role in ('leader', 'pastor', 'member', 'medical', 'logistics', 'media', 'intercessor', 'other')),
  is_minor             boolean not null default false,
  guardian_consent     boolean not null default false,
  guardian_name        text check (guardian_name is null or char_length(guardian_name) <= 160),
  safeguarding_checked boolean not null default false,
  emergency_contact    text check (emergency_contact is null or char_length(emergency_contact) <= 200),
  confirmed            boolean not null default false,
  notes                text check (notes is null or char_length(notes) <= 1000),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  unique (organization_id, id),
  unique (mission_id, person_id),
  foreign key (organization_id, mission_id) references public.mission_projects (organization_id, id) on delete cascade,
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  -- A minor goes only with a named guardian's consent, and is never the one vetted to look after others.
  check (not is_minor or (guardian_consent and guardian_name is not null)),
  check (not (is_minor and safeguarding_checked))
);
create index mission_participants_person_idx on public.mission_participants (person_id);

create table public.mission_reports (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  mission_id       uuid not null,
  kind             text not null check (kind in ('field', 'final')),
  report_on        date not null,
  summary          text not null check (char_length(btrim(summary)) between 5 and 4000),
  people_reached   integer check (people_reached between 0 and 1000000),
  challenges       text check (challenges is null or char_length(challenges) <= 2000),
  expenditure_usd  numeric(14, 2) check (expenditure_usd >= 0),
  by_name          text,
  created_at       timestamptz not null default now(),
  created_by       uuid default auth.uid(),
  unique (organization_id, id),
  foreign key (organization_id, mission_id) references public.mission_projects (organization_id, id)
);
create index mission_reports_mission_idx on public.mission_reports (mission_id, report_on);

alter table public.fin_requests add column mission_id uuid,
  add foreign key (organization_id, mission_id) references public.mission_projects (organization_id, id);
create index fin_requests_mission_idx on public.fin_requests (mission_id) where mission_id is not null;

alter table public.evangelism_approvals drop constraint evangelism_approvals_object_type_check;
alter table public.evangelism_approvals add constraint evangelism_approvals_object_type_check check (object_type in ('strategy', 'plan', 'campaign', 'mission'));

-- ---------------------------------------------------------------------------
-- Prayer
-- ---------------------------------------------------------------------------
create table public.prayer_campaigns (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid,
  campaign_id       uuid,
  mission_id        uuid,
  team_ministry_id  uuid,
  title             text not null check (char_length(btrim(title)) between 3 and 160),
  starts_on         date not null,
  ends_on           date not null,
  schedule          text check (schedule is null or char_length(schedule) <= 500),
  meeting_place     text check (meeting_place is null or char_length(meeting_place) <= 300),
  prayer_points     text check (prayer_points is null or char_length(prayer_points) <= 4000),
  status            text not null default 'open' check (status in ('open', 'closed')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, campaign_id) references public.evangelism_campaigns (organization_id, id),
  foreign key (organization_id, mission_id) references public.mission_projects (organization_id, id),
  foreign key (organization_id, team_ministry_id) references public.ministries (organization_id, id),
  check (ends_on >= starts_on)
);
create index prayer_campaigns_org_idx on public.prayer_campaigns (organization_id, starts_on desc);

-- A person's own commitment to pray at a time. Only the person and the coordinators see it.
create table public.prayer_commitments (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  prayer_campaign_id  uuid not null,
  person_id           uuid not null,
  slot_on             date not null,
  slot_label          text not null default '' check (char_length(slot_label) <= 40),
  prayed              boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  created_by          uuid,
  updated_by          uuid,
  unique (organization_id, id),
  unique (prayer_campaign_id, person_id, slot_on, slot_label),
  foreign key (organization_id, prayer_campaign_id) references public.prayer_campaigns (organization_id, id) on delete cascade,
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index prayer_commitments_person_idx on public.prayer_commitments (person_id);

-- Voluntary prayer requests stay in pastoral care (their privacy rules unchanged); they may name the campaign.
alter table public.prayer_requests add column prayer_campaign_id uuid,
  add foreign key (organization_id, prayer_campaign_id) references public.prayer_campaigns (organization_id, id);
create index prayer_requests_prayer_campaign_idx on public.prayer_requests (prayer_campaign_id) where prayer_campaign_id is not null;

-- ---------------------------------------------------------------------------
-- Digital evangelism
-- ---------------------------------------------------------------------------
create table public.evangelism_resources (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  campaign_id      uuid,
  title            text not null check (char_length(btrim(title)) between 2 and 160),
  kind             text not null check (kind in ('video', 'audio', 'text', 'tract', 'image', 'link')),
  language         text check (language in ('fr', 'en', 'sw', 'ln', 'lu', 'kg', 'other')),
  url              text not null check (url ~ '^https://[^[:space:]]{4,}$' and char_length(url) <= 600),
  description      text check (description is null or char_length(description) <= 1000),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, campaign_id) references public.evangelism_campaigns (organization_id, id)
);
create index evangelism_resources_org_idx on public.evangelism_resources (organization_id, kind);

alter table public.evangelism_campaigns
  add column online_form boolean not null default false,
  add column public_code text unique check (public_code is null or public_code ~ '^[a-z0-9]{8}$');

alter table public.gospel_responses
  add column source text not null default 'field' check (source in ('field', 'online')),
  add column referral_source text check (referral_source in ('website', 'facebook', 'whatsapp', 'youtube', 'instagram', 'tiktok', 'radio', 'friend', 'other'));
create index gospel_responses_online_idx on public.gospel_responses (campaign_id, created_at) where source = 'online';

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
-- Churches where the caller coordinates evangelism in at least one branch.
create function app.evangelism_manage_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct b.organization_id), '{}') from public.branches b where b.id = any (app.branch_ids('evangelism.manage'))
$$;
-- Missions the caller may see: evangelism.view on the branch, or taking part.
create function app.mission_read_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct m.id), '{}') from public.mission_projects m
  where m.branch_id = any (app.branch_ids('evangelism.view'))
     or exists (select 1 from public.mission_participants p where p.mission_id = m.id and p.person_id = any (app.my_person_ids()))
$$;
revoke all on function app.evangelism_manage_org_ids(), app.mission_read_ids() from public;
grant execute on function app.evangelism_manage_org_ids(), app.mission_read_ids() to authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['mission_partners', 'mission_projects', 'mission_participants', 'prayer_campaigns', 'prayer_commitments', 'evangelism_resources'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  execute 'create trigger mission_reports_lock_tenant before update on public.mission_reports for each row execute function app.lock_tenant_key()';
  foreach t in array array['mission_partners', 'mission_projects', 'mission_participants', 'mission_reports', 'prayer_campaigns', 'prayer_commitments', 'evangelism_resources'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['mission_partners', 'mission_projects', 'mission_reports', 'prayer_campaigns', 'evangelism_resources'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;
-- Emergency contacts and guardians stay out of the general audit log, and so does who prays when.
create trigger audit after insert or update or delete on public.mission_participants for each row execute function app.audit('emergency_contact', 'guardian_name', 'notes');
create trigger mission_reports_append_only before update or delete on public.mission_reports for each row execute function app.append_only();
create trigger mission_projects_guard before insert or update on public.mission_projects for each row execute function app.guard_evangelism_status();

-- A minor joins only a mission declared as involving minors; participants change only while the mission is being prepared or under way.
create function app.guard_mission_participant() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.mission_projects;
begin
  select * into m from public.mission_projects where id = coalesce(new.mission_id, old.mission_id);
  if current_setting('role', true) in ('authenticated', 'anon') then
    if m.status in ('completed', 'cancelled') then raise exception 'the mission is closed' using errcode = '23514'; end if;
    if tg_op <> 'DELETE' and new.is_minor and not m.minors_involved then raise exception 'this mission is not declared as involving minors' using errcode = '23514'; end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger mission_participants_guard before insert or update or delete on public.mission_participants for each row execute function app.guard_mission_participant();

-- Mission reports: on an approved or finished mission, signed with the writer's name.
create function app.mission_report_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select status from public.mission_projects where id = new.mission_id) not in ('approved', 'completed') then
    raise exception 'the mission is not approved' using errcode = '23514';
  end if;
  if new.report_on > current_date then raise exception 'a report cannot be dated in the future' using errcode = '23514'; end if;
  new.by_name := app.my_name();
  return new;
end $$;
create trigger mission_reports_before before insert on public.mission_reports for each row execute function app.mission_report_before();

-- A commitment is the person's own, inside the campaign's dates, while the campaign is open.
create function app.prayer_commitment_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c public.prayer_campaigns;
begin
  select * into c from public.prayer_campaigns where id = new.prayer_campaign_id;
  if current_setting('role', true) in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      if c.status <> 'open' then raise exception 'the prayer campaign is closed' using errcode = '23514'; end if;
      if new.slot_on not between c.starts_on and c.ends_on then raise exception 'outside the campaign dates' using errcode = '23514'; end if;
      new.prayed := false;
      new.slot_label := btrim(coalesce(new.slot_label, ''));
    elsif (new.prayer_campaign_id, new.person_id, new.slot_on, new.slot_label) is distinct from (old.prayer_campaign_id, old.person_id, old.slot_on, old.slot_label) then
      raise exception 'only the prayed mark changes' using errcode = '42501';
    elsif new.prayed and new.slot_on > current_date then
      raise exception 'not yet' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger prayer_commitments_before before insert or update on public.prayer_commitments for each row execute function app.prayer_commitment_before();

-- Field and staff inserts are field responses; only the public form writes online ones.
create function app.gospel_response_source() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.evangelism_flow', true), '') <> 'on' then
    new.source := 'field';
    new.referral_source := null;
  end if;
  return new;
end $$;
create trigger gospel_responses_source before insert on public.gospel_responses for each row execute function app.gospel_response_source();

revoke all on function app.guard_mission_participant(), app.mission_report_before(), app.prayer_commitment_before(), app.gospel_response_source() from public;

-- ---------------------------------------------------------------------------
-- Row rules
-- ---------------------------------------------------------------------------
create policy mission_partners_select on public.mission_partners for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('evangelism.view'))::uuid[])
         or exists (select 1 from public.branches b where b.organization_id = mission_partners.organization_id and b.id = any ((select app.branch_ids('evangelism.view'))::uuid[])));
create policy mission_partners_insert on public.mission_partners for insert to authenticated
  with check (organization_id = any ((select app.evangelism_manage_org_ids())::uuid[]));
create policy mission_partners_update on public.mission_partners for update to authenticated
  using (organization_id = any ((select app.evangelism_manage_org_ids())::uuid[])) with check (organization_id = any ((select app.evangelism_manage_org_ids())::uuid[]));

create policy mission_projects_select on public.mission_projects for select to authenticated
  using (id = any ((select app.mission_read_ids())::uuid[]));
create policy mission_projects_insert on public.mission_projects for insert to authenticated
  with check (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));
create policy mission_projects_update on public.mission_projects for update to authenticated
  using (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])) with check (branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));

-- The team list: coordinators and viewers of the branch, and each participant's own line.
create policy mission_participants_select on public.mission_participants for select to authenticated
  using (person_id = any ((select app.my_person_ids())::uuid[])
         or exists (select 1 from public.mission_projects m where m.id = mission_id and m.branch_id = any ((select app.branch_ids('evangelism.view'))::uuid[])));
create policy mission_participants_insert on public.mission_participants for insert to authenticated
  with check (exists (select 1 from public.mission_projects m where m.id = mission_id and m.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])));
create policy mission_participants_update on public.mission_participants for update to authenticated
  using (exists (select 1 from public.mission_projects m where m.id = mission_id and m.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])))
  with check (exists (select 1 from public.mission_projects m where m.id = mission_id and m.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])));
create policy mission_participants_delete on public.mission_participants for delete to authenticated
  using (exists (select 1 from public.mission_projects m where m.id = mission_id and m.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])));

create policy mission_reports_select on public.mission_reports for select to authenticated
  using (mission_id = any ((select app.mission_read_ids())::uuid[]));
create policy mission_reports_insert on public.mission_reports for insert to authenticated
  with check (exists (select 1 from public.mission_participants p where p.mission_id = mission_reports.mission_id and p.person_id = any ((select app.my_person_ids())::uuid[]))
              or exists (select 1 from public.mission_projects m where m.id = mission_id and m.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[])));

-- Prayer campaigns are for the whole church to join.
create policy prayer_campaigns_select on public.prayer_campaigns for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy prayer_campaigns_insert on public.prayer_campaigns for insert to authenticated
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[])) or branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));
create policy prayer_campaigns_update on public.prayer_campaigns for update to authenticated
  using ((branch_id is null and organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[])) or branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]))
  with check ((branch_id is null and organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[])) or branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]));

create policy prayer_commitments_select on public.prayer_commitments for select to authenticated
  using (person_id = any ((select app.my_person_ids())::uuid[])
         or exists (select 1 from public.prayer_campaigns c where c.id = prayer_campaign_id
                    and ((c.branch_id is null and c.organization_id = any ((select app.permission_org_ids('evangelism.manage'))::uuid[])) or c.branch_id = any ((select app.branch_ids('evangelism.manage'))::uuid[]))));
create policy prayer_commitments_insert on public.prayer_commitments for insert to authenticated
  with check (person_id = any ((select app.my_person_ids())::uuid[]));
create policy prayer_commitments_update on public.prayer_commitments for update to authenticated
  using (person_id = any ((select app.my_person_ids())::uuid[])) with check (person_id = any ((select app.my_person_ids())::uuid[]));
create policy prayer_commitments_delete on public.prayer_commitments for delete to authenticated
  using (person_id = any ((select app.my_person_ids())::uuid[]) and not prayed);

create policy evangelism_resources_select on public.evangelism_resources for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy evangelism_resources_insert on public.evangelism_resources for insert to authenticated
  with check (organization_id = any ((select app.evangelism_manage_org_ids())::uuid[]));
create policy evangelism_resources_update on public.evangelism_resources for update to authenticated
  using (organization_id = any ((select app.evangelism_manage_org_ids())::uuid[])) with check (organization_id = any ((select app.evangelism_manage_org_ids())::uuid[]));

-- Approval history: missions as well as campaigns, for those who see them.
drop policy evangelism_approvals_select on public.evangelism_approvals;
create policy evangelism_approvals_select on public.evangelism_approvals for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('evangelism.view'))::uuid[])
         or exists (select 1 from public.evangelism_campaigns c where c.id = object_id and c.branch_id = any ((select app.branch_ids('evangelism.view'))::uuid[]))
         or object_id = any ((select app.mission_read_ids())::uuid[]));

grant insert, update on public.mission_partners, public.mission_projects, public.mission_participants, public.prayer_campaigns, public.evangelism_resources to authenticated;
grant delete on public.mission_participants to authenticated;
grant insert on public.mission_reports to authenticated;
grant insert, delete on public.prayer_commitments to authenticated;
grant update (prayed) on public.prayer_commitments to authenticated;

-- ---------------------------------------------------------------------------
-- Approval flow: missions join strategies, plans and campaigns
-- ---------------------------------------------------------------------------
create or replace function app.evangelism_object(p_type text, p_id uuid, out org uuid, out branch uuid, out status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_type = 'strategy' then select s.organization_id, null::uuid, s.status into org, branch, status from public.evangelism_strategies s where s.id = p_id;
  elsif p_type = 'plan' then select p.organization_id, p.branch_id, p.status into org, branch, status from public.evangelism_plans p where p.id = p_id;
  elsif p_type = 'campaign' then select c.organization_id, c.branch_id, c.status into org, branch, status from public.evangelism_campaigns c where c.id = p_id;
  elsif p_type = 'mission' then select m.organization_id, m.branch_id, m.status into org, branch, status from public.mission_projects m where m.id = p_id;
  end if;
end $$;

create or replace function app.evangelism_set_status(p_type text, p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('app.evangelism_flow', 'on', true);
  if p_type = 'strategy' then update public.evangelism_strategies set status = p_status where id = p_id;
  elsif p_type = 'plan' then update public.evangelism_plans set status = p_status where id = p_id;
  elsif p_type = 'campaign' then update public.evangelism_campaigns set status = p_status where id = p_id;
  elsif p_type = 'mission' then update public.mission_projects set status = p_status where id = p_id;
  end if;
  perform set_config('app.evangelism_flow', 'off', true);
end $$;

-- What a mission must have before anyone is asked to approve it. Returns the first thing missing, or null.
create function app.mission_missing(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when m.leader_person_id is null then 'a mission needs its leader'
    when nullif(btrim(coalesce(m.emergency_plan, '')), '') is null then 'a mission needs its emergency plan'
    when exists (select 1 from public.mission_participants p where p.mission_id = m.id and p.is_minor) and not m.minors_involved then 'minors take part: declare it'
    when m.minors_involved and nullif(btrim(coalesce(m.safeguarding_note, '')), '') is null then 'a mission with minors needs its safeguarding arrangements'
    when m.minors_involved and not exists (select 1 from public.mission_participants p where p.mission_id = m.id and p.safeguarding_checked and not p.is_minor)
      then 'a mission with minors needs at least one vetted adult'
  end
  from public.mission_projects m where m.id = p_id
$$;
revoke all on function app.mission_missing(uuid) from public;

create or replace function public.evangelism_submit(p_type text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o record; v_missing text;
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
  if p_type = 'mission' then
    v_missing := app.mission_missing(p_id);
    if v_missing is not null then raise exception '%', v_missing using errcode = '23514'; end if;
  end if;
  perform app.evangelism_set_status(p_type, p_id, 'submitted');
  insert into public.evangelism_approvals (organization_id, object_type, object_id, decision, actor, actor_name) values (o.org, p_type, p_id, 'submitted', (select auth.uid()), app.my_name());
end $$;

create or replace function public.evangelism_decide(p_type text, p_id uuid, p_decision text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare o record; v_missing text;
begin
  select * into o from app.evangelism_object(p_type, p_id);
  if o.org is null then raise exception 'not found' using errcode = '42501'; end if;
  if p_decision in ('approved', 'returned') then
    if not (o.org = any (app.permission_org_ids('evangelism.approve'))) then raise exception 'not allowed' using errcode = '42501'; end if;
    if o.status <> 'submitted' then raise exception 'this plan is not waiting for a decision' using errcode = '23514'; end if;
    if p_decision = 'returned' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the reason' using errcode = '23514'; end if;
    -- The team may have changed since submission: a mission is approved only if it still meets the safeguards.
    if p_decision = 'approved' and p_type = 'mission' then
      v_missing := app.mission_missing(p_id);
      if v_missing is not null then raise exception '%', v_missing using errcode = '23514'; end if;
    end if;
  elsif p_decision in ('completed', 'cancelled') and p_type in ('campaign', 'mission') then
    if not (o.branch = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
    if (p_decision = 'completed' and o.status <> 'approved') or (p_decision = 'cancelled' and o.status in ('completed', 'cancelled')) then
      raise exception 'not possible from this state' using errcode = '23514';
    end if;
    if nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'give the evaluation or the reason' using errcode = '23514'; end if;
    if p_decision = 'completed' then
      perform set_config('app.evangelism_flow', 'on', true);
      if p_type = 'campaign' then update public.evangelism_campaigns set evaluation = left(btrim(p_note), 4000), online_form = false where id = p_id;
      else update public.mission_projects set evaluation = left(btrim(p_note), 4000) where id = p_id;
      end if;
      perform set_config('app.evangelism_flow', 'off', true);
    elsif p_type = 'campaign' then
      perform set_config('app.evangelism_flow', 'on', true);
      update public.evangelism_campaigns set online_form = false where id = p_id;
      perform set_config('app.evangelism_flow', 'off', true);
    end if;
  else
    raise exception 'unknown decision' using errcode = '23514';
  end if;
  perform app.evangelism_set_status(p_type, p_id, p_decision);
  insert into public.evangelism_approvals (organization_id, object_type, object_id, decision, note, actor, actor_name)
  values (o.org, p_type, p_id, p_decision, nullif(left(btrim(coalesce(p_note, '')), 1000), ''), (select auth.uid()), app.my_name());
end $$;

-- A mission asks finance for money, like a campaign.
create function public.mission_submit_request(p_mission uuid, p_subject text, p_beneficiary text, p_currency text, p_amount numeric, p_due_on date, p_justification text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare m public.mission_projects; a public.fin_accounts; v_id uuid;
begin
  select * into m from public.mission_projects where id = p_mission;
  if not found or not (m.branch_id = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if m.status <> 'approved' then raise exception 'the mission is not approved' using errcode = '23514'; end if;
  select x.* into a from public.fin_accounts x
  where x.organization_id = m.organization_id and x.archived_at is null and x.kind <> 'project' and x.branch_id = m.branch_id
  order by (x.kind = 'cash') desc, x.created_at limit 1;
  if not found then raise exception 'finance has no account for this branch' using errcode = '23514'; end if;
  v_id := app.fin_open_request(a, 'ponctuelle', 'prog', '[' || left(m.title, 60) || '] ' || p_subject, p_beneficiary, p_currency, p_amount, p_due_on, p_justification, null, false);
  update public.fin_requests set mission_id = m.id where id = v_id;
  return v_id;
end $$;

-- One mission's figures. Money only for its coordinators.
create function public.mission_summary(p_mission uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not (p_mission = any (app.mission_read_ids())) then null else jsonb_build_object(
    'participants', (select count(*) from public.mission_participants p where p.mission_id = p_mission),
    'confirmed', (select count(*) from public.mission_participants p where p.mission_id = p_mission and p.confirmed),
    'minors', (select count(*) from public.mission_participants p where p.mission_id = p_mission and p.is_minor),
    'vetted', (select count(*) from public.mission_participants p where p.mission_id = p_mission and p.safeguarding_checked),
    'reports', (select count(*) from public.mission_reports r where r.mission_id = p_mission),
    'reached', (select coalesce(sum(r.people_reached), 0) from public.mission_reports r where r.mission_id = p_mission),
    'missing', app.mission_missing(p_mission),
    'committed_usd', (select coalesce(round(sum(app.fin_usd(f.organization_id, f.amount, f.currency, f.created_at::date)), 2), 0) from public.fin_requests f where f.mission_id = p_mission and f.status in ('in_progress', 'authorized')),
    'paid_usd', (select coalesce(round(sum(app.fin_usd(f.organization_id, f.amount, f.currency, coalesce(f.paid_on, f.created_at::date))), 2), 0) from public.fin_requests f where f.mission_id = p_mission and f.status = 'paid'),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('reference', f.reference, 'subject', f.subject, 'amount', f.amount, 'currency', f.currency, 'status', f.status) order by f.created_at desc), '[]'::jsonb)
                 from public.fin_requests f where f.mission_id = p_mission and exists (select 1 from public.mission_projects m where m.id = p_mission and m.branch_id = any (app.branch_ids('evangelism.manage'))))
  ) end
$$;

-- ---------------------------------------------------------------------------
-- Prayer: participation in numbers only
-- ---------------------------------------------------------------------------
create function public.prayer_campaign_summary(p_campaign uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when not exists (select 1 from public.prayer_campaigns c where c.id = p_campaign and c.organization_id = any (app.org_ids())) then null else jsonb_build_object(
    'participants', (select count(distinct k.person_id) from public.prayer_commitments k where k.prayer_campaign_id = p_campaign),
    'commitments', (select count(*) from public.prayer_commitments k where k.prayer_campaign_id = p_campaign),
    'prayed', (select count(*) from public.prayer_commitments k where k.prayer_campaign_id = p_campaign and k.prayed),
    'requests', (select count(*) from public.prayer_requests r where r.prayer_campaign_id = p_campaign),
    'by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'commitments', n, 'prayed', p) order by d), '[]'::jsonb)
               from (select k.slot_on d, count(*) n, count(*) filter (where k.prayed) p from public.prayer_commitments k where k.prayer_campaign_id = p_campaign group by 1) x)
  ) end
$$;

-- ---------------------------------------------------------------------------
-- Digital: the online response form
-- ---------------------------------------------------------------------------
-- A coordinator opens or closes the online form of an approved campaign. Opening it gives the campaign its public code.
create function public.evangelism_set_online_form(p_campaign uuid, p_open boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare c public.evangelism_campaigns; v_code text;
begin
  select * into c from public.evangelism_campaigns where id = p_campaign for update;
  if not found or not (c.branch_id = any (app.branch_ids('evangelism.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_open and c.status <> 'approved' then raise exception 'the campaign is not approved' using errcode = '23514'; end if;
  v_code := c.public_code;
  if p_open and v_code is null then
    loop
      v_code := lower(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 8));
      exit when not exists (select 1 from public.evangelism_campaigns x where x.public_code = v_code);
    end loop;
  end if;
  perform set_config('app.evangelism_flow', 'on', true);
  update public.evangelism_campaigns set online_form = p_open, public_code = v_code where id = c.id;
  perform set_config('app.evangelism_flow', 'off', true);
  return v_code;
end $$;

-- What a visitor sees before answering. Nothing about any response.
create function public.public_campaign_form(p_slug text, p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', c.title, 'theme', c.theme, 'bible_refs', c.bible_refs, 'description', c.description, 'ends_on', c.ends_on,
                            'open', c.status = 'approved' and c.online_form and current_date between c.starts_on and c.ends_on)
  from public.evangelism_campaigns c join public.organizations o on o.id = c.organization_id
  where o.slug = lower(btrim(coalesce(p_slug, ''))) and o.status = 'active' and app._module_enabled(o.id, 'ministries')
    and c.public_code = lower(btrim(coalesce(p_code, ''))) and c.online_form and c.status in ('approved', 'completed')
$$;

-- A visitor answers. Contact details only with consent, never for a minor; floods are refused.
create function public.submit_gospel_response(p_slug text, p_code text, p_name text, p_requests text[], p_consent boolean, p_phone text, p_email text,
  p_channel text, p_language text, p_age_band text, p_prayer text, p_referral text, p_trap text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c        public.evangelism_campaigns;
  v_name   text := nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:space:]]+', ' ', 'g')), '');
  v_phone  text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email  text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_prayer text := nullif(btrim(coalesce(p_prayer, '')), '');
  v_age    text := coalesce(nullif(p_age_band, ''), 'unknown');
  v_consent boolean := coalesce(p_consent, false);
begin
  select c0.* into c from public.evangelism_campaigns c0 join public.organizations o on o.id = c0.organization_id
  where o.slug = lower(btrim(coalesce(p_slug, ''))) and o.status = 'active' and app._module_enabled(o.id, 'ministries')
    and c0.public_code = lower(btrim(coalesce(p_code, '')));
  if not found or not c.online_form or c.status <> 'approved' or current_date not between c.starts_on and c.ends_on then
    raise exception 'form_closed' using errcode = '22023';
  end if;
  -- A filled hidden field means a robot: accept silently, keep nothing.
  if nullif(btrim(coalesce(p_trap, '')), '') is not null then return; end if;

  if p_requests is null or cardinality(p_requests) = 0 or cardinality(p_requests) > 4 or not (p_requests <@ array['prayer', 'information', 'decision', 'follow_up']) then
    raise exception 'invalid_requests' using errcode = '22023';
  end if;
  if v_age not in ('adult', 'minor', 'unknown') then raise exception 'invalid_age' using errcode = '22023'; end if;
  if v_name is not null and (length(v_name) < 2 or length(v_name) > 120 or v_name ~ '[[:cntrl:]]') then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_prayer is not null and (length(v_prayer) > 1000 or v_prayer ~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]') then raise exception 'invalid_prayer' using errcode = '22023'; end if;
  if p_channel is not null and p_channel not in ('phone', 'sms', 'whatsapp', 'email', 'visit') then raise exception 'invalid_channel' using errcode = '22023'; end if;
  if p_language is not null and p_language not in ('fr', 'en', 'sw', 'ln', 'lu', 'kg', 'other') then raise exception 'invalid_language' using errcode = '22023'; end if;
  if p_referral is not null and p_referral not in ('website', 'facebook', 'whatsapp', 'youtube', 'instagram', 'tiktok', 'radio', 'friend', 'other') then
    raise exception 'invalid_referral' using errcode = '22023';
  end if;
  -- A minor cannot give a guardian's consent online: no follow-up and no contact details are kept.
  if v_age = 'minor' then v_consent := false; end if;
  if not v_consent then v_phone := null; v_email := null; end if;
  if v_consent then
    if v_email is not null and (length(v_email) > 200 or v_email !~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$') then
      raise exception 'invalid_email' using errcode = '22023';
    end if;
    if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 ().-]{5,30}$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
    if v_phone is null and v_email is null then raise exception 'contact_required' using errcode = '22023'; end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('gospel_online:' || c.id::text, 0));
  if (select count(*) from public.gospel_responses r where r.campaign_id = c.id and r.source = 'online' and r.created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.gospel_responses r where r.campaign_id = c.id and r.source = 'online' and r.created_at > now() - interval '1 day') >= 500
     or ((v_phone is not null or v_email is not null) and (select count(*) from public.gospel_responses r where r.campaign_id = c.id and r.source = 'online'
            and r.created_at > now() - interval '10 minutes' and ((v_phone is not null and r.phone = v_phone) or (v_email is not null and r.email = v_email))) >= 2) then
    raise exception 'too_many_requests' using errcode = 'PT429';
  end if;

  perform set_config('app.evangelism_flow', 'on', true);
  insert into public.gospel_responses (organization_id, branch_id, reference, campaign_id, requests, full_name, phone, email, channel, language, age_band,
                                       consent_follow_up, prayer_request, client_ref, source, referral_source)
  values (c.organization_id, c.branch_id, 'pending', c.id, p_requests, v_name, v_phone, v_email, case when v_consent then p_channel end, p_language, v_age,
          v_consent, v_prayer, gen_random_uuid(), 'online', p_referral);
  perform set_config('app.evangelism_flow', 'off', true);
end $$;

-- ---------------------------------------------------------------------------
-- Dashboard: adds missions, prayer, online responses, volunteers and repeated contacts
-- ---------------------------------------------------------------------------
create or replace function public.evangelism_dashboard(p_organization_id uuid, p_year integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  with b as (select x.id from public.branches x where x.organization_id = p_organization_id and x.id = any (app.branch_ids('evangelism.view'))),
       c as (select * from public.evangelism_campaigns x where x.organization_id = p_organization_id and x.branch_id in (select id from b)),
       a as (select x.* from public.outreach_activities x join c on c.id = x.campaign_id where extract(year from x.activity_on) = p_year),
       r as (select x.* from public.gospel_responses x where x.organization_id = p_organization_id and x.branch_id in (select id from b) and extract(year from x.responded_on) = p_year),
       m as (select x.* from public.mission_projects x where x.organization_id = p_organization_id and x.branch_id in (select id from b) and extract(year from x.starts_on) = p_year),
       pc as (select x.* from public.prayer_campaigns x where x.organization_id = p_organization_id and (x.branch_id is null or x.branch_id in (select id from b)) and extract(year from x.starts_on) = p_year)
  select case when not exists (select 1 from b) then null else jsonb_build_object(
    'campaigns', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from c where extract(year from c.starts_on) = p_year group by status) x),
    'reached', (select coalesce(sum(people_reached), 0) from a),
    'prayers', (select coalesce(sum(prayers), 0) from a),
    'info_requests', (select coalesce(sum(info_requests), 0) from a),
    'decisions_reported', (select coalesce(sum(decisions), 0) from a),
    'activities', (select count(*) from a),
    'reporters', (select count(distinct reported_by) from a),
    'responses', (select count(*) from r),
    'online', (select count(*) from r where source = 'online'),
    'by_source', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(referral_source, 'other') k, count(*) n from r where source = 'online' group by 1) x),
    'responses_by_request', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select unnest(requests) k, count(*) n from r group by 1) x),
    'consented', (select count(*) from r where consent_follow_up or consent_withdrawn_at is not null),
    'assigned', (select count(*) from r where worker_person_id is not null),
    'contacted', (select count(*) from r where follow_up_status in ('contacted', 'scheduled', 'discipleship_invited', 'discipleship_started', 'connected')
                                           or (follow_up_status in ('paused', 'closed') and exists (select 1 from public.follow_up_interactions i where i.response_id = r.id and i.kind <> 'attempt'))),
    'interactions', (select count(*) from public.follow_up_interactions i join r on r.id = i.response_id),
    'discipleship', (select count(distinct d.response_id) from public.discipleship_referrals d join r on r.id = d.response_id),
    'discipleship_started', (select count(*) from r where follow_up_status = 'discipleship_started'),
    'connected', (select count(*) from r where follow_up_status = 'connected'),
    'withdrawn', (select count(*) from r where consent_withdrawn_at is not null),
    'awaiting', (select count(*) from public.gospel_responses x where x.organization_id = p_organization_id and x.branch_id in (select id from b) and x.follow_up_status = 'awaiting_assignment'),
    'overdue', (select count(*) from public.gospel_responses x where x.organization_id = p_organization_id and x.branch_id in (select id from b)
                and x.follow_up_status in ('assigned', 'first_contact_pending', 'scheduled') and x.due_on < current_date),
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', mo, 'reached', coalesce((select sum(people_reached) from a where extract(month from a.activity_on) = mo), 0),
                                                             'responses', (select count(*) from r where extract(month from r.responded_on) = mo)) order by mo), '[]'::jsonb) from generate_series(1, 12) mo),
    'by_branch', (select coalesce(jsonb_agg(jsonb_build_object('branch_id', bb.id, 'reached', coalesce((select sum(a.people_reached) from a join c on c.id = a.campaign_id where c.branch_id = bb.id), 0),
                                                              'responses', (select count(*) from r where r.branch_id = bb.id))), '[]'::jsonb) from b bb),
    'spent_usd', (select coalesce(round(sum(app.fin_usd(f.organization_id, f.amount, f.currency, coalesce(f.paid_on, f.created_at::date))), 2), 0)
                  from public.fin_requests f where f.status = 'paid' and extract(year from coalesce(f.paid_on, f.created_at::date)) = p_year
                    and (f.campaign_id in (select id from c) or f.mission_id in (select x.id from public.mission_projects x where x.organization_id = p_organization_id and x.branch_id in (select id from b)))),
    'missions', jsonb_build_object(
      'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from m group by status) x),
      'participants', (select count(*) from public.mission_participants p join m on m.id = p.mission_id),
      'reached', (select coalesce(sum(mr.people_reached), 0) from public.mission_reports mr join m on m.id = mr.mission_id)),
    'prayer', jsonb_build_object(
      'campaigns', (select count(*) from pc),
      'participants', (select count(distinct k.person_id) from public.prayer_commitments k join pc on pc.id = k.prayer_campaign_id),
      'commitments', (select count(*) from public.prayer_commitments k join pc on pc.id = k.prayer_campaign_id),
      'prayed', (select count(*) from public.prayer_commitments k join pc on pc.id = k.prayer_campaign_id where k.prayed)),
    'strategy', (select jsonb_build_object('id', s.id, 'title', s.title, 'status', s.status, 'target_reached', s.target_reached, 'target_responses', s.target_responses, 'target_followed', s.target_followed)
                 from public.evangelism_strategies s where s.organization_id = p_organization_id and s.year = p_year)
  ) end
$$;

-- Names (no contact details) of the people named on campaigns and missions, for those who oversee evangelism there.
create function public.evangelism_person_names(p_organization_id uuid, p_ids uuid[])
returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, concat_ws(' ', p.first_name, p.last_name)
  from public.persons p
  where p.organization_id = p_organization_id and p.id = any (p_ids[1:500])
    and exists (select 1 from public.branches b where b.organization_id = p_organization_id and b.id = any (app.branch_ids('evangelism.view')))
$$;

-- People with a login who may be given a follow-up, for coordinators choosing a worker.
create function public.evangelism_workers(p_organization_id uuid)
returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, concat_ws(' ', p.first_name, p.last_name)
  from public.persons p
  where p.organization_id = p_organization_id and p.archived_at is null and p.profile_id is not null
    and exists (select 1 from public.branches b where b.organization_id = p_organization_id and b.id = any (app.branch_ids('evangelism.manage')))
  order by p.last_name, p.first_name limit 500
$$;

revoke all on function public.mission_submit_request(uuid, text, text, text, numeric, date, text), public.mission_summary(uuid), public.prayer_campaign_summary(uuid),
  public.evangelism_set_online_form(uuid, boolean), public.evangelism_person_names(uuid, uuid[]), public.evangelism_workers(uuid), public.public_campaign_form(text, text),
  public.submit_gospel_response(text, text, text, text[], boolean, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.mission_submit_request(uuid, text, text, text, numeric, date, text), public.mission_summary(uuid), public.prayer_campaign_summary(uuid),
  public.evangelism_set_online_form(uuid, boolean), public.evangelism_person_names(uuid, uuid[]), public.evangelism_workers(uuid) to authenticated;
grant execute on function public.public_campaign_form(text, text), public.submit_gospel_response(text, text, text, text[], boolean, text, text, text, text, text, text, text, text)
  to anon, authenticated;
