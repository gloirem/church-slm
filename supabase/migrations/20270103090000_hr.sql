-- EYANO Church OS · Division 10, people and human resources administration.
-- Staff files are kept apart from membership (an optional link to a person record),
-- with organisation structure, recruitment, contracts, leave and attendance,
-- performance, training (linked to the Academy) and payroll support.
--
-- Who sees what (owner's decision, 20 Dec 2026):
--   hr.view    staff files and structure of the branches held (no pay, no confidential documents);
--   hr.manage  everything HR except pay: staff files, contracts, documents, recruitment, leave, reviews;
--   hr.payroll salaries, components, payroll runs, payslips, pay documents (church-wide only);
--   hr.approve appointments and payroll runs (senior pastor).
-- A staff member sees their own file; a supervisor sees the people who report to
-- them, at any depth, for leave, attendance, objectives, reviews and training —
-- never pay, contracts or documents. Candidates are seen by HR only.
-- Payroll is off until HR records who checked the church's rates, and when; no tax
-- or social-security rate is built in. Sick leave keeps dates, never a diagnosis.

-- ---------------------------------------------------------------------------
-- Settings and calendar
-- ---------------------------------------------------------------------------
create table public.hr_settings (
  organization_id      uuid primary key references public.organizations (id),
  contract_alert_days  integer not null default 60 check (contract_alert_days between 7 and 365),
  work_saturday        boolean not null default false,
  payroll_enabled      boolean not null default false,
  payroll_checked_by   text check (payroll_checked_by is null or char_length(btrim(payroll_checked_by)) between 2 and 160),
  payroll_checked_on   date,
  payroll_check_note   text check (payroll_check_note is null or char_length(payroll_check_note) <= 2000),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  check (not payroll_enabled or (payroll_checked_by is not null and payroll_checked_on is not null and nullif(btrim(coalesce(payroll_check_note, '')), '') is not null))
);

create table public.hr_holidays (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  on_date          date not null,
  name             text not null check (char_length(btrim(name)) between 2 and 120),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, on_date)
);

-- ---------------------------------------------------------------------------
-- Structure
-- ---------------------------------------------------------------------------
create table public.hr_departments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid,
  parent_id        uuid,
  ministry_id      uuid,
  name             text not null check (char_length(btrim(name)) between 2 and 120),
  description      text check (description is null or char_length(description) <= 2000),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, parent_id) references public.hr_departments (organization_id, id),
  foreign key (organization_id, ministry_id) references public.ministries (organization_id, id),
  check (parent_id is distinct from id)
);

create table public.hr_positions (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id),
  department_id           uuid not null,
  title                   text not null check (char_length(btrim(title)) between 2 and 120),
  reports_to_position_id  uuid,
  job_description         text check (job_description is null or char_length(job_description) <= 6000),
  is_leadership           boolean not null default false,
  headcount               integer not null default 1 check (headcount between 1 and 500),
  active                  boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid,
  updated_by              uuid,
  unique (organization_id, id),
  foreign key (organization_id, department_id) references public.hr_departments (organization_id, id),
  foreign key (organization_id, reports_to_position_id) references public.hr_positions (organization_id, id),
  check (reports_to_position_id is distinct from id)
);

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------
create table public.hr_employees (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id),
  employee_number         text not null,
  person_id               uuid,
  profile_id              uuid references public.profiles (id),
  first_name              text not null check (char_length(btrim(first_name)) between 1 and 80),
  last_name               text not null check (char_length(btrim(last_name)) between 1 and 80),
  other_names             text check (other_names is null or char_length(other_names) <= 120),
  phone                   text check (phone is null or char_length(phone) <= 40),
  email                   text check (email is null or char_length(email) <= 200),
  address                 text check (address is null or char_length(address) <= 300),
  photo_document_id       uuid,
  branch_id               uuid not null,
  department_id           uuid,
  position_id             uuid,
  supervisor_employee_id  uuid,
  category                text not null check (category in ('full_time', 'part_time', 'ministry_worker', 'contractor', 'intern', 'volunteer_stipend')),
  start_date              date not null,
  end_date                date,
  status                  text not null default 'active' check (status in ('active', 'probation', 'suspended', 'left')),
  end_reason              text check (end_reason in ('resigned', 'contract_ended', 'dismissed', 'retired', 'deceased', 'other')),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid,
  updated_by              uuid,
  unique (organization_id, id),
  unique (organization_id, employee_number),
  unique (organization_id, profile_id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, department_id) references public.hr_departments (organization_id, id),
  foreign key (organization_id, position_id) references public.hr_positions (organization_id, id),
  foreign key (organization_id, supervisor_employee_id) references public.hr_employees (organization_id, id),
  check (supervisor_employee_id is distinct from id),
  check ((status = 'left') = (end_date is not null and end_reason is not null)),
  check (end_date is null or end_date >= start_date)
);
create index hr_employees_branch_idx on public.hr_employees (branch_id);
create index hr_employees_supervisor_idx on public.hr_employees (supervisor_employee_id) where supervisor_employee_id is not null;
create index hr_employees_profile_idx on public.hr_employees (profile_id) where profile_id is not null;

create table public.hr_emergency_contacts (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  employee_id      uuid not null,
  name             text not null check (char_length(btrim(name)) between 2 and 160),
  relationship     text check (relationship is null or char_length(relationship) <= 60),
  phone            text not null check (char_length(btrim(phone)) between 5 and 40),
  priority         integer not null default 1 check (priority between 1 and 5),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id) on delete cascade
);
create index hr_emergency_contacts_employee_idx on public.hr_emergency_contacts (employee_id);

