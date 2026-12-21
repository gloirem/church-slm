-- Division 12 · Church Intelligence & Governance · 01 · data-protection requests.
-- A person may ask the church what it holds about them, to correct it, to delete
-- it, to stop a use of it or to withdraw a consent. Each request is numbered, has
-- a 30-day due date, and nothing is answered before the requester's identity is
-- checked. Deletion is never automatic: the officer records the decision and acts
-- in the division concerned. Writes go through the functions of 20270114090100.

create table public.gov_dp_requests (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id),
  number                  text not null check (number ~ '^DPR-[0-9]{4}-[0-9]{5}$'),
  person_id               uuid,
  profile_id              uuid references public.profiles (id),
  requester_name          text not null check (char_length(btrim(requester_name)) between 2 and 160),
  contact                 text check (contact is null or char_length(contact) <= 200),
  kind                    text not null check (kind in ('access', 'correction', 'deletion', 'objection', 'consent_withdrawal', 'other')),
  details                 text check (details is null or char_length(details) <= 4000),
  channel                 text not null check (channel in ('self_service', 'in_person', 'email', 'letter', 'phone')),
  received_on             date not null default current_date,
  due_on                  date not null,
  status                  text not null default 'received'
                            check (status in ('received', 'in_review', 'waiting_requester', 'completed', 'refused', 'withdrawn')),
  identity_checked_at     timestamptz,
  identity_checked_by_name text,
  identity_method         text check (identity_method is null or char_length(identity_method) between 3 and 200),
  outcome                 text check (outcome is null or char_length(outcome) <= 4000),
  refusal_reason          text check (refusal_reason is null or char_length(refusal_reason) <= 1000),
  decided_at              timestamptz,
  decided_by_name         text,
  export_count            integer not null default 0,
  last_export_at          timestamptz,
  recorded_by_name        text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid,
  updated_by              uuid,
  unique (organization_id, number),
  unique (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check (due_on >= received_on),
  check (status <> 'completed' or outcome is not null),
  check (status <> 'refused' or refusal_reason is not null),
  check ((identity_checked_at is null) = (identity_method is null))
);
create index gov_dp_requests_org_idx on public.gov_dp_requests (organization_id, status, due_on);
create index gov_dp_requests_person_idx on public.gov_dp_requests (person_id);
create index gov_dp_requests_profile_idx on public.gov_dp_requests (profile_id);

-- The history of a request, written only by its functions. Append-only.
create table public.gov_dp_events (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  request_id      uuid not null,
  action          text not null check (action in ('received', 'review', 'identity', 'wait', 'resume', 'note', 'export', 'complete', 'refuse', 'withdraw')),
  note            text check (note is null or char_length(note) <= 4000),
  by_name         text not null,
  by_profile_id   uuid,
  occurred_at     timestamptz not null default now(),
  foreign key (organization_id, request_id) references public.gov_dp_requests (organization_id, id)
);
create index gov_dp_events_request_idx on public.gov_dp_events (request_id, occurred_at);

alter table public.gov_dp_requests enable row level security;
alter table public.gov_dp_events enable row level security;
grant all on public.gov_dp_requests, public.gov_dp_events to service_role;
grant select on public.gov_dp_requests, public.gov_dp_events to authenticated;

create trigger gov_dp_requests_lock_tenant before update on public.gov_dp_requests for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.gov_dp_requests for each row execute function app.stamp();
create trigger gov_dp_events_lock_tenant before update on public.gov_dp_events for each row execute function app.lock_tenant_key();
create trigger gov_dp_events_append_only before update or delete on public.gov_dp_events for each row execute function app.append_only();
create trigger gov_dp_events_no_truncate before truncate on public.gov_dp_events for each statement execute function app.append_only();

create function app.gov_flow_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.gov_flow', true), '') <> 'on' then
    raise exception 'this record changes through its own actions' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
revoke all on function app.gov_flow_guard() from public;
create trigger gov_dp_requests_guard before insert or update or delete on public.gov_dp_requests for each row execute function app.gov_flow_guard();
create trigger gov_dp_events_guard before insert on public.gov_dp_events for each row execute function app.gov_flow_guard();

create function app.gov_flow(p_on boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform set_config('app.gov_flow', case when p_on then 'on' else 'off' end, true);
end $$;
revoke all on function app.gov_flow(boolean) from public;

-- The request's words and the requester's contact are personal data; the
-- general audit log (append-only, read by administrators) keeps only the facts.
create trigger audit after insert or update or delete on public.gov_dp_requests
  for each row execute function app.audit('requester_name', 'contact', 'details', 'outcome', 'refusal_reason', 'identity_method');

-- Read: the church's data-protection officers. A requester follows their own
-- requests through public.gov_my_dp_requests (status and answer, not the notes).
create policy gov_dp_requests_select on public.gov_dp_requests for select to authenticated
  using ((select app.is_active()) and organization_id = any ((select app.permission_org_ids('privacy.manage'))::uuid[]));
create policy gov_dp_events_select on public.gov_dp_events for select to authenticated
  using ((select app.is_active()) and organization_id = any ((select app.permission_org_ids('privacy.manage'))::uuid[]));
