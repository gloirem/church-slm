-- Phase 1 foundation · 06 · consent, audit and access logs. Design §4, §7.2, §7.3.

-- Append-only. Current state = latest row per (person_id, purpose, channel).
-- Purposes foreseen by the design: membership_processing, visitor_followup,
-- pastoral_contact, reading_progress_visibility, photo_use, marketing (kept as
-- data, not a CHECK, until counsel confirms the list).
create table public.consent_records (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  person_id       uuid not null,
  purpose         text not null check (purpose ~ '^[a-z][a-z0-9_]*$'),
  channel         text check (channel in ('in_app', 'email', 'sms', 'whatsapp', 'push')),
  status          text not null check (status in ('granted', 'withdrawn')),
  captured_via    text not null check (captured_via in ('self_service', 'paper_form', 'verbal', 'import')),
  policy_version  text not null,
  recorded_at     timestamptz not null default now(),
  recorded_by     uuid references public.profiles (id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index consent_records_org_idx    on public.consent_records (organization_id);
create index consent_records_latest_idx on public.consent_records (person_id, purpose, channel, recorded_at desc);

-- Append-only change history, written only by the app.audit() trigger.
-- organization_id null = platform event. No foreign keys: the log must never
-- block, or be altered by, changes to the rows it describes.
-- Not partitioned yet (design recommends monthly partitions) — see README.
create table public.audit_logs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid,
  actor_profile_id uuid,
  action           text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name       text not null,
  row_id           uuid,
  changed_columns  text[],
  old_values       jsonb,
  new_values       jsonb,
  request_id       text,
  ip               inet,
  occurred_at      timestamptz not null default now()
);
create index audit_logs_row_idx   on public.audit_logs (organization_id, table_name, row_id);
create index audit_logs_org_idx   on public.audit_logs (organization_id, occurred_at);
create index audit_logs_actor_idx on public.audit_logs (actor_profile_id, occurred_at);

-- Logins, failed logins, exports, sensitive reads, break-glass sessions.
-- Written server-side only (Edge Functions / vetted RPCs); append-only.
create table public.access_logs (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid,
  profile_id      uuid,
  event           text not null check (event in ('login', 'login_failed', 'logout', 'export', 'sensitive_read', 'break_glass')),
  detail          jsonb,
  ip              inet,
  user_agent      text,
  occurred_at     timestamptz not null default now()
);
create index access_logs_org_idx     on public.access_logs (organization_id, occurred_at);
create index access_logs_profile_idx on public.access_logs (profile_id, occurred_at);

create trigger consent_records_append_only before update or delete on public.consent_records
  for each row execute function app.append_only();
create trigger consent_records_no_truncate before truncate on public.consent_records
  for each statement execute function app.append_only();
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function app.append_only();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function app.append_only();
create trigger access_logs_append_only before update or delete on public.access_logs
  for each row execute function app.append_only();
create trigger access_logs_no_truncate before truncate on public.access_logs
  for each statement execute function app.append_only();