-- Every change of post, department, branch or supervisor, newest open row = current.
create table public.hr_position_history (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id),
  employee_id             uuid not null,
  position_id             uuid,
  department_id           uuid,
  branch_id               uuid not null,
  supervisor_employee_id  uuid,
  from_date               date not null,
  to_date                 date,
  reason                  text not null check (reason in ('initial', 'appointment', 'promotion', 'transfer', 'leadership', 'acting', 'correction', 'departure')),
  appointment_id          uuid,
  note                    text check (note is null or char_length(note) <= 500),
  by_name                 text,
  created_at              timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, position_id) references public.hr_positions (organization_id, id),
  foreign key (organization_id, department_id) references public.hr_departments (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create index hr_position_history_employee_idx on public.hr_position_history (employee_id, from_date);

-- ---------------------------------------------------------------------------
-- Recruitment and appointments
-- ---------------------------------------------------------------------------
create table public.hr_vacancies (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  position_id      uuid not null,
  title            text not null check (char_length(btrim(title)) between 3 and 160),
  description      text check (description is null or char_length(description) <= 4000),
  requirements     text check (requirements is null or char_length(requirements) <= 4000),
  openings         integer not null default 1 check (openings between 1 and 100),
  closes_on        date,
  status           text not null default 'draft' check (status in ('draft', 'open', 'closed', 'filled', 'cancelled')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, position_id) references public.hr_positions (organization_id, id)
);

create table public.hr_candidates (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  vacancy_id       uuid not null,
  person_id        uuid,
  full_name        text not null check (char_length(btrim(full_name)) between 2 and 160),
  phone            text check (phone is null or char_length(phone) <= 40),
  email            text check (email is null or char_length(email) <= 200),
  source           text check (source is null or char_length(source) <= 120),
  applied_on       date not null default current_date,
  status           text not null default 'applied' check (status in ('applied', 'shortlisted', 'interview', 'selected', 'appointed', 'rejected', 'withdrawn')),
  notes            text check (notes is null or char_length(notes) <= 3000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, vacancy_id) references public.hr_vacancies (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index hr_candidates_vacancy_idx on public.hr_candidates (vacancy_id);

create table public.hr_interviews (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  candidate_id     uuid not null,
  scheduled_at     timestamptz not null,
  place            text check (place is null or char_length(place) <= 200),
  panel            text check (panel is null or char_length(panel) <= 500),
  status           text not null default 'scheduled' check (status in ('scheduled', 'done', 'cancelled')),
  score            integer check (score between 1 and 5),
  recommendation   text check (recommendation in ('appoint', 'hold', 'reject')),
  notes            text check (notes is null or char_length(notes) <= 3000),
  evaluated_by     text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, candidate_id) references public.hr_candidates (organization_id, id) on delete cascade,
  check (status <> 'done' or (score is not null and recommendation is not null))
);
create index hr_interviews_candidate_idx on public.hr_interviews (candidate_id);

-- An appointment (hire, promotion, transfer, leadership post) needs the approver's decision before it takes effect.
create table public.hr_appointments (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id),
  kind                    text not null check (kind in ('hire', 'promotion', 'transfer', 'leadership')),
  candidate_id            uuid,
  employee_id             uuid,
  position_id             uuid not null,
  branch_id               uuid not null,
  supervisor_employee_id  uuid,
  category                text check (category in ('full_time', 'part_time', 'ministry_worker', 'contractor', 'intern', 'volunteer_stipend')),
  starts_on               date not null,
  justification           text not null check (char_length(btrim(justification)) between 10 and 2000),
  status                  text not null default 'submitted' check (status in ('submitted', 'approved', 'returned', 'cancelled')),
  proposed_by             uuid,
  proposed_by_name        text,
  decided_by              uuid,
  decided_by_name         text,
  decision_note           text check (decision_note is null or char_length(decision_note) <= 1000),
  decided_at              timestamptz,
  result_employee_id      uuid,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid,
  updated_by              uuid,
  unique (organization_id, id),
  foreign key (organization_id, candidate_id) references public.hr_candidates (organization_id, id),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, position_id) references public.hr_positions (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, supervisor_employee_id) references public.hr_employees (organization_id, id),
  check ((kind = 'hire') = (candidate_id is not null and employee_id is null)),
  check (kind = 'hire' or employee_id is not null),
  check (kind <> 'hire' or category is not null)
);
alter table public.hr_position_history add foreign key (organization_id, appointment_id) references public.hr_appointments (organization_id, id);

-- ---------------------------------------------------------------------------
-- Contracts and documents
-- ---------------------------------------------------------------------------
create table public.hr_contracts (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  employee_id        uuid not null,
  reference          text not null check (char_length(btrim(reference)) between 2 and 60),
  kind               text not null check (kind in ('permanent', 'fixed_term', 'part_time', 'consultancy', 'internship', 'ministry_covenant')),
  starts_on          date not null,
  ends_on            date,
  probation_ends_on  date,
  hours_per_week     numeric(5, 2) check (hours_per_week between 0 and 80),
  notice_days        integer check (notice_days between 0 and 365),
  signed_on          date,
  status             text not null default 'draft' check (status in ('draft', 'active', 'renewed', 'ended', 'terminated')),
  renewed_from_id    uuid,
  notes              text check (notes is null or char_length(notes) <= 2000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  unique (organization_id, reference),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, renewed_from_id) references public.hr_contracts (organization_id, id),
  check (ends_on is null or ends_on >= starts_on),
  check (kind not in ('fixed_term', 'consultancy', 'internship') or ends_on is not null),
  check (probation_ends_on is null or probation_ends_on >= starts_on)
);
create index hr_contracts_employee_idx on public.hr_contracts (employee_id);
create index hr_contracts_ending_idx on public.hr_contracts (organization_id, ends_on) where status = 'active';

-- A file in the private bucket "hr-documents". The path is fixed by the database: {organization}/{document}/{file name}.
create table public.hr_documents (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id),
  employee_id          uuid,
  candidate_id         uuid,
  contract_id          uuid,
  category             text not null check (category in ('contract', 'identity', 'certificate', 'cv', 'photo', 'medical', 'appraisal', 'payslip', 'other')),
  title                text not null check (char_length(btrim(title)) between 2 and 160),
  file_name            text not null check (file_name ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'),
  mime_type            text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes           integer check (size_bytes between 1 and 10485760),
  storage_path         text not null,
  confidentiality      text not null default 'hr' check (confidentiality in ('hr', 'pay')),
  visible_to_employee  boolean not null default false,
  expires_on           date,
  uploaded_by_name     text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  unique (organization_id, id),
  unique (storage_path),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, candidate_id) references public.hr_candidates (organization_id, id),
  foreign key (organization_id, contract_id) references public.hr_contracts (organization_id, id),
  check (num_nonnulls(employee_id, candidate_id) = 1),
  check (storage_path = organization_id::text || '/' || id::text || '/' || file_name),
  -- Medical papers never reach anyone but HR; pay papers are pay-confidential.
  check (category <> 'medical' or not visible_to_employee),
  check (category not in ('payslip') or confidentiality = 'pay')
);
create index hr_documents_employee_idx on public.hr_documents (employee_id);
alter table public.hr_employees add foreign key (organization_id, photo_document_id) references public.hr_documents (organization_id, id);

