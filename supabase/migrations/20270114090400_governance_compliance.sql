-- Division 12 · Church Intelligence & Governance · 05 · compliance, risk and asset governance.
-- Compliance: obligations the church records for its own jurisdiction (nothing is
-- pre-filled: the platform invents no legal requirement), their checks, retention
-- rules, periodic access reviews. Risks: likelihood × impact, mitigation, owner,
-- reviews. Assets: buildings, land, vehicles, equipment and infrastructure, linked
-- when useful to a Division 02 room or equipment so its bookings and maintenance
-- stay where they are. Writes go through the functions of 20270114090500.

create table public.gov_settings (
  organization_id       uuid primary key references public.organizations (id),
  jurisdiction          text check (jurisdiction is null or char_length(jurisdiction) <= 120),
  access_review_months  integer not null default 6 check (access_review_months between 1 and 36),
  alert_days            integer not null default 30 check (alert_days between 7 and 180),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid,
  updated_by            uuid
);

create table public.gov_compliance_items (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid,
  jurisdiction      text check (jurisdiction is null or char_length(jurisdiction) <= 120),
  area              text not null check (area in ('registration', 'tax', 'labour', 'data_protection', 'safeguarding', 'health_safety', 'property',
                                                  'finance', 'insurance', 'other')),
  title             text not null check (char_length(btrim(title)) between 2 and 200),
  requirement       text check (requirement is null or char_length(requirement) <= 4000),
  authority         text check (authority is null or char_length(authority) <= 160),
  legal_reference   text check (legal_reference is null or char_length(legal_reference) <= 300),
  frequency         text not null check (frequency in ('once', 'monthly', 'quarterly', 'yearly', 'every_two_years', 'as_needed')),
  owner_person_id   uuid,
  next_due_on       date,
  last_done_on      date,
  status            text not null default 'pending' check (status in ('pending', 'compliant', 'non_compliant', 'not_applicable', 'retired')),
  document_id       uuid,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, owner_person_id) references public.persons (organization_id, id),
  foreign key (organization_id, document_id) references public.gov_documents (organization_id, id)
);
create index gov_compliance_items_org_idx on public.gov_compliance_items (organization_id, status, next_due_on);

-- Checks of an obligation, and reviews of a policy document. Append-only.
create table public.gov_compliance_checks (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  item_id          uuid,
  document_id      uuid,
  done_on          date not null,
  result           text not null check (result in ('compliant', 'non_compliant', 'reviewed', 'not_applicable')),
  note             text check (note is null or char_length(note) <= 2000),
  evidence_document_id uuid,
  by_name          text not null,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, item_id) references public.gov_compliance_items (organization_id, id),
  foreign key (organization_id, document_id) references public.gov_documents (organization_id, id),
  foreign key (organization_id, evidence_document_id) references public.gov_documents (organization_id, id),
  check ((item_id is null) <> (document_id is null))
);
create index gov_compliance_checks_item_idx on public.gov_compliance_checks (item_id, done_on desc);
create index gov_compliance_checks_doc_idx on public.gov_compliance_checks (document_id, done_on desc);

create table public.gov_retention_rules (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  data_category    text not null check (data_category in ('members', 'visitors', 'giving', 'finance', 'pastoral', 'social', 'hr', 'academy', 'events',
                                                          'communications', 'evangelism', 'governance', 'audit', 'other')),
  description      text check (description is null or char_length(description) <= 300),
  keep_years       integer check (keep_years between 0 and 100),
  keep_rule        text check (keep_rule is null or char_length(keep_rule) <= 300),
  after_period     text not null check (after_period in ('review', 'archive', 'anonymise', 'delete', 'keep')),
  basis            text check (basis is null or char_length(basis) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, data_category, description),
  check (keep_years is not null or keep_rule is not null)
);

create table public.gov_access_reviews (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  reviewed_at      timestamptz not null default now(),
  by_name          text not null,
  by_profile_id    uuid,
  assignments      integer not null,
  snapshot         jsonb not null,
  removed          integer not null default 0,
  note             text check (note is null or char_length(note) <= 2000)
);
create index gov_access_reviews_org_idx on public.gov_access_reviews (organization_id, reviewed_at desc);

create table public.gov_risks (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  branch_id          uuid,
  reference          text not null check (reference ~ '^RSK-[0-9]{4}-[0-9]{3}$'),
  title              text not null check (char_length(btrim(title)) between 2 and 200),
  description        text check (description is null or char_length(description) <= 4000),
  category           text not null check (category in ('financial', 'operational', 'legal', 'safeguarding', 'reputational', 'health_safety', 'technology',
                                                       'strategic', 'property', 'people', 'other')),
  likelihood         integer not null check (likelihood between 1 and 5),
  impact             integer not null check (impact between 1 and 5),
  score              integer generated always as (likelihood * impact) stored,
  mitigation         text check (mitigation is null or char_length(mitigation) <= 4000),
  owner_person_id    uuid,
  review_on          date,
  status             text not null default 'open' check (status in ('open', 'mitigating', 'accepted', 'closed')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, reference),
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, owner_person_id) references public.persons (organization_id, id)
);
create index gov_risks_org_idx on public.gov_risks (organization_id, status, score desc);