-- ---------------------------------------------------------------------------
-- Leave and attendance
-- ---------------------------------------------------------------------------
create table public.hr_leave_types (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  code               text not null check (code ~ '^[a-z][a-z0-9_]{1,29}$'),
  name               text not null check (char_length(btrim(name)) between 2 and 80),
  paid               boolean not null default true,
  annual_days        numeric(5, 1) check (annual_days between 0 and 366),
  max_carry_over     numeric(5, 1) check (max_carry_over between 0 and 366),
  requires_document  boolean not null default false,
  active             boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  unique (organization_id, code)
);

create table public.hr_leave_balances (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  employee_id      uuid not null,
  leave_type_id    uuid not null,
  year             integer not null check (year between 2020 and 2100),
  entitled_days    numeric(5, 1) not null default 0 check (entitled_days between 0 and 366),
  carried_days     numeric(5, 1) not null default 0 check (carried_days between 0 and 366),
  adjustment_days  numeric(5, 1) not null default 0 check (adjustment_days between -366 and 366),
  note             text check (note is null or char_length(note) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (employee_id, leave_type_id, year),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, leave_type_id) references public.hr_leave_types (organization_id, id)
);

-- The reason is optional and must not hold a diagnosis (stated on the form). Supervisor first, then HR.
create table public.hr_leave_requests (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id),
  employee_id           uuid not null,
  leave_type_id         uuid not null,
  starts_on             date not null,
  ends_on               date not null,
  days                  numeric(5, 1) not null check (days > 0 and days <= 366),
  reason                text check (reason is null or char_length(reason) <= 500),
  status                text not null default 'requested' check (status in ('requested', 'supervisor_approved', 'approved', 'rejected', 'cancelled')),
  requested_by_name     text,
  supervisor_name       text,
  supervisor_at         timestamptz,
  hr_name               text,
  hr_at                 timestamptz,
  decision_note         text check (decision_note is null or char_length(decision_note) <= 500),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid,
  updated_by            uuid,
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, leave_type_id) references public.hr_leave_types (organization_id, id),
  check (ends_on >= starts_on)
);
create index hr_leave_requests_employee_idx on public.hr_leave_requests (employee_id, starts_on);

create table public.hr_attendance (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  employee_id      uuid not null,
  work_date        date not null,
  status           text not null check (status in ('present', 'late', 'remote', 'absent', 'on_leave', 'holiday', 'mission')),
  check_in         time,
  check_out        time,
  note             text check (note is null or char_length(note) <= 300),
  recorded_by_name text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (employee_id, work_date),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  check (check_out is null or check_in is null or check_out >= check_in)
);
create index hr_attendance_org_date_idx on public.hr_attendance (organization_id, work_date);

-- ---------------------------------------------------------------------------
-- Performance
-- ---------------------------------------------------------------------------
create table public.hr_review_cycles (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  name             text not null check (char_length(btrim(name)) between 3 and 120),
  starts_on        date not null,
  ends_on          date not null,
  status           text not null default 'planned' check (status in ('planned', 'open', 'closed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  check (ends_on >= starts_on)
);

create table public.hr_objectives (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  employee_id      uuid not null,
  cycle_id         uuid,
  title            text not null check (char_length(btrim(title)) between 3 and 200),
  measure          text check (measure is null or char_length(measure) <= 500),
  weight           integer check (weight between 1 and 100),
  due_on           date,
  status           text not null default 'planned' check (status in ('planned', 'in_progress', 'achieved', 'partly', 'not_achieved')),
  set_by_name      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, cycle_id) references public.hr_review_cycles (organization_id, id)
);
create index hr_objectives_employee_idx on public.hr_objectives (employee_id);

-- One review per person and cycle. Written in turn: self-assessment, manager review (given in one step), employee's comment.
create table public.hr_reviews (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id),
  employee_id            uuid not null,
  cycle_id               uuid not null,
  reviewer_employee_id   uuid,
  status                 text not null default 'open' check (status in ('open', 'self_done', 'reviewed', 'acknowledged')),
  self_assessment        text check (self_assessment is null or char_length(self_assessment) <= 4000),
  manager_assessment     text check (manager_assessment is null or char_length(manager_assessment) <= 4000),
  rating                 integer check (rating between 1 and 5),
  strengths              text check (strengths is null or char_length(strengths) <= 2000),
  improvements           text check (improvements is null or char_length(improvements) <= 2000),
  development_plan       text check (development_plan is null or char_length(development_plan) <= 3000),
  promotion_recommended  boolean not null default false,
  employee_comment       text check (employee_comment is null or char_length(employee_comment) <= 2000),
  reviewed_by_name       text,
  reviewed_at            timestamptz,
  acknowledged_at        timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  created_by             uuid,
  updated_by             uuid,
  unique (employee_id, cycle_id),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, cycle_id) references public.hr_review_cycles (organization_id, id),
  foreign key (organization_id, reviewer_employee_id) references public.hr_employees (organization_id, id),
  check (status not in ('reviewed', 'acknowledged') or (rating is not null and manager_assessment is not null))
);

-- ---------------------------------------------------------------------------
-- Training (linked to the Academy programmes of Division 04)
-- ---------------------------------------------------------------------------
create table public.hr_training_requirements (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  title            text not null check (char_length(btrim(title)) between 3 and 160),
  kind             text not null default 'mandatory' check (kind in ('mandatory', 'leadership', 'professional', 'certification')),
  applies_to       text not null default 'all' check (applies_to in ('all', 'leadership', 'category', 'position')),
  category         text check (category in ('full_time', 'part_time', 'ministry_worker', 'contractor', 'intern', 'volunteer_stipend')),
  position_id      uuid,
  programme_id     uuid,
  renew_months     integer check (renew_months between 1 and 120),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, position_id) references public.hr_positions (organization_id, id),
  foreign key (organization_id, programme_id) references public.formation_programmes (organization_id, id),
  check ((applies_to = 'category') = (category is not null)),
  check ((applies_to = 'position') = (position_id is not null))
);

create table public.hr_training (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations (id),
  employee_id              uuid not null,
  requirement_id           uuid,
  programme_id             uuid,
  title                    text not null check (char_length(btrim(title)) between 3 and 160),
  kind                     text not null check (kind in ('mandatory', 'leadership', 'professional', 'certification', 'other')),
  provider                 text check (provider is null or char_length(provider) <= 160),
  starts_on                date,
  completed_on             date,
  expires_on               date,
  status                   text not null default 'planned' check (status in ('planned', 'in_progress', 'completed', 'cancelled')),
  certificate_document_id  uuid,
  note                     text check (note is null or char_length(note) <= 1000),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  created_by               uuid,
  updated_by               uuid,
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, requirement_id) references public.hr_training_requirements (organization_id, id),
  foreign key (organization_id, programme_id) references public.formation_programmes (organization_id, id),
  foreign key (organization_id, certificate_document_id) references public.hr_documents (organization_id, id),
  check ((status = 'completed') = (completed_on is not null))
);
create index hr_training_employee_idx on public.hr_training (employee_id);

-- ---------------------------------------------------------------------------
-- Payroll support (off until the church's rates are checked)
-- ---------------------------------------------------------------------------
create table public.hr_pay_components (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  code             text not null check (code ~ '^[a-z][a-z0-9_]{1,29}$'),
  name             text not null check (char_length(btrim(name)) between 2 and 80),
  kind             text not null check (kind in ('allowance', 'deduction', 'employer')),
  calculation      text not null check (calculation in ('fixed', 'percent_of_base', 'percent_of_gross')),
  default_value    numeric(14, 4) not null default 0 check (default_value >= 0),
  applies_to_all   boolean not null default false,
  note             text check (note is null or char_length(note) <= 500),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, code),
  check (calculation = 'fixed' or default_value <= 100),
  check (kind <> 'allowance' or calculation <> 'percent_of_gross')
);

-- Salary history: a new row each change, never edited.
create table public.hr_salaries (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  employee_id      uuid not null,
  grade            text check (grade is null or char_length(grade) <= 40),
  base_amount      numeric(14, 2) not null check (base_amount >= 0),
  currency         text not null check (currency in ('USD', 'CDF')),
  effective_from   date not null,
  reason           text check (reason is null or char_length(reason) <= 300),
  set_by_name      text,
  created_at       timestamptz not null default now(),
  created_by       uuid default auth.uid(),
  unique (employee_id, effective_from),
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id)
);

create table public.hr_employee_components (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  employee_id      uuid not null,
  component_id     uuid not null,
  value            numeric(14, 4) not null check (value >= 0),
  from_date        date not null,
  to_date          date,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id),
  foreign key (organization_id, component_id) references public.hr_pay_components (organization_id, id),
  check (to_date is null or to_date >= from_date)
);
create index hr_employee_components_employee_idx on public.hr_employee_components (employee_id);

create table public.hr_payroll_runs (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  period            text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status            text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'sent', 'cancelled')),
  totals            jsonb not null default '{}'::jsonb,
  prepared_by       uuid,
  prepared_by_name  text,
  approved_by       uuid,
  approved_by_name  text,
  approved_at       timestamptz,
  note              text check (note is null or char_length(note) <= 1000),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id)
);
create unique index hr_payroll_runs_period_idx on public.hr_payroll_runs (organization_id, period) where status <> 'cancelled';
alter table public.fin_requests add column payroll_run_id uuid,
  add foreign key (organization_id, payroll_run_id) references public.hr_payroll_runs (organization_id, id);
create index fin_requests_payroll_idx on public.fin_requests (payroll_run_id) where payroll_run_id is not null;

create table public.hr_payslips (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  run_id            uuid not null,
  employee_id       uuid not null,
  period            text not null check (period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  currency          text not null check (currency in ('USD', 'CDF')),
  base_amount       numeric(14, 2) not null,
  allowances        numeric(14, 2) not null,
  gross             numeric(14, 2) not null,
  deductions        numeric(14, 2) not null,
  net               numeric(14, 2) not null,
  employer_cost     numeric(14, 2) not null,
  lines             jsonb not null default '[]'::jsonb,
  created_at        timestamptz not null default now(),
  unique (run_id, employee_id),
  foreign key (organization_id, run_id) references public.hr_payroll_runs (organization_id, id) on delete cascade,
  foreign key (organization_id, employee_id) references public.hr_employees (organization_id, id)
);
create index hr_payslips_employee_idx on public.hr_payslips (employee_id);

-- ---------------------------------------------------------------------------
-- Access helpers
-- ---------------------------------------------------------------------------
-- The caller's own staff files (one per church at most).
create function app.my_employee_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(e.id), '{}') from public.hr_employees e where e.profile_id = (select auth.uid()) and e.status <> 'left'
$$;
-- Everyone who reports to the caller, directly or further down.
create function app.hr_team_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  with recursive t(id, depth) as (
    select e.id, 1 from public.hr_employees e where e.supervisor_employee_id = any (app.my_employee_ids()) and e.status <> 'left'
    union
    select e.id, t.depth + 1 from public.hr_employees e join t on e.supervisor_employee_id = t.id where t.depth < 20 and e.status <> 'left'
  )
  select coalesce(array_agg(distinct id), '{}') from t
$$;
-- Staff files the caller may read (no pay): HR of the branch, the person, their supervisors.
create function app.hr_visible_employee_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(e.id), '{}') from public.hr_employees e
  where e.branch_id = any (app.branch_ids('hr.view')) or e.branch_id = any (app.branch_ids('hr.manage'))
     or e.id = any (app.my_employee_ids()) or e.id = any (app.hr_team_ids())
$$;
-- Staff files HR may change (the branches where the caller holds hr.manage).
create function app.hr_managed_employee_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(e.id), '{}') from public.hr_employees e where e.branch_id = any (app.branch_ids('hr.manage'))
$$;
-- Churches where the caller does HR, anywhere.
create function app.hr_manage_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct b.organization_id), '{}') from public.branches b where b.id = any (app.branch_ids('hr.manage'))
$$;
-- May the caller open this stored file? HR of the person's branch for HR papers, payroll for pay papers, the person when shared with them.
create function app.hr_document_readable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hr_documents d
    left join public.hr_employees e on e.id = d.employee_id
    left join public.hr_candidates c on c.id = d.candidate_id
    left join public.hr_vacancies v on v.id = c.vacancy_id
    where d.storage_path = p_path
      and ((d.confidentiality = 'hr' and coalesce(e.branch_id, v.branch_id) = any (app.branch_ids('hr.manage')))
           or (d.confidentiality = 'pay' and d.organization_id = any (app.permission_org_ids('hr.payroll')))
           or (d.visible_to_employee and d.employee_id = any (app.my_employee_ids()))))