create table public.gov_risk_reviews (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  risk_id          uuid not null,
  reviewed_on      date not null,
  likelihood       integer not null check (likelihood between 1 and 5),
  impact           integer not null check (impact between 1 and 5),
  status           text not null,
  note             text check (note is null or char_length(note) <= 2000),
  by_name          text not null,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, risk_id) references public.gov_risks (organization_id, id)
);
create index gov_risk_reviews_risk_idx on public.gov_risk_reviews (risk_id, reviewed_on desc);

create table public.gov_assets (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  branch_id          uuid,
  reference          text not null check (reference ~ '^AST-[0-9]{4}$'),
  category           text not null check (category in ('building', 'land', 'vehicle', 'equipment', 'infrastructure', 'furniture', 'technology', 'other')),
  name               text not null check (char_length(btrim(name)) between 2 and 160),
  description        text check (description is null or char_length(description) <= 2000),
  location           text check (location is null or char_length(location) <= 300),
  ownership          text not null default 'owned' check (ownership in ('owned', 'leased', 'donated', 'loaned', 'disputed', 'other')),
  title_reference    text check (title_reference is null or char_length(title_reference) <= 200),
  acquired_on        date,
  value              numeric(14, 2) check (value is null or value >= 0),
  currency           text check (currency in ('USD', 'CDF')),
  valued_on          date,
  insurance_expires_on date,
  condition          text not null default 'good' check (condition in ('good', 'fair', 'poor', 'out_of_service')),
  status             text not null default 'in_use' check (status in ('in_use', 'in_store', 'under_repair', 'disposed')),
  responsible_person_id uuid,
  resource_id        uuid,
  ownership_document_id uuid,
  disposed_on        date,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, reference),
  unique (organization_id, id),
  unique (resource_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, responsible_person_id) references public.persons (organization_id, id),
  foreign key (organization_id, resource_id) references public.resources (organization_id, id),
  foreign key (organization_id, ownership_document_id) references public.gov_documents (organization_id, id),
  check ((value is null) = (currency is null)),
  check ((status = 'disposed') = (disposed_on is not null))
);
create index gov_assets_org_idx on public.gov_assets (organization_id, category, status);

create table public.gov_asset_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  asset_id         uuid not null,
  kind             text not null check (kind in ('maintenance', 'inspection', 'valuation', 'insurance', 'ownership', 'incident', 'disposal', 'note')),
  occurred_on      date not null,
  description      text not null check (char_length(btrim(description)) between 2 and 2000),
  cost             numeric(14, 2) check (cost is null or cost >= 0),
  currency         text check (currency in ('USD', 'CDF')),
  by_name          text not null,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, asset_id) references public.gov_assets (organization_id, id),
  check ((cost is null) = (currency is null))
);
create index gov_asset_events_asset_idx on public.gov_asset_events (asset_id, occurred_on desc);

do $$
declare t text;
begin
  foreach t in array array['gov_settings', 'gov_compliance_items', 'gov_compliance_checks', 'gov_retention_rules', 'gov_access_reviews', 'gov_risks',
                           'gov_risk_reviews', 'gov_assets', 'gov_asset_events']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger %I before insert or update or delete on public.%I for each row execute function app.gov_flow_guard()', t || '_guard', t);
  end loop;
  foreach t in array array['gov_compliance_checks', 'gov_access_reviews', 'gov_risk_reviews', 'gov_asset_events']
  loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function app.append_only()', t || '_append_only', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function app.append_only()', t || '_no_truncate', t);
  end loop;
  foreach t in array array['gov_settings', 'gov_compliance_items', 'gov_retention_rules', 'gov_risks', 'gov_assets']
  loop
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;

-- Who reads: governance.view / manage / approve for the church; asset registers also
-- facilities.view for the branches it covers. Access reviews: access.view.
create policy gov_settings_select on public.gov_settings for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('governance.view') || app.permission_org_ids('governance.manage') || app.permission_org_ids('governance.approve'))::uuid[]));
create policy gov_compliance_items_select on public.gov_compliance_items for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('governance.view') || app.permission_org_ids('governance.manage') || app.permission_org_ids('governance.approve'))::uuid[]));
create policy gov_compliance_checks_select on public.gov_compliance_checks for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('governance.view') || app.permission_org_ids('governance.manage') || app.permission_org_ids('governance.approve'))::uuid[]));
create policy gov_retention_rules_select on public.gov_retention_rules for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('governance.view') || app.permission_org_ids('governance.manage')
                                  || app.permission_org_ids('governance.approve') || app.permission_org_ids('privacy.manage'))::uuid[]));
create policy gov_access_reviews_select on public.gov_access_reviews for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('access.view'))::uuid[]));
create policy gov_risks_select on public.gov_risks for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('governance.view') || app.permission_org_ids('governance.manage') || app.permission_org_ids('governance.approve'))::uuid[]));
create policy gov_risk_reviews_select on public.gov_risk_reviews for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('governance.view') || app.permission_org_ids('governance.manage') || app.permission_org_ids('governance.approve'))::uuid[]));
create policy gov_assets_select on public.gov_assets for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('governance.view') || app.permission_org_ids('governance.manage') || app.permission_org_ids('governance.approve'))::uuid[])
         or branch_id = any ((select app.branch_ids('facilities.view') || app.branch_ids('facilities.manage'))::uuid[]));
create policy gov_asset_events_select on public.gov_asset_events for select to authenticated
  using (exists (select 1 from public.gov_assets a where a.id = gov_asset_events.asset_id));