$$;
-- May the caller put the file of this document row (once, by its fixed path)?
create function app.hr_document_writable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.hr_documents d
    left join public.hr_employees e on e.id = d.employee_id
    left join public.hr_candidates c on c.id = d.candidate_id
    left join public.hr_vacancies v on v.id = c.vacancy_id
    where d.storage_path = p_path
      and ((d.confidentiality = 'hr' and coalesce(e.branch_id, v.branch_id) = any (app.branch_ids('hr.manage')))
           or (d.confidentiality = 'pay' and d.organization_id = any (app.permission_org_ids('hr.payroll')))))
$$;
-- Payroll runs whose payslips the staff may read (approved or sent).
create function app.hr_released_run_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(r.id), '{}') from public.hr_payroll_runs r
  where r.status in ('approved', 'sent') and r.organization_id in (select e.organization_id from public.hr_employees e where e.profile_id = (select auth.uid()))
$$;
revoke all on function app.hr_released_run_ids() from public;
grant execute on function app.hr_released_run_ids() to authenticated;
revoke all on function app.my_employee_ids(), app.hr_team_ids(), app.hr_visible_employee_ids(), app.hr_managed_employee_ids(), app.hr_manage_org_ids(),
  app.hr_document_readable(text), app.hr_document_writable(text) from public;
grant execute on function app.my_employee_ids(), app.hr_team_ids(), app.hr_visible_employee_ids(), app.hr_managed_employee_ids(), app.hr_manage_org_ids(),
  app.hr_document_readable(text), app.hr_document_writable(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['hr_settings', 'hr_holidays', 'hr_departments', 'hr_positions', 'hr_employees', 'hr_emergency_contacts', 'hr_vacancies', 'hr_candidates',
                           'hr_interviews', 'hr_appointments', 'hr_contracts', 'hr_documents', 'hr_leave_types', 'hr_leave_balances', 'hr_leave_requests', 'hr_attendance',
                           'hr_review_cycles', 'hr_objectives', 'hr_reviews', 'hr_training_requirements', 'hr_training', 'hr_pay_components', 'hr_employee_components',
                           'hr_payroll_runs'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  foreach t in array array['hr_position_history', 'hr_salaries', 'hr_payslips'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
  end loop;
  foreach t in array array['hr_settings', 'hr_holidays', 'hr_departments', 'hr_positions', 'hr_employees', 'hr_emergency_contacts', 'hr_position_history', 'hr_vacancies',
                           'hr_candidates', 'hr_interviews', 'hr_appointments', 'hr_contracts', 'hr_documents', 'hr_leave_types', 'hr_leave_balances', 'hr_leave_requests',
                           'hr_attendance', 'hr_review_cycles', 'hr_objectives', 'hr_reviews', 'hr_training_requirements', 'hr_training', 'hr_pay_components', 'hr_salaries',
                           'hr_employee_components', 'hr_payroll_runs', 'hr_payslips'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['hr_settings', 'hr_holidays', 'hr_departments', 'hr_positions', 'hr_vacancies', 'hr_appointments', 'hr_contracts', 'hr_leave_types',
                           'hr_leave_balances', 'hr_review_cycles', 'hr_training_requirements', 'hr_training', 'hr_pay_components', 'hr_payroll_runs'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;
-- Personal details, candidates, reviews, pay and payslips stay out of the general audit log (their own history is kept).
create trigger audit after insert or update or delete on public.hr_employees for each row execute function app.audit('phone', 'email', 'address', 'other_names');
create trigger audit after insert or update or delete on public.hr_emergency_contacts for each row execute function app.audit('name', 'phone', 'relationship');
create trigger audit after insert or update or delete on public.hr_candidates for each row execute function app.audit('full_name', 'phone', 'email', 'notes');
create trigger audit after insert or update or delete on public.hr_interviews for each row execute function app.audit('notes', 'panel');
create trigger audit after insert or update or delete on public.hr_documents for each row execute function app.audit('title');
create trigger audit after insert or update or delete on public.hr_leave_requests for each row execute function app.audit('reason');
create trigger audit after insert or update or delete on public.hr_attendance for each row execute function app.audit('note');
create trigger audit after insert or update or delete on public.hr_objectives for each row execute function app.audit('title', 'measure');
create trigger audit after insert or update or delete on public.hr_reviews for each row execute function app.audit('self_assessment', 'manager_assessment', 'strengths', 'improvements', 'development_plan', 'employee_comment', 'rating');
create trigger audit after insert or update or delete on public.hr_salaries for each row execute function app.audit('base_amount', 'grade');
create trigger audit after insert or update or delete on public.hr_employee_components for each row execute function app.audit('value');
create trigger hr_position_history_append_only before update or delete on public.hr_position_history for each row execute function app.append_only();
create trigger hr_salaries_append_only before update or delete on public.hr_salaries for each row execute function app.append_only();

-- Staff number EMP-0001; first line of history; post, branch, department and supervisor change only through the history functions.
create function app.hr_employee_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n integer; v_api boolean := current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.hr_flow', true), '') <> 'on';
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext(new.organization_id::text || 'EMP'));
    select coalesce(max(substring(e.employee_number from '\d+$')::int), 0) + 1 into n from public.hr_employees e where e.organization_id = new.organization_id;
    new.employee_number := 'EMP-' || lpad(n::text, 4, '0');
    if v_api then
      new.status := case when new.status = 'probation' then 'probation' else 'active' end;
      new.end_date := null; new.end_reason := null;
    end if;
  elsif v_api then
    if (new.position_id, new.department_id, new.branch_id, new.supervisor_employee_id) is distinct from (old.position_id, old.department_id, old.branch_id, old.supervisor_employee_id) then
      raise exception 'a change of post goes through hr_change_post or an appointment' using errcode = '42501';
    end if;
    if new.employee_number <> old.employee_number or (new.status = 'left') <> (old.status = 'left') then
      raise exception 'a departure goes through hr_record_departure' using errcode = '42501';
    end if;
  end if;
  if new.supervisor_employee_id is not null and exists (
    with recursive up(id, depth) as (
      select s.supervisor_employee_id, 1 from public.hr_employees s where s.id = new.supervisor_employee_id
      union select s.supervisor_employee_id, up.depth + 1 from public.hr_employees s join up on s.id = up.id where up.depth < 30)
    select 1 from up where up.id = new.id) then
    raise exception 'this supervisor reports to this person' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger hr_employees_guard before insert or update on public.hr_employees for each row execute function app.hr_employee_guard();

create function app.hr_employee_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.hr_position_history (organization_id, employee_id, position_id, department_id, branch_id, supervisor_employee_id, from_date, reason, appointment_id, by_name)
  values (new.organization_id, new.id, new.position_id, new.department_id, new.branch_id, new.supervisor_employee_id, new.start_date,
          case when coalesce(current_setting('app.hr_flow', true), '') = 'on' then 'appointment' else 'initial' end,
          nullif(current_setting('app.hr_appointment', true), '')::uuid, app.my_name());
  return null;
end $$;
create trigger hr_employees_after_insert after insert on public.hr_employees for each row execute function app.hr_employee_after_insert();

-- A document row fixes its own storage path and the uploader's name. A pay paper needs payroll access.
create function app.hr_document_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.storage_path := new.organization_id::text || '/' || new.id::text || '/' || new.file_name;
    new.uploaded_by_name := app.my_name();
    if new.category = 'payslip' then new.confidentiality := 'pay'; end if;
    if current_setting('role', true) in ('authenticated', 'anon') and new.confidentiality = 'pay' and not (new.organization_id = any (app.permission_org_ids('hr.payroll'))) then
      raise exception 'pay papers are kept by payroll' using errcode = '42501';
    end if;
  elsif (new.storage_path, new.file_name, new.mime_type) is distinct from (old.storage_path, old.file_name, old.mime_type) then
    raise exception 'a stored file is replaced by a new document' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger hr_documents_before before insert or update on public.hr_documents for each row execute function app.hr_document_before();

-- Leave requests: days counted by the database; status moves through hr_decide_leave / hr_cancel_leave only.
create function app.hr_working_days(p_org uuid, p_from date, p_to date) returns numeric
language sql stable security definer set search_path = '' as $$
  select count(*)::numeric from generate_series(p_from, p_to, interval '1 day') d
  where extract(isodow from d) < case when coalesce((select s.work_saturday from public.hr_settings s where s.organization_id = p_org), false) then 7 else 6 end
    and not exists (select 1 from public.hr_holidays h where h.organization_id = p_org and h.on_date = d::date)
$$;
create function app.hr_leave_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.hr_flow', true), '') <> 'on' then
    if tg_op = 'INSERT' then
      new.status := 'requested'; new.supervisor_name := null; new.supervisor_at := null; new.hr_name := null; new.hr_at := null; new.decision_note := null;
      new.requested_by_name := app.my_name();
      if not exists (select 1 from public.hr_leave_types t where t.id = new.leave_type_id and t.active) then raise exception 'this leave type is not in use' using errcode = '23514'; end if;
    elsif (to_jsonb(new) - array['reason', 'updated_at', 'updated_by']) <> (to_jsonb(old) - array['reason', 'updated_at', 'updated_by']) or old.status <> 'requested' then
      raise exception 'a leave request moves on through its decisions' using errcode = '42501';
    end if;
  end if;
  new.days := app.hr_working_days(new.organization_id, new.starts_on, new.ends_on);
  if new.days <= 0 then raise exception 'no working day in this period' using errcode = '23514'; end if;
  if exists (select 1 from public.hr_leave_requests r where r.employee_id = new.employee_id and r.id <> new.id and r.status in ('requested', 'supervisor_approved', 'approved')
             and daterange(r.starts_on, r.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')) then
    raise exception 'another leave already covers these days' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger hr_leave_requests_before before insert or update on public.hr_leave_requests for each row execute function app.hr_leave_before();

-- Objectives: the person updates only their progress; supervisors and HR the rest.
create function app.hr_objective_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then new.set_by_name := app.my_name(); end if;
    if tg_op = 'UPDATE' and old.employee_id = any (app.my_employee_ids()) and not (old.employee_id = any (app.hr_team_ids())) and not (old.employee_id = any (app.hr_managed_employee_ids()))
       and (to_jsonb(new) - array['status', 'updated_at', 'updated_by']) <> (to_jsonb(old) - array['status', 'updated_at', 'updated_by']) then
      raise exception 'you update the progress of your own objectives only' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger hr_objectives_guard before insert or update on public.hr_objectives for each row execute function app.hr_objective_guard();

-- Reviews and payroll runs change only through their functions.
create function app.hr_flow_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.hr_flow', true), '') <> 'on' then
    raise exception 'this record changes through its own actions' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger hr_reviews_guard before insert or update or delete on public.hr_reviews for each row execute function app.hr_flow_guard();
create trigger hr_payroll_runs_guard before insert or update or delete on public.hr_payroll_runs for each row execute function app.hr_flow_guard();
create trigger hr_payslips_guard before insert or update or delete on public.hr_payslips for each row execute function app.hr_flow_guard();
create trigger hr_appointments_guard before update or delete on public.hr_appointments for each row execute function app.hr_flow_guard();

-- Appointments are proposed by HR; the proposer is recorded.
create function app.hr_appointment_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.status := 'submitted'; new.decided_by := null; new.decided_by_name := null; new.decided_at := null; new.decision_note := null; new.result_employee_id := null;
  new.proposed_by := (select auth.uid()); new.proposed_by_name := app.my_name();
  if new.kind = 'hire' and not exists (select 1 from public.hr_candidates c where c.id = new.candidate_id and c.status in ('interview', 'shortlisted', 'selected')) then
    raise exception 'only a shortlisted or interviewed candidate is proposed' using errcode = '23514';
  end if;
  if exists (select 1 from public.hr_appointments a where a.status = 'submitted' and (a.candidate_id = new.candidate_id or a.employee_id = new.employee_id)) then
    raise exception 'a proposal is already waiting for this person' using errcode = '23505';
  end if;
  return new;
end $$;
create trigger hr_appointments_before before insert on public.hr_appointments for each row execute function app.hr_appointment_before();

-- Contracts: no overlapping active contract; an ended contract is not reopened.
create function app.hr_contract_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.hr_flow', true), '') <> 'on' then
    if tg_op = 'INSERT' and new.status not in ('draft', 'active') then raise exception 'a contract starts as a draft or active' using errcode = '23514'; end if;
    if tg_op = 'UPDATE' and old.status in ('renewed', 'ended', 'terminated') then raise exception 'a closed contract is not changed' using errcode = '42501'; end if;
    if tg_op = 'UPDATE' and new.status in ('renewed') and old.status <> 'renewed' then raise exception 'a renewal goes through hr_renew_contract' using errcode = '42501'; end if;
  end if;
  if new.status = 'active' and exists (select 1 from public.hr_contracts c where c.employee_id = new.employee_id and c.id <> new.id and c.status = 'active') then
    raise exception 'this person already has an active contract' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger hr_contracts_guard before insert or update on public.hr_contracts for each row execute function app.hr_contract_guard();

-- Salary rows are signed by the person who set them.
create function app.hr_salary_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.set_by_name := app.my_name();
  return new;
end $$;
create trigger hr_salaries_before before insert on public.hr_salaries for each row execute function app.hr_salary_before();

-- Attendance: who recorded it.
create function app.hr_attendance_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.recorded_by_name := app.my_name();
  if new.work_date > current_date then raise exception 'attendance is not recorded in advance' using errcode = '23514'; end if;
  return new;
end $$;
create trigger hr_attendance_before before insert or update on public.hr_attendance for each row execute function app.hr_attendance_before();

revoke all on function app.hr_employee_guard(), app.hr_employee_after_insert(), app.hr_document_before(), app.hr_working_days(uuid, date, date), app.hr_leave_before(),
  app.hr_objective_guard(), app.hr_flow_guard(), app.hr_appointment_before(), app.hr_contract_guard(), app.hr_salary_before(), app.hr_attendance_before() from public;

-- ---------------------------------------------------------------------------
-- Row rules
-- ---------------------------------------------------------------------------
-- Settings: HR of the church; payroll fields change through hr_save_settings.
create policy hr_settings_select on public.hr_settings for select to authenticated
  using (organization_id = any ((select app.hr_manage_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[])
         or organization_id = any ((select app.permission_org_ids('hr.view'))::uuid[]));

-- Calendar, structure, leave types, review cycles and training requirements: every member of the church may read; HR writes.
do $$
declare t text;
begin
  foreach t in array array['hr_holidays', 'hr_departments', 'hr_positions', 'hr_leave_types', 'hr_review_cycles', 'hr_training_requirements'] loop
    execute format('create policy %I on public.%I for select to authenticated using (organization_id = any ((select app.org_ids())::uuid[]))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (organization_id = any ((select app.hr_manage_org_ids())::uuid[]))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (organization_id = any ((select app.hr_manage_org_ids())::uuid[])) with check (organization_id = any ((select app.hr_manage_org_ids())::uuid[]))', t || '_update', t);
  end loop;
end $$;
create policy hr_holidays_delete on public.hr_holidays for delete to authenticated using (organization_id = any ((select app.hr_manage_org_ids())::uuid[]));

create policy hr_employees_select on public.hr_employees for select to authenticated
  using (id = any ((select app.hr_visible_employee_ids())::uuid[]));
create policy hr_employees_insert on public.hr_employees for insert to authenticated
  with check (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]));
create policy hr_employees_update on public.hr_employees for update to authenticated
  using (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])) with check (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]));

-- Emergency contacts: HR and the person themselves.
create policy hr_emergency_contacts_select on public.hr_emergency_contacts for select to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[]));
create policy hr_emergency_contacts_insert on public.hr_emergency_contacts for insert to authenticated
  with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[]));
create policy hr_emergency_contacts_update on public.hr_emergency_contacts for update to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[]))
  with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[]));
create policy hr_emergency_contacts_delete on public.hr_emergency_contacts for delete to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[]));

create policy hr_position_history_select on public.hr_position_history for select to authenticated
  using (employee_id = any ((select app.hr_visible_employee_ids())::uuid[]));

-- Recruitment: HR only.
create policy hr_vacancies_select on public.hr_vacancies for select to authenticated
  using (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]) or branch_id = any ((select app.branch_ids('hr.view'))::uuid[])
         or organization_id = any ((select app.permission_org_ids('hr.approve'))::uuid[]));
create policy hr_vacancies_insert on public.hr_vacancies for insert to authenticated with check (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]));
create policy hr_vacancies_update on public.hr_vacancies for update to authenticated
  using (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])) with check (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]));
create policy hr_candidates_select on public.hr_candidates for select to authenticated
  using (exists (select 1 from public.hr_vacancies v where v.id = vacancy_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]))
         or exists (select 1 from public.hr_appointments a where a.candidate_id = hr_candidates.id and a.organization_id = any ((select app.permission_org_ids('hr.approve'))::uuid[])));
create policy hr_candidates_insert on public.hr_candidates for insert to authenticated
  with check (exists (select 1 from public.hr_vacancies v where v.id = vacancy_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])));
create policy hr_candidates_update on public.hr_candidates for update to authenticated
  using (exists (select 1 from public.hr_vacancies v where v.id = vacancy_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])))
  with check (exists (select 1 from public.hr_vacancies v where v.id = vacancy_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])));
create policy hr_interviews_select on public.hr_interviews for select to authenticated
  using (exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])));
create policy hr_interviews_insert on public.hr_interviews for insert to authenticated
  with check (exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])));
create policy hr_interviews_update on public.hr_interviews for update to authenticated
  using (exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])))
  with check (exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[])));

create policy hr_appointments_select on public.hr_appointments for select to authenticated
  using (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]) or organization_id = any ((select app.permission_org_ids('hr.approve'))::uuid[]));
create policy hr_appointments_insert on public.hr_appointments for insert to authenticated
  with check (branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]));

-- Contracts: HR of the branch and the person; never supervisors.
create policy hr_contracts_select on public.hr_contracts for select to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
         or organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[]));
create policy hr_contracts_insert on public.hr_contracts for insert to authenticated with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]));
create policy hr_contracts_update on public.hr_contracts for update to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[])) with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]));

-- Documents: as for the files themselves.
create policy hr_documents_select on public.hr_documents for select to authenticated
  using ((confidentiality = 'hr' and (employee_id = any ((select app.hr_managed_employee_ids())::uuid[])
                                      or exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id
                                                 where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]))))
         or (confidentiality = 'pay' and organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[]))
         or (visible_to_employee and employee_id = any ((select app.my_employee_ids())::uuid[])));
create policy hr_documents_insert on public.hr_documents for insert to authenticated
  with check ((confidentiality = 'hr' and (employee_id = any ((select app.hr_managed_employee_ids())::uuid[])
                                           or exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id
                                                      where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]))))
              or (confidentiality = 'pay' and organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[])));
create policy hr_documents_update on public.hr_documents for update to authenticated
  using ((confidentiality = 'hr' and (employee_id = any ((select app.hr_managed_employee_ids())::uuid[])
                                      or exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id
                                                 where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]))))
         or (confidentiality = 'pay' and organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[])))
  with check ((confidentiality = 'hr' and (employee_id = any ((select app.hr_managed_employee_ids())::uuid[])
                                           or exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id
                                                      where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]))))
              or (confidentiality = 'pay' and organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[])));
create policy hr_documents_delete on public.hr_documents for delete to authenticated
  using ((confidentiality = 'hr' and (employee_id = any ((select app.hr_managed_employee_ids())::uuid[])
                                      or exists (select 1 from public.hr_candidates c join public.hr_vacancies v on v.id = c.vacancy_id
                                                 where c.id = candidate_id and v.branch_id = any ((select app.branch_ids('hr.manage'))::uuid[]))))
         or (confidentiality = 'pay' and organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[])));

-- Leave: HR, the person, their supervisors.
create policy hr_leave_balances_select on public.hr_leave_balances for select to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
         or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_leave_balances_insert on public.hr_leave_balances for insert to authenticated with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]));
create policy hr_leave_balances_update on public.hr_leave_balances for update to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[])) with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]));
create policy hr_leave_requests_select on public.hr_leave_requests for select to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
         or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_leave_requests_insert on public.hr_leave_requests for insert to authenticated
  with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[]));
create policy hr_leave_requests_update on public.hr_leave_requests for update to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[]))
  with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[]));

-- Attendance: HR and supervisors record; the person reads their own (and checks in through hr_check_in).
create policy hr_attendance_select on public.hr_attendance for select to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
         or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_attendance_insert on public.hr_attendance for insert to authenticated
  with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_attendance_update on public.hr_attendance for update to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.hr_team_ids())::uuid[]))
  with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.hr_team_ids())::uuid[]));

-- Performance and training: HR, the person, their supervisors.
create policy hr_objectives_select on public.hr_objectives for select to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
         or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_objectives_insert on public.hr_objectives for insert to authenticated
  with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_objectives_update on public.hr_objectives for update to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
         or employee_id = any ((select app.hr_team_ids())::uuid[]))
  with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
              or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_reviews_select on public.hr_reviews for select to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
         or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_training_select on public.hr_training for select to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]) or employee_id = any ((select app.my_employee_ids())::uuid[])
         or employee_id = any ((select app.hr_team_ids())::uuid[]));
create policy hr_training_insert on public.hr_training for insert to authenticated with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]));
create policy hr_training_update on public.hr_training for update to authenticated
  using (employee_id = any ((select app.hr_managed_employee_ids())::uuid[])) with check (employee_id = any ((select app.hr_managed_employee_ids())::uuid[]));

-- Pay: church-wide payroll access only; a person reads their own payslips once the run is approved.
do $$
declare t text;
begin
  foreach t in array array['hr_pay_components', 'hr_employee_components'] loop
    execute format('create policy %I on public.%I for select to authenticated using (organization_id = any ((select app.permission_org_ids(''hr.payroll''))::uuid[]))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (organization_id = any ((select app.permission_org_ids(''hr.payroll''))::uuid[]))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (organization_id = any ((select app.permission_org_ids(''hr.payroll''))::uuid[])) with check (organization_id = any ((select app.permission_org_ids(''hr.payroll''))::uuid[]))', t || '_update', t);
  end loop;
end $$;
create policy hr_salaries_select on public.hr_salaries for select to authenticated using (organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[]));
create policy hr_salaries_insert on public.hr_salaries for insert to authenticated with check (organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[]));
create policy hr_payroll_runs_select on public.hr_payroll_runs for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[]) or organization_id = any ((select app.permission_org_ids('hr.approve'))::uuid[]));
create policy hr_payslips_select on public.hr_payslips for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('hr.payroll'))::uuid[]) or organization_id = any ((select app.permission_org_ids('hr.approve'))::uuid[])
         or (employee_id = any ((select app.my_employee_ids())::uuid[]) and run_id = any ((select app.hr_released_run_ids())::uuid[])));

grant insert, update on public.hr_holidays, public.hr_departments, public.hr_positions, public.hr_employees, public.hr_emergency_contacts, public.hr_vacancies, public.hr_candidates,
  public.hr_interviews, public.hr_contracts, public.hr_documents, public.hr_leave_types, public.hr_leave_balances, public.hr_leave_requests, public.hr_attendance,
  public.hr_review_cycles, public.hr_objectives, public.hr_training_requirements, public.hr_training, public.hr_pay_components, public.hr_employee_components to authenticated;
grant insert on public.hr_appointments, public.hr_salaries to authenticated;
grant delete on public.hr_holidays, public.hr_emergency_contacts, public.hr_documents to authenticated;

-- ---------------------------------------------------------------------------
-- Private file store
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hr-documents', 'hr-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "hr-documents read" on storage.objects for select to authenticated
  using (bucket_id = 'hr-documents' and (select app.hr_document_readable(name)));
create policy "hr-documents put" on storage.objects for insert to authenticated
  with check (bucket_id = 'hr-documents' and (select app.hr_document_writable(name)));
create policy "hr-documents remove" on storage.objects for delete to authenticated
  using (bucket_id = 'hr-documents' and (select app.hr_document_writable(name)));
