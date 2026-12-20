-- =============================================================================
-- Division 05 — Church Academy & LMS
-- Schools, programmes, courses (modules, lessons, resources), students (members
-- and external), applications, instructors (central or branch-approved),
-- classes, enrolments, sessions and attendance, lesson progress, assessments,
-- submissions and grading, certificates (course and programme, public
-- verification, revocation and reissue), fees, scholarships and payments posted
-- once to finance, announcements.
--
-- Access model
--   * Catalogue (schools, programmes, courses, content): academy.manage at
--     organisation scope edits; instructors of a course edit its content.
--   * Students, classes, enrolments: academy.view / academy.manage by branch.
--   * Fees and payments: academy.finance by the student's branch.
--   * Certificates: academy.certify (organisation scope) issues and revokes.
--   * Instructors see only the classes they are assigned to.
--   * A student sees only their own record, enrolments, progress, submissions,
--     grades, payments and certificates, and the content of courses they are
--     enrolled in. Correct answers are never readable by students.
--   * External students and instructors log in through an Academy invitation
--     that grants no church role: they have no path to membership data.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Settings and catalogue
-- ---------------------------------------------------------------------------
create table public.academy_settings (
  organization_id              uuid primary key references public.organizations (id),
  student_prefix               text not null default 'STU' check (student_prefix ~ '^[A-Z]{2,6}$'),
  certificate_prefix           text not null default 'ACA' check (certificate_prefix ~ '^[A-Z]{2,6}$'),
  default_pass_mark            integer not null default 60 check (default_pass_mark between 1 and 100),
  grade_bands                  jsonb not null default '[{"min": 90, "label": "A"}, {"min": 80, "label": "B"}, {"min": 70, "label": "C"}, {"min": 60, "label": "D"}, {"min": 0, "label": "E"}]'::jsonb
                               check (jsonb_typeof(grade_bands) = 'array' and jsonb_array_length(grade_bands) between 1 and 12),
  applications_open            boolean not null default false,
  certificate_requires_payment boolean not null default false,
  finance_account_id           uuid,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now(),
  created_by                   uuid,
  updated_by                   uuid,
  foreign key (organization_id, finance_account_id) references public.fin_accounts (organization_id, id)
);

create table public.academy_signatories (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  name             text not null check (char_length(btrim(name)) between 2 and 120),
  title            text not null check (char_length(btrim(title)) between 2 and 120),
  signature_path   text check (signature_path is null or signature_path like organization_id::text || '/signatures/%'),
  sort_order       integer not null default 1 check (sort_order between 1 and 9),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid
);

create table public.academy_schools (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  code             text not null check (code ~ '^[a-z][a-z0-9_]{1,29}$'),
  name             text not null check (char_length(btrim(name)) between 2 and 120),
  description      text check (description is null or char_length(description) <= 2000),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, code)
);

create table public.academy_programmes (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  school_id        uuid not null,
  code             text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
  title            text not null check (char_length(btrim(title)) between 3 and 160),
  description      text check (description is null or char_length(description) <= 4000),
  open_to_external boolean not null default false,
  status           text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, code),
  foreign key (organization_id, school_id) references public.academy_schools (organization_id, id)
);

create table public.academy_courses (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id),
  school_id             uuid not null,
  code                  text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{1,19}$'),
  title                 text not null check (char_length(btrim(title)) between 3 and 160),
  description           text check (description is null or char_length(description) <= 4000),
  objectives            text check (objectives is null or char_length(objectives) <= 4000),
  duration_hours        numeric(6, 1) check (duration_hours between 0.5 and 2000),
  pass_mark             integer check (pass_mark between 1 and 100),
  min_lesson_percent    integer not null default 0 check (min_lesson_percent between 0 and 100),
  min_attendance_percent integer not null default 0 check (min_attendance_percent between 0 and 100),
  open_to_external      boolean not null default false,
  status                text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid,
  updated_by            uuid,
  unique (organization_id, id),
  unique (organization_id, code),
  foreign key (organization_id, school_id) references public.academy_schools (organization_id, id)
);

create table public.academy_programme_courses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  programme_id     uuid not null,
  course_id        uuid not null,
  required         boolean not null default true,
  sort_order       integer not null default 10 check (sort_order between 1 and 999),
  created_at       timestamptz not null default now(),
  unique (programme_id, course_id),
  foreign key (organization_id, programme_id) references public.academy_programmes (organization_id, id) on delete cascade,
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id)
);

create table public.academy_prerequisites (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id),
  course_id           uuid not null,
  required_course_id  uuid not null,
  created_at          timestamptz not null default now(),
  unique (course_id, required_course_id),
  check (course_id <> required_course_id),
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id) on delete cascade,
  foreign key (organization_id, required_course_id) references public.academy_courses (organization_id, id)
);

create table public.academy_modules (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  course_id        uuid not null,
  title            text not null check (char_length(btrim(title)) between 2 and 160),
  sort_order       integer not null default 10 check (sort_order between 1 and 999),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id) on delete cascade
);
create index academy_modules_course_idx on public.academy_modules (course_id, sort_order);

create table public.academy_lessons (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  course_id        uuid not null,
  module_id        uuid not null,
  title            text not null check (char_length(btrim(title)) between 2 and 160),
  kind             text not null check (kind in ('text', 'video', 'pdf', 'audio', 'live')),
  body             text check (body is null or char_length(body) <= 20000),
  video_url        text check (video_url is null or video_url ~ '^https://(www\.)?(youtube\.com|youtu\.be|vimeo\.com|player\.vimeo\.com)/'),
  duration_minutes integer check (duration_minutes between 1 and 600),
  sort_order       integer not null default 10 check (sort_order between 1 and 999),
  published        boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id) on delete cascade,
  foreign key (organization_id, module_id) references public.academy_modules (organization_id, id) on delete cascade,
  check (kind <> 'video' or video_url is not null)
);
create index academy_lessons_course_idx on public.academy_lessons (course_id, sort_order);

create table public.academy_resources (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  course_id        uuid not null,
  lesson_id        uuid,
  title            text not null check (char_length(btrim(title)) between 2 and 160),
  kind             text not null check (kind in ('pdf', 'audio', 'image', 'other')),
  mime_type        text not null check (mime_type in ('application/pdf', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/ogg', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes       integer check (size_bytes between 1 and 52428800),
  storage_path     text not null unique,
  uploaded_by_name text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id) on delete cascade,
  foreign key (organization_id, lesson_id) references public.academy_lessons (organization_id, id) on delete set null (lesson_id),
  check (storage_path ~ ('^' || organization_id::text || '/' || course_id::text || '/[0-9a-f-]{36}/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'))
);
create index academy_resources_course_idx on public.academy_resources (course_id);

-- ---------------------------------------------------------------------------
-- Students, applications, instructors
-- ---------------------------------------------------------------------------
create table public.academy_students (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id),
  student_number        text not null,
  person_id             uuid,
  profile_id            uuid references public.profiles (id),
  external              boolean not null default false,
  first_name            text not null check (char_length(btrim(first_name)) between 1 and 80),
  last_name             text not null check (char_length(btrim(last_name)) between 1 and 80),
  phone                 text check (phone is null or char_length(phone) <= 40),
  email                 text check (email is null or (char_length(email) <= 200 and email = lower(btrim(email)))),
  city                  text check (city is null or char_length(city) <= 120),
  branch_id             uuid not null,
  status                text not null default 'active' check (status in ('active', 'suspended', 'withdrawn', 'graduated')),
  invite_email          text check (invite_email is null or invite_email = lower(btrim(invite_email))),
  invite_token_hash     text unique check (invite_token_hash is null or invite_token_hash ~ '^[0-9a-f]{64}$'),
  invite_expires_at     timestamptz,
  note                  text check (note is null or char_length(note) <= 1000),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  created_by            uuid,
  updated_by            uuid,
  unique (organization_id, id),
  unique (organization_id, student_number),
  unique (organization_id, person_id),
  unique (organization_id, profile_id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (external = (person_id is null))
);
create index academy_students_branch_idx on public.academy_students (branch_id);

create table public.academy_applications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  first_name       text not null check (char_length(btrim(first_name)) between 1 and 80),
  last_name        text not null check (char_length(btrim(last_name)) between 1 and 80),
  phone            text check (phone is null or char_length(phone) <= 40),
  email            text not null check (char_length(email) <= 200 and email = lower(btrim(email))),
  city             text check (city is null or char_length(city) <= 120),
  programme_id     uuid,
  course_id        uuid,
  motivation       text check (motivation is null or char_length(motivation) <= 2000),
  church_background text check (church_background is null or char_length(church_background) <= 300),
  status           text not null default 'submitted' check (status in ('submitted', 'accepted', 'declined', 'withdrawn')),
  decided_by_name  text,
  decided_at       timestamptz,
  decision_note    text check (decision_note is null or char_length(decision_note) <= 1000),
  student_id       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, programme_id) references public.academy_programmes (organization_id, id),
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id),
  foreign key (organization_id, student_id) references public.academy_students (organization_id, id)
);
create index academy_applications_org_idx on public.academy_applications (organization_id, status, created_at desc);

create table public.academy_instructors (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id),
  person_id          uuid,
  profile_id         uuid references public.profiles (id),
  kind               text not null check (kind in ('central', 'branch')),
  branch_id          uuid,
  first_name         text not null check (char_length(btrim(first_name)) between 1 and 80),
  last_name          text not null check (char_length(btrim(last_name)) between 1 and 80),
  phone              text check (phone is null or char_length(phone) <= 40),
  email              text check (email is null or (char_length(email) <= 200 and email = lower(btrim(email)))),
  qualifications     text check (qualifications is null or char_length(qualifications) <= 3000),
  bio                text check (bio is null or char_length(bio) <= 3000),
  status             text not null default 'pending' check (status in ('pending', 'approved', 'suspended', 'retired')),
  approved_by_name   text,
  approved_at        timestamptz,
  invite_email       text check (invite_email is null or invite_email = lower(btrim(invite_email))),
  invite_token_hash  text unique check (invite_token_hash is null or invite_token_hash ~ '^[0-9a-f]{64}$'),
  invite_expires_at  timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  created_by         uuid,
  updated_by         uuid,
  unique (organization_id, id),
  unique (organization_id, person_id),
  unique (organization_id, profile_id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check ((kind = 'branch') = (branch_id is not null))
);

-- ---------------------------------------------------------------------------
-- Delivery: classes, instructors, enrolments, sessions, attendance, progress
-- ---------------------------------------------------------------------------
create table public.academy_classes (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  course_id        uuid not null,
  branch_id        uuid not null,
  title            text not null check (char_length(btrim(title)) between 2 and 160),
  pace             text not null check (pace in ('self_paced', 'instructor_led')),
  delivery         text not null check (delivery in ('online', 'physical', 'hybrid')),
  starts_on        date,
  ends_on          date,
  place            text check (place is null or char_length(place) <= 200),
  meeting_url      text check (meeting_url is null or meeting_url ~ '^https://'),
  capacity         integer check (capacity between 1 and 5000),
  self_enrol       boolean not null default false,
  status           text not null default 'planned' check (status in ('planned', 'open', 'running', 'closed', 'cancelled')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  check (delivery = 'online' or place is not null or status in ('planned', 'cancelled'))
);
create index academy_classes_course_idx on public.academy_classes (course_id);

create table public.academy_class_instructors (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  class_id         uuid not null,
  instructor_id    uuid not null,
  role             text not null default 'lead' check (role in ('lead', 'assistant')),
  can_grade        boolean not null default true,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  unique (class_id, instructor_id),
  foreign key (organization_id, class_id) references public.academy_classes (organization_id, id) on delete cascade,
  foreign key (organization_id, instructor_id) references public.academy_instructors (organization_id, id)
);
create index academy_class_instructors_instructor_idx on public.academy_class_instructors (instructor_id);

create table public.academy_programme_enrolments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  student_id       uuid not null,
  programme_id     uuid not null,
  status           text not null default 'active' check (status in ('active', 'completed', 'withdrawn')),
  enrolled_on      date not null default current_date,
  completed_on     date,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (student_id, programme_id),
  foreign key (organization_id, student_id) references public.academy_students (organization_id, id),
  foreign key (organization_id, programme_id) references public.academy_programmes (organization_id, id),
  check ((status = 'completed') = (completed_on is not null))
);

create table public.academy_enrolments (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id),
  student_id              uuid not null,
  class_id                uuid not null,
  course_id               uuid not null,
  programme_enrolment_id  uuid,
  status                  text not null default 'requested' check (status in ('requested', 'enrolled', 'completed', 'failed', 'withdrawn', 'declined')),
  enrolled_on             date,
  completed_on            date,
  final_score             numeric(5, 2) check (final_score between 0 and 100),
  final_grade             text check (final_grade is null or char_length(final_grade) <= 10),
  lesson_percent          integer check (lesson_percent between 0 and 100),
  attendance_percent      integer check (attendance_percent between 0 and 100),
  override_note           text check (override_note is null or char_length(override_note) <= 500),
  decided_by_name         text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid,
  updated_by              uuid,
  unique (organization_id, id),
  unique (student_id, class_id),
  foreign key (organization_id, student_id) references public.academy_students (organization_id, id),
  foreign key (organization_id, class_id) references public.academy_classes (organization_id, id),
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id),
  foreign key (organization_id, programme_enrolment_id) references public.academy_programme_enrolments (organization_id, id),
  check ((status in ('completed', 'failed')) = (completed_on is not null))
);
create index academy_enrolments_class_idx on public.academy_enrolments (class_id);
create index academy_enrolments_student_idx on public.academy_enrolments (student_id);

create table public.academy_sessions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  class_id         uuid not null,
  kind             text not null check (kind in ('physical', 'live', 'recorded')),
  topic            text not null check (char_length(btrim(topic)) between 2 and 200),
  starts_at        timestamptz not null,
  ends_at          timestamptz,
  place            text check (place is null or char_length(place) <= 200),
  meeting_url      text check (meeting_url is null or meeting_url ~ '^https://'),
  recording_url    text check (recording_url is null or recording_url ~ '^https://'),
  status           text not null default 'scheduled' check (status in ('scheduled', 'held', 'cancelled')),
  held_by          uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, class_id) references public.academy_classes (organization_id, id) on delete cascade,
  foreign key (organization_id, held_by) references public.academy_instructors (organization_id, id),
  check (ends_at is null or ends_at > starts_at)
);
create index academy_sessions_class_idx on public.academy_sessions (class_id, starts_at);

create table public.academy_attendance (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  session_id       uuid not null,
  enrolment_id     uuid not null,
  status           text not null check (status in ('present', 'late', 'absent', 'excused')),
  recorded_by_name text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (session_id, enrolment_id),
  foreign key (organization_id, session_id) references public.academy_sessions (organization_id, id) on delete cascade,
  foreign key (organization_id, enrolment_id) references public.academy_enrolments (organization_id, id)
);
create index academy_attendance_enrolment_idx on public.academy_attendance (enrolment_id);

create table public.academy_lesson_progress (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  enrolment_id     uuid not null,
  lesson_id        uuid not null,
  completed_at     timestamptz not null default now(),
  unique (enrolment_id, lesson_id),
  foreign key (organization_id, enrolment_id) references public.academy_enrolments (organization_id, id),
  foreign key (organization_id, lesson_id) references public.academy_lessons (organization_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Assessments
-- ---------------------------------------------------------------------------
create table public.academy_assessments (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  course_id         uuid not null,
  module_id         uuid,
  kind              text not null check (kind in ('quiz', 'exam', 'assignment', 'essay', 'practical')),
  title             text not null check (char_length(btrim(title)) between 2 and 160),
  instructions      text check (instructions is null or char_length(instructions) <= 6000),
  max_score         numeric(6, 2) not null default 100 check (max_score > 0 and max_score <= 1000),
  weight            integer not null default 0 check (weight between 0 and 100),
  max_attempts      integer not null default 1 check (max_attempts between 1 and 10),
  retake_rule       text not null default 'best' check (retake_rule in ('best', 'last')),
  time_limit_minutes integer check (time_limit_minutes between 1 and 600),
  file_allowed      boolean not null default false,
  required          boolean not null default true,
  published         boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id) on delete cascade,
  foreign key (organization_id, module_id) references public.academy_modules (organization_id, id) on delete set null (module_id),
  check (time_limit_minutes is null or kind in ('quiz', 'exam'))
);
create index academy_assessments_course_idx on public.academy_assessments (course_id);

create table public.academy_questions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  assessment_id    uuid not null,
  kind             text not null check (kind in ('single', 'multiple', 'short', 'long')),
  prompt           text not null check (char_length(btrim(prompt)) between 2 and 3000),
  options          jsonb check (options is null or (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 10)),
  answer_key       jsonb check (answer_key is null or jsonb_typeof(answer_key) = 'array'),
  points           numeric(6, 2) not null default 1 check (points > 0 and points <= 100),
  sort_order       integer not null default 10 check (sort_order between 1 and 999),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, assessment_id) references public.academy_assessments (organization_id, id) on delete cascade,
  check ((kind in ('single', 'multiple')) = (options is not null)),
  check (kind = 'long' or answer_key is not null)
);
create index academy_questions_assessment_idx on public.academy_questions (assessment_id, sort_order);

create table public.academy_submissions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  assessment_id    uuid not null,
  enrolment_id     uuid not null,
  attempt          integer not null check (attempt between 1 and 10),
  status           text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'graded')),
  answers          jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  text_answer      text check (text_answer is null or char_length(text_answer) <= 30000),
  file_path        text,
  started_at       timestamptz not null default now(),
  deadline_at      timestamptz,
  submitted_at     timestamptz,
  auto_score       numeric(7, 2),
  score            numeric(7, 2) check (score is null or score >= 0),
  feedback         text check (feedback is null or char_length(feedback) <= 4000),
  graded_by_name   text,
  graded_at        timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (assessment_id, enrolment_id, attempt),
  foreign key (organization_id, assessment_id) references public.academy_assessments (organization_id, id),
  foreign key (organization_id, enrolment_id) references public.academy_enrolments (organization_id, id),
  check (status <> 'graded' or score is not null),
  check (file_path is null or file_path ~ ('^' || organization_id::text || '/' || assessment_id::text || '/[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'))
);
create index academy_submissions_enrolment_idx on public.academy_submissions (enrolment_id);

-- ---------------------------------------------------------------------------
-- Certificates
-- ---------------------------------------------------------------------------
create table public.academy_certificates (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations (id),
  number                   text not null,
  verification_code        text not null unique check (verification_code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  kind                     text not null check (kind in ('course', 'programme')),
  student_id               uuid not null,
  enrolment_id             uuid,
  programme_enrolment_id   uuid,
  student_name             text not null,
  title                    text not null,
  final_grade              text,
  issued_on                date not null,
  status                   text not null default 'valid' check (status in ('valid', 'revoked', 'superseded')),
  signatories              jsonb not null default '[]'::jsonb check (jsonb_typeof(signatories) = 'array'),
  reissued_from            uuid,
  status_reason            text check (status_reason is null or char_length(status_reason) <= 500),
  issued_by_name           text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  created_by               uuid,
  updated_by               uuid,
  unique (organization_id, id),
  unique (organization_id, number),
  foreign key (organization_id, student_id) references public.academy_students (organization_id, id),
  foreign key (organization_id, enrolment_id) references public.academy_enrolments (organization_id, id),
  foreign key (organization_id, programme_enrolment_id) references public.academy_programme_enrolments (organization_id, id),
  foreign key (organization_id, reissued_from) references public.academy_certificates (organization_id, id),
  check ((kind = 'course') = (enrolment_id is not null and programme_enrolment_id is null)),
  check ((kind = 'programme') = (programme_enrolment_id is not null and enrolment_id is null))
);
create unique index academy_certificates_one_valid_course on public.academy_certificates (enrolment_id) where status = 'valid' and enrolment_id is not null;
create unique index academy_certificates_one_valid_programme on public.academy_certificates (programme_enrolment_id) where status = 'valid' and programme_enrolment_id is not null;
create index academy_certificates_student_idx on public.academy_certificates (student_id);

create table public.academy_certificate_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  certificate_id   uuid not null,
  event            text not null check (event in ('issued', 'revoked', 'reissued', 'superseded')),
  reason           text check (reason is null or char_length(reason) <= 500),
  by_name          text,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, certificate_id) references public.academy_certificates (organization_id, id)
);
create index academy_certificate_events_cert_idx on public.academy_certificate_events (certificate_id, created_at);

create table public.academy_verifications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  certificate_id   uuid,
  found            boolean not null,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, certificate_id) references public.academy_certificates (organization_id, id)
);
create index academy_verifications_org_idx on public.academy_verifications (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Fees, charges, payments (each payment = one finance income entry)
-- ---------------------------------------------------------------------------
create table public.academy_fees (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  kind             text not null check (kind in ('registration', 'course', 'programme')),
  course_id        uuid,
  programme_id     uuid,
  label            text not null check (char_length(btrim(label)) between 2 and 120),
  amount           numeric(14, 2) not null check (amount > 0),
  currency         text not null check (currency in ('USD', 'CDF')),
  external_only    boolean not null default false,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  foreign key (organization_id, course_id) references public.academy_courses (organization_id, id),
  foreign key (organization_id, programme_id) references public.academy_programmes (organization_id, id),
  check ((kind = 'course') = (course_id is not null)),
  check ((kind = 'programme') = (programme_id is not null))
);

create table public.academy_charges (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id),
  student_id              uuid not null,
  kind                    text not null check (kind in ('fee', 'scholarship')),
  fee_id                  uuid,
  enrolment_id            uuid,
  programme_enrolment_id  uuid,
  label                   text not null check (char_length(btrim(label)) between 2 and 160),
  amount                  numeric(14, 2) not null check (amount > 0),
  currency                text not null check (currency in ('USD', 'CDF')),
  sponsor                 text check (sponsor is null or char_length(sponsor) <= 160),
  reason                  text check (reason is null or char_length(reason) <= 500),
  status                  text not null default 'active' check (status in ('active', 'cancelled')),
  by_name                 text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  created_by              uuid,
  updated_by              uuid,
  unique (organization_id, id),
  foreign key (organization_id, student_id) references public.academy_students (organization_id, id),
  foreign key (organization_id, fee_id) references public.academy_fees (organization_id, id),
  foreign key (organization_id, enrolment_id) references public.academy_enrolments (organization_id, id),
  foreign key (organization_id, programme_enrolment_id) references public.academy_programme_enrolments (organization_id, id),
  check (kind <> 'scholarship' or reason is not null)
);
create index academy_charges_student_idx on public.academy_charges (student_id);
create unique index academy_charges_once on public.academy_charges (student_id, fee_id, coalesce(enrolment_id, programme_enrolment_id, student_id))
  where kind = 'fee' and status = 'active' and fee_id is not null;

create table public.academy_payments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  student_id       uuid not null,
  fin_entry_id     uuid not null unique,
  receipt_number   text not null,
  amount           numeric(14, 2) not null check (amount > 0),
  currency         text not null check (currency in ('USD', 'CDF')),
  received_on      date not null,
  method           text not null check (method in ('cash', 'mobile_money', 'bank', 'other')),
  reference        text check (reference is null or char_length(reference) <= 120),
  fin_status       text not null default 'pending' check (fin_status in ('pending', 'validated', 'rejected')),
  received_by_name text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  unique (organization_id, id),
  unique (organization_id, receipt_number),
  foreign key (organization_id, student_id) references public.academy_students (organization_id, id),
  foreign key (organization_id, fin_entry_id) references public.fin_entries (organization_id, id)
);
create index academy_payments_student_idx on public.academy_payments (student_id);

-- ---------------------------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------------------------
create table public.academy_announcements (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  class_id         uuid,
  title            text not null check (char_length(btrim(title)) between 2 and 160),
  body             text not null check (char_length(btrim(body)) between 2 and 4000),
  by_name          text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, class_id) references public.academy_classes (organization_id, id) on delete cascade
);
create index academy_announcements_org_idx on public.academy_announcements (organization_id, created_at desc);

-- Integration: an HR required training may point to an Academy course.
alter table public.hr_training_requirements add column course_id uuid,
  add foreign key (organization_id, course_id) references public.academy_courses (organization_id, id);
alter table public.hr_training add column course_id uuid,
  add foreign key (organization_id, course_id) references public.academy_courses (organization_id, id);

-- ---------------------------------------------------------------------------
-- Helpers (definer: they read across tables a policy cannot)
-- ---------------------------------------------------------------------------
create function app.academy_catalogue_org_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select app.permission_org_ids('academy.manage')
$$;
create function app.academy_branch_view_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(select unnest(app.branch_ids('academy.view')) union select unnest(app.branch_ids('academy.manage')) union select unnest(app.branch_ids('academy.finance')))
$$;
create function app.my_student_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.id), '{}') from public.academy_students s
  where s.status <> 'withdrawn'
    and (s.profile_id = (select auth.uid())
         or s.person_id in (select p.id from public.persons p where p.profile_id = (select auth.uid())))
$$;
create function app.my_instructor_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(i.id), '{}') from public.academy_instructors i
  where i.status = 'approved'
    and (i.profile_id = (select auth.uid())
         or i.person_id in (select p.id from public.persons p where p.profile_id = (select auth.uid())))
$$;
create function app.academy_taught_class_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(ci.class_id), '{}') from public.academy_class_instructors ci where ci.instructor_id = any (app.my_instructor_ids())
$$;
create function app.academy_grading_class_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(ci.class_id), '{}') from public.academy_class_instructors ci where ci.instructor_id = any (app.my_instructor_ids()) and ci.can_grade
$$;
create function app.academy_taught_course_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct c.course_id), '{}') from public.academy_classes c where c.id = any (app.academy_taught_class_ids())
$$;
-- Classes managed by branch, plus those an instructor teaches.
create function app.academy_class_view_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.id), '{}') from public.academy_classes c
  where c.branch_id = any (app.academy_branch_view_ids()) or c.id = any (app.academy_taught_class_ids())
$$;
create function app.academy_class_manage_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.id), '{}') from public.academy_classes c where c.branch_id = any (app.branch_ids('academy.manage'))
$$;
create function app.my_enrolment_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(e.id), '{}') from public.academy_enrolments e where e.student_id = any (app.my_student_ids())
$$;
-- Classes the signed-in student has asked for or attends.
create function app.academy_learning_class_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(e.class_id), '{}') from public.academy_enrolments e
  where e.student_id = any (app.my_student_ids()) and e.status in ('requested', 'enrolled', 'completed', 'failed')
$$;
-- Courses whose content the student may open: an enrolment that is running or finished.
create function app.academy_learning_course_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct e.course_id), '{}') from public.academy_enrolments e join public.academy_classes c on c.id = e.class_id
  where e.student_id = any (app.my_student_ids()) and e.status in ('enrolled', 'completed', 'failed') and c.status <> 'cancelled'
$$;
-- Students a reader may see: by branch, self, or enrolled in a class the reader teaches.
create function app.academy_visible_student_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct s.id), '{}') from public.academy_students s
  where s.branch_id = any (app.academy_branch_view_ids()) or s.id = any (app.my_student_ids())
     or exists (select 1 from public.academy_enrolments e where e.student_id = s.id and e.class_id = any (app.academy_taught_class_ids()))
$$;
create function app.academy_course_editor(p_course uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.academy_courses c where c.id = p_course
                 and (c.organization_id = any (app.academy_catalogue_org_ids()) or c.id = any (app.academy_taught_course_ids())))
$$;
-- Private files. academy-content: {org}/{course}/{uuid}/{file} and {org}/signatures/{uuid}/{file}.
create function app.academy_content_readable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(p_path, '/', 2) = 'signatures' then
      split_part(p_path, '/', 1) = any (select unnest(app.permission_org_ids('academy.certify'))::text union select unnest(app.academy_catalogue_org_ids())::text)
      or exists (select 1 from public.academy_certificates c where c.organization_id::text = split_part(p_path, '/', 1) and c.student_id = any (app.my_student_ids()) and c.status = 'valid')
    else exists (select 1 from public.academy_resources r where r.storage_path = p_path
                 and (app.academy_course_editor(r.course_id) or r.course_id = any (app.academy_learning_course_ids())))
  end
$$;
create function app.academy_content_writable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when split_part(p_path, '/', 2) = 'signatures' then split_part(p_path, '/', 1) = any (select unnest(app.permission_org_ids('academy.certify'))::text)
    else exists (select 1 from public.academy_courses c where c.organization_id::text = split_part(p_path, '/', 1) and c.id::text = split_part(p_path, '/', 2)
                 and app.academy_course_editor(c.id))
  end
$$;
-- academy-submissions: {org}/{assessment}/{student}/{uuid}/{file}.
create function app.academy_submission_readable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select split_part(p_path, '/', 3) = any (select unnest(app.my_student_ids())::text)
      or exists (select 1 from public.academy_submissions s join public.academy_enrolments e on e.id = s.enrolment_id
                 where s.file_path = p_path and (e.class_id = any (app.academy_grading_class_ids()) or e.class_id = any (app.academy_class_manage_ids())))
$$;
create function app.academy_submission_writable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.academy_assessments a join public.academy_enrolments e on e.course_id = a.course_id
                 where a.id::text = split_part(p_path, '/', 2) and a.organization_id::text = split_part(p_path, '/', 1)
                   and e.student_id::text = split_part(p_path, '/', 3) and e.student_id = any (app.my_student_ids())
                   and e.status = 'enrolled' and a.published and a.file_allowed)
$$;
revoke all on function app.academy_catalogue_org_ids(), app.academy_branch_view_ids(), app.my_student_ids(), app.my_instructor_ids(), app.academy_taught_class_ids(),
  app.academy_grading_class_ids(), app.academy_taught_course_ids(), app.academy_class_view_ids(), app.academy_class_manage_ids(), app.my_enrolment_ids(),
  app.academy_learning_class_ids(), app.academy_learning_course_ids(), app.academy_visible_student_ids(), app.academy_course_editor(uuid), app.academy_content_readable(text),
  app.academy_content_writable(text), app.academy_submission_readable(text), app.academy_submission_writable(text) from public;
grant execute on function app.academy_catalogue_org_ids(), app.academy_branch_view_ids(), app.my_student_ids(), app.my_instructor_ids(), app.academy_taught_class_ids(),
  app.academy_grading_class_ids(), app.academy_taught_course_ids(), app.academy_class_view_ids(), app.academy_class_manage_ids(), app.my_enrolment_ids(),
  app.academy_learning_class_ids(), app.academy_learning_course_ids(), app.academy_visible_student_ids(), app.academy_course_editor(uuid), app.academy_content_readable(text),
  app.academy_content_writable(text), app.academy_submission_readable(text), app.academy_submission_writable(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Common triggers, row-level security, audit
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['academy_settings', 'academy_signatories', 'academy_schools', 'academy_programmes', 'academy_courses', 'academy_modules', 'academy_lessons',
                           'academy_resources', 'academy_students', 'academy_applications', 'academy_instructors', 'academy_classes', 'academy_programme_enrolments',
                           'academy_enrolments', 'academy_sessions', 'academy_attendance', 'academy_assessments', 'academy_questions', 'academy_submissions',
                           'academy_certificates', 'academy_fees', 'academy_charges', 'academy_payments', 'academy_announcements'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
    execute format('create trigger zz_stamp before insert or update on public.%I for each row execute function app.stamp()', t);
  end loop;
  foreach t in array array['academy_programme_courses', 'academy_prerequisites', 'academy_class_instructors', 'academy_lesson_progress', 'academy_certificate_events',
                           'academy_verifications'] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.lock_tenant_key()', t || '_lock_tenant', t);
  end loop;
  foreach t in array array['academy_settings', 'academy_signatories', 'academy_schools', 'academy_programmes', 'academy_courses', 'academy_programme_courses',
                           'academy_prerequisites', 'academy_modules', 'academy_lessons', 'academy_resources', 'academy_students', 'academy_applications',
                           'academy_instructors', 'academy_classes', 'academy_class_instructors', 'academy_programme_enrolments', 'academy_enrolments',
                           'academy_sessions', 'academy_attendance', 'academy_lesson_progress', 'academy_assessments', 'academy_questions', 'academy_submissions',
                           'academy_certificates', 'academy_certificate_events', 'academy_verifications', 'academy_fees', 'academy_charges', 'academy_payments',
                           'academy_announcements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['academy_settings', 'academy_signatories', 'academy_schools', 'academy_programmes', 'academy_courses', 'academy_programme_courses',
                           'academy_prerequisites', 'academy_modules', 'academy_lessons', 'academy_resources', 'academy_classes', 'academy_class_instructors',
                           'academy_programme_enrolments', 'academy_enrolments', 'academy_sessions', 'academy_attendance', 'academy_assessments', 'academy_questions',
                           'academy_certificates', 'academy_fees', 'academy_charges', 'academy_payments', 'academy_announcements'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit()', t);
  end loop;
end $$;
create trigger audit after insert or update or delete on public.academy_students for each row execute function app.audit('phone', 'email', 'city', 'invite_token_hash', 'invite_email');
create trigger audit after insert or update or delete on public.academy_applications for each row execute function app.audit('phone', 'email', 'city', 'motivation', 'church_background');
create trigger audit after insert or update or delete on public.academy_instructors for each row execute function app.audit('phone', 'email', 'invite_token_hash', 'invite_email');
create trigger audit after insert or update or delete on public.academy_submissions for each row execute function app.audit('answers', 'text_answer', 'feedback');
create trigger academy_certificate_events_append_only before update or delete on public.academy_certificate_events for each row execute function app.append_only();
create trigger academy_verifications_append_only before update or delete on public.academy_verifications for each row execute function app.append_only();

-- A record that changes only through its own functions.
create function app.academy_flow_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.academy_flow', true), '') <> 'on' then
    raise exception 'this record changes through its own actions' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger academy_applications_guard before insert or update or delete on public.academy_applications for each row execute function app.academy_flow_guard();
create trigger academy_enrolments_guard before insert or update or delete on public.academy_enrolments for each row execute function app.academy_flow_guard();
create trigger academy_programme_enrolments_guard before insert or update or delete on public.academy_programme_enrolments for each row execute function app.academy_flow_guard();
create trigger academy_lesson_progress_guard before insert or update or delete on public.academy_lesson_progress for each row execute function app.academy_flow_guard();
create trigger academy_submissions_guard before insert or update or delete on public.academy_submissions for each row execute function app.academy_flow_guard();
create trigger academy_certificates_guard before insert or update or delete on public.academy_certificates for each row execute function app.academy_flow_guard();
create trigger academy_certificate_events_guard before insert on public.academy_certificate_events for each row execute function app.academy_flow_guard();
create trigger academy_payments_guard before insert or update or delete on public.academy_payments for each row execute function app.academy_flow_guard();
create trigger academy_verifications_guard before insert on public.academy_verifications for each row execute function app.academy_flow_guard();

-- Students: number set by the database; the login link only through an invitation.
create function app.academy_student_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n integer; v_prefix text; v_api boolean := current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.academy_flow', true), '') <> 'on';
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext(new.organization_id::text || 'STU'));
    select coalesce((select s.student_prefix from public.academy_settings s where s.organization_id = new.organization_id), 'STU') into v_prefix;
    select coalesce(max(substring(x.student_number from '\d+$')::int), 0) + 1 into n from public.academy_students x where x.organization_id = new.organization_id;
    new.student_number := v_prefix || '-' || lpad(n::text, 5, '0');
    if v_api then
      new.profile_id := null; new.invite_token_hash := null; new.invite_expires_at := null; new.invite_email := null;
      if new.person_id is not null then
        select p.profile_id into new.profile_id from public.persons p where p.id = new.person_id;
      end if;
    end if;
  elsif v_api then
    if new.student_number <> old.student_number or new.profile_id is distinct from old.profile_id or new.person_id is distinct from old.person_id
       or new.external <> old.external or new.invite_token_hash is distinct from old.invite_token_hash then
      raise exception 'number, login and membership link change through their own actions' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger academy_students_guard before insert or update on public.academy_students for each row execute function app.academy_student_guard();

create function app.academy_instructor_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_api boolean := current_setting('role', true) in ('authenticated', 'anon') and coalesce(current_setting('app.academy_flow', true), '') <> 'on';
begin
  if v_api then
    if tg_op = 'INSERT' then
      new.status := 'pending'; new.approved_by_name := null; new.approved_at := null; new.profile_id := null;
      new.invite_token_hash := null; new.invite_expires_at := null; new.invite_email := null;
      if new.person_id is not null then select p.profile_id into new.profile_id from public.persons p where p.id = new.person_id; end if;
    elsif new.status is distinct from old.status or new.profile_id is distinct from old.profile_id or new.person_id is distinct from old.person_id
          or new.kind is distinct from old.kind or new.branch_id is distinct from old.branch_id or new.invite_token_hash is distinct from old.invite_token_hash then
      raise exception 'approval, kind and login change through their own actions' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger academy_instructors_guard before insert or update on public.academy_instructors for each row execute function app.academy_instructor_guard();

-- A branch instructor teaches only in their branch; only approved instructors are assigned.
create function app.academy_class_instructor_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare i public.academy_instructors; c public.academy_classes;
begin
  select * into i from public.academy_instructors where id = new.instructor_id;
  select * into c from public.academy_classes where id = new.class_id;
  if i.status <> 'approved' then raise exception 'only an approved instructor is assigned' using errcode = '23514'; end if;
  if i.kind = 'branch' and i.branch_id <> c.branch_id then raise exception 'a branch instructor teaches in their own branch' using errcode = '23514'; end if;
  return new;
end $$;
create trigger academy_class_instructors_check before insert or update on public.academy_class_instructors for each row execute function app.academy_class_instructor_check();

create function app.academy_resource_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.uploaded_by_name := app.my_name();
  elsif new.storage_path is distinct from old.storage_path or new.course_id is distinct from old.course_id then
    raise exception 'a stored file is replaced by a new resource' using errcode = '42501';
  end if;
  if new.lesson_id is not null and not exists (select 1 from public.academy_lessons l where l.id = new.lesson_id and l.course_id = new.course_id) then
    raise exception 'this lesson belongs to another course' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger academy_resources_before before insert or update on public.academy_resources for each row execute function app.academy_resource_before();

create function app.academy_lesson_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.academy_modules m where m.id = new.module_id and m.course_id = new.course_id) then
    raise exception 'this module belongs to another course' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger academy_lessons_before before insert or update on public.academy_lessons for each row execute function app.academy_lesson_before();

-- Attendance only for enrolments of the session's class; the recorder's name is kept.
create function app.academy_attendance_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.academy_sessions s join public.academy_enrolments e on e.class_id = s.class_id
                 where s.id = new.session_id and e.id = new.enrolment_id and e.status in ('enrolled', 'completed', 'failed') and s.status <> 'cancelled') then
    raise exception 'this student is not in the class of this session' using errcode = '23514';
  end if;
  new.recorded_by_name := app.my_name();
  return new;
end $$;
create trigger academy_attendance_before before insert or update on public.academy_attendance for each row execute function app.academy_attendance_before();

create function app.academy_announcement_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.by_name := app.my_name(); end if;
  return new;
end $$;
create trigger academy_announcements_before before insert on public.academy_announcements for each row execute function app.academy_announcement_before();

create function app.academy_charge_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.by_name := app.my_name();
  elsif (to_jsonb(new) - array['status', 'updated_at', 'updated_by']) <> (to_jsonb(old) - array['status', 'updated_at', 'updated_by']) or old.status <> 'active' then
    raise exception 'a charge is cancelled and replaced, never edited' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger academy_charges_before before insert or update on public.academy_charges for each row execute function app.academy_charge_before();

-- The finance decision on a payment's income entry shows on the payment.
create function app.academy_fin_status_sync() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform set_config('app.academy_flow', 'on', true);
    update public.academy_payments set fin_status = new.status where fin_entry_id = new.id;
    perform set_config('app.academy_flow', 'off', true);
  end if;
  return null;
end $$;
create trigger academy_fin_status_sync after update of status on public.fin_entries for each row execute function app.academy_fin_status_sync();

revoke all on function app.academy_flow_guard(), app.academy_student_guard(), app.academy_instructor_guard(), app.academy_class_instructor_check(),
  app.academy_resource_before(), app.academy_lesson_before(), app.academy_attendance_before(), app.academy_announcement_before(), app.academy_charge_before(),
  app.academy_fin_status_sync() from public;

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
-- Settings: academy staff read; catalogue managers write (through functions for the finance account).
create policy academy_settings_select on public.academy_settings for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or organization_id = any ((select app.permission_org_ids('academy.finance'))::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.certify'))::uuid[]));
create policy academy_signatories_select on public.academy_signatories for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('academy.certify'))::uuid[]) or organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]));
create policy academy_signatories_insert on public.academy_signatories for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('academy.certify'))::uuid[]));
create policy academy_signatories_update on public.academy_signatories for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('academy.certify'))::uuid[])) with check (organization_id = any ((select app.permission_org_ids('academy.certify'))::uuid[]));

-- Catalogue: anyone signed in to the church or studying there reads published items; managers read and write everything.
create policy academy_schools_select on public.academy_schools for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) or exists (select 1 from public.academy_students s where s.organization_id = academy_schools.organization_id and s.id = any ((select app.my_student_ids())::uuid[]))
         or organization_id in (select i.organization_id from public.academy_instructors i where i.id = any ((select app.my_instructor_ids())::uuid[])));
create policy academy_programmes_select on public.academy_programmes for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or (status = 'published' and (organization_id = any ((select app.org_ids())::uuid[])
             or exists (select 1 from public.academy_students s where s.organization_id = academy_programmes.organization_id and s.id = any ((select app.my_student_ids())::uuid[])))));
create policy academy_courses_select on public.academy_courses for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or id = any ((select app.academy_taught_course_ids())::uuid[]) or id = any ((select app.academy_learning_course_ids())::uuid[])
         or (status = 'published' and (organization_id = any ((select app.org_ids())::uuid[])
             or exists (select 1 from public.academy_students s where s.organization_id = academy_courses.organization_id and s.id = any ((select app.my_student_ids())::uuid[])))));
create policy academy_programme_courses_select on public.academy_programme_courses for select to authenticated
  using (exists (select 1 from public.academy_programmes p where p.id = programme_id));
create policy academy_prerequisites_select on public.academy_prerequisites for select to authenticated
  using (exists (select 1 from public.academy_courses c where c.id = course_id));
do $$
declare t text;
begin
  foreach t in array array['academy_schools', 'academy_programmes', 'academy_courses', 'academy_programme_courses', 'academy_prerequisites'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[])) with check (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]))', t || '_update', t);
  end loop;
  foreach t in array array['academy_programme_courses', 'academy_prerequisites'] loop
    execute format('create policy %I on public.%I for delete to authenticated using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]))', t || '_delete', t);
  end loop;
end $$;

-- Course content: editors (catalogue managers, the course's instructors) and enrolled students (published lessons only).
create policy academy_modules_select on public.academy_modules for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or course_id = any ((select app.academy_taught_course_ids())::uuid[]) or course_id = any ((select app.academy_learning_course_ids())::uuid[]));
create policy academy_lessons_select on public.academy_lessons for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or course_id = any ((select app.academy_taught_course_ids())::uuid[]) or (published and course_id = any ((select app.academy_learning_course_ids())::uuid[])));
create policy academy_resources_select on public.academy_resources for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or course_id = any ((select app.academy_taught_course_ids())::uuid[])
         or (course_id = any ((select app.academy_learning_course_ids())::uuid[]) and (lesson_id is null or exists (select 1 from public.academy_lessons l where l.id = lesson_id and l.published))));
create policy academy_assessments_select on public.academy_assessments for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or course_id = any ((select app.academy_taught_course_ids())::uuid[]) or (published and course_id = any ((select app.academy_learning_course_ids())::uuid[])));
-- Questions and their answer keys: never to students.
create policy academy_questions_select on public.academy_questions for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[])
         or exists (select 1 from public.academy_assessments a where a.id = assessment_id and a.course_id = any ((select app.academy_taught_course_ids())::uuid[])));
do $$
declare t text;
begin
  foreach t in array array['academy_modules', 'academy_lessons', 'academy_resources', 'academy_assessments'] loop
    execute format('create policy %I on public.%I for insert to authenticated with check ((select app.academy_course_editor(course_id)))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select app.academy_course_editor(course_id))) with check ((select app.academy_course_editor(course_id)))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select app.academy_course_editor(course_id)))', t || '_delete', t);
  end loop;
end $$;
create policy academy_questions_insert on public.academy_questions for insert to authenticated
  with check (exists (select 1 from public.academy_assessments a where a.id = assessment_id and app.academy_course_editor(a.course_id)));
create policy academy_questions_update on public.academy_questions for update to authenticated
  using (exists (select 1 from public.academy_assessments a where a.id = assessment_id and app.academy_course_editor(a.course_id)))
  with check (exists (select 1 from public.academy_assessments a where a.id = assessment_id and app.academy_course_editor(a.course_id)));
create policy academy_questions_delete on public.academy_questions for delete to authenticated
  using (exists (select 1 from public.academy_assessments a where a.id = assessment_id and app.academy_course_editor(a.course_id)));

-- Students and applications.
create policy academy_students_select on public.academy_students for select to authenticated
  using (id = any ((select app.academy_visible_student_ids())::uuid[]));
create policy academy_students_insert on public.academy_students for insert to authenticated
  with check (branch_id = any ((select app.branch_ids('academy.manage'))::uuid[]));
create policy academy_students_update on public.academy_students for update to authenticated
  using (branch_id = any ((select app.branch_ids('academy.manage'))::uuid[])) with check (branch_id = any ((select app.branch_ids('academy.manage'))::uuid[]));
create policy academy_applications_select on public.academy_applications for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[]));

-- Instructors: academy staff, and each instructor their own record.
create policy academy_instructors_select on public.academy_instructors for select to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or branch_id = any ((select app.academy_branch_view_ids())::uuid[]) or id = any ((select app.my_instructor_ids())::uuid[])
         or (profile_id = (select auth.uid()))
         or exists (select 1 from public.academy_class_instructors ci where ci.instructor_id = academy_instructors.id
                    and (ci.class_id = any ((select app.academy_taught_class_ids())::uuid[]) or ci.class_id = any ((select app.academy_learning_class_ids())::uuid[]))));
create policy academy_instructors_insert on public.academy_instructors for insert to authenticated
  with check (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or (kind = 'branch' and branch_id = any ((select app.branch_ids('academy.manage'))::uuid[])));
create policy academy_instructors_update on public.academy_instructors for update to authenticated
  using (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or (kind = 'branch' and branch_id = any ((select app.branch_ids('academy.manage'))::uuid[]))
         or id = any ((select app.my_instructor_ids())::uuid[]))
  with check (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or (kind = 'branch' and branch_id = any ((select app.branch_ids('academy.manage'))::uuid[]))
              or id = any ((select app.my_instructor_ids())::uuid[]));

-- Classes, their instructors, sessions, attendance.
create policy academy_classes_select on public.academy_classes for select to authenticated
  using (id = any ((select app.academy_class_view_ids())::uuid[]) or id = any ((select app.academy_learning_class_ids())::uuid[])
         or (status in ('open', 'running') and self_enrol and exists (select 1 from public.academy_courses c where c.id = course_id and c.status = 'published')
             and (organization_id = any ((select app.org_ids())::uuid[])
                  or exists (select 1 from public.academy_students s where s.organization_id = academy_classes.organization_id and s.id = any ((select app.my_student_ids())::uuid[])))));
create policy academy_classes_insert on public.academy_classes for insert to authenticated with check (branch_id = any ((select app.branch_ids('academy.manage'))::uuid[]));
create policy academy_classes_update on public.academy_classes for update to authenticated
  using (branch_id = any ((select app.branch_ids('academy.manage'))::uuid[])) with check (branch_id = any ((select app.branch_ids('academy.manage'))::uuid[]));
create policy academy_class_instructors_select on public.academy_class_instructors for select to authenticated
  using (class_id = any ((select app.academy_class_view_ids())::uuid[]) or class_id = any ((select app.academy_learning_class_ids())::uuid[]));
create policy academy_class_instructors_insert on public.academy_class_instructors for insert to authenticated
  with check (class_id = any ((select app.academy_class_manage_ids())::uuid[]));
create policy academy_class_instructors_update on public.academy_class_instructors for update to authenticated
  using (class_id = any ((select app.academy_class_manage_ids())::uuid[])) with check (class_id = any ((select app.academy_class_manage_ids())::uuid[]));
create policy academy_class_instructors_delete on public.academy_class_instructors for delete to authenticated
  using (class_id = any ((select app.academy_class_manage_ids())::uuid[]));
create policy academy_sessions_select on public.academy_sessions for select to authenticated
  using (class_id = any ((select app.academy_class_view_ids())::uuid[]) or class_id = any ((select app.academy_learning_class_ids())::uuid[]));
create policy academy_sessions_insert on public.academy_sessions for insert to authenticated
  with check (class_id = any ((select app.academy_class_manage_ids())::uuid[]) or class_id = any ((select app.academy_taught_class_ids())::uuid[]));
create policy academy_sessions_update on public.academy_sessions for update to authenticated
  using (class_id = any ((select app.academy_class_manage_ids())::uuid[]) or class_id = any ((select app.academy_taught_class_ids())::uuid[]))
  with check (class_id = any ((select app.academy_class_manage_ids())::uuid[]) or class_id = any ((select app.academy_taught_class_ids())::uuid[]));
create policy academy_attendance_select on public.academy_attendance for select to authenticated
  using (enrolment_id = any ((select app.my_enrolment_ids())::uuid[])
         or exists (select 1 from public.academy_sessions s where s.id = session_id and s.class_id = any ((select app.academy_class_view_ids())::uuid[])));
create policy academy_attendance_insert on public.academy_attendance for insert to authenticated
  with check (exists (select 1 from public.academy_sessions s where s.id = session_id
                      and (s.class_id = any ((select app.academy_class_manage_ids())::uuid[]) or s.class_id = any ((select app.academy_taught_class_ids())::uuid[]))));
create policy academy_attendance_update on public.academy_attendance for update to authenticated
  using (exists (select 1 from public.academy_sessions s where s.id = session_id
                 and (s.class_id = any ((select app.academy_class_manage_ids())::uuid[]) or s.class_id = any ((select app.academy_taught_class_ids())::uuid[]))))
  with check (exists (select 1 from public.academy_sessions s where s.id = session_id
                      and (s.class_id = any ((select app.academy_class_manage_ids())::uuid[]) or s.class_id = any ((select app.academy_taught_class_ids())::uuid[]))));

-- Enrolments, progress, submissions: changed only through functions.
create policy academy_programme_enrolments_select on public.academy_programme_enrolments for select to authenticated
  using (student_id = any ((select app.academy_visible_student_ids())::uuid[]));
create policy academy_enrolments_select on public.academy_enrolments for select to authenticated
  using (student_id = any ((select app.my_student_ids())::uuid[]) or class_id = any ((select app.academy_class_view_ids())::uuid[]));
create policy academy_lesson_progress_select on public.academy_lesson_progress for select to authenticated
  using (enrolment_id = any ((select app.my_enrolment_ids())::uuid[])
         or exists (select 1 from public.academy_enrolments e where e.id = enrolment_id and e.class_id = any ((select app.academy_class_view_ids())::uuid[])));
create policy academy_submissions_select on public.academy_submissions for select to authenticated
  using (enrolment_id = any ((select app.my_enrolment_ids())::uuid[])
         or exists (select 1 from public.academy_enrolments e where e.id = enrolment_id
                    and (e.class_id = any ((select app.academy_taught_class_ids())::uuid[]) or e.class_id = any ((select app.academy_class_manage_ids())::uuid[])
                         or e.class_id = any ((select app.academy_class_view_ids())::uuid[]))));

-- Certificates: the student, academy staff by branch, certifiers.
create policy academy_certificates_select on public.academy_certificates for select to authenticated
  using (student_id = any ((select app.academy_visible_student_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.certify'))::uuid[]));
create policy academy_certificate_events_select on public.academy_certificate_events for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('academy.certify'))::uuid[]) or organization_id = any ((select app.academy_catalogue_org_ids())::uuid[])
         or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[]));
create policy academy_verifications_select on public.academy_verifications for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('academy.certify'))::uuid[]) or organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]));

-- Fees, charges, payments.
create policy academy_fees_select on public.academy_fees for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('academy.finance'))::uuid[]) or organization_id = any ((select app.academy_catalogue_org_ids())::uuid[])
         or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
         or (active and (organization_id = any ((select app.org_ids())::uuid[])
             or exists (select 1 from public.academy_students s where s.organization_id = academy_fees.organization_id and s.id = any ((select app.my_student_ids())::uuid[])))));
create policy academy_fees_insert on public.academy_fees for insert to authenticated with check (organization_id = any ((select app.permission_org_ids('academy.finance'))::uuid[]));
create policy academy_fees_update on public.academy_fees for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('academy.finance'))::uuid[])) with check (organization_id = any ((select app.permission_org_ids('academy.finance'))::uuid[]));
create policy academy_charges_select on public.academy_charges for select to authenticated
  using (student_id = any ((select app.my_student_ids())::uuid[])
         or exists (select 1 from public.academy_students s where s.id = student_id and s.branch_id = any ((select app.branch_ids('academy.finance'))::uuid[])));
create policy academy_charges_insert on public.academy_charges for insert to authenticated
  with check (exists (select 1 from public.academy_students s where s.id = student_id and s.branch_id = any ((select app.branch_ids('academy.finance'))::uuid[])));
create policy academy_charges_update on public.academy_charges for update to authenticated
  using (exists (select 1 from public.academy_students s where s.id = student_id and s.branch_id = any ((select app.branch_ids('academy.finance'))::uuid[])))
  with check (exists (select 1 from public.academy_students s where s.id = student_id and s.branch_id = any ((select app.branch_ids('academy.finance'))::uuid[])));
create policy academy_payments_select on public.academy_payments for select to authenticated
  using (student_id = any ((select app.my_student_ids())::uuid[])
         or exists (select 1 from public.academy_students s where s.id = student_id and s.branch_id = any ((select app.branch_ids('academy.finance'))::uuid[])));

-- Announcements: academy-wide ones to every student of the church; class ones to the class.
create policy academy_announcements_select on public.academy_announcements for select to authenticated
  using ((class_id is null and (organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]) or organization_id = any ((select app.permission_org_ids('academy.view'))::uuid[])
                                or exists (select 1 from public.academy_students s where s.organization_id = academy_announcements.organization_id and s.id = any ((select app.my_student_ids())::uuid[]))
                                or organization_id in (select i.organization_id from public.academy_instructors i where i.id = any ((select app.my_instructor_ids())::uuid[]))))
         or class_id = any ((select app.academy_class_view_ids())::uuid[]) or class_id = any ((select app.academy_learning_class_ids())::uuid[]));
create policy academy_announcements_insert on public.academy_announcements for insert to authenticated
  with check ((class_id is null and organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]))
              or class_id = any ((select app.academy_class_manage_ids())::uuid[]) or class_id = any ((select app.academy_taught_class_ids())::uuid[]));
create policy academy_announcements_delete on public.academy_announcements for delete to authenticated
  using ((class_id is null and organization_id = any ((select app.academy_catalogue_org_ids())::uuid[]))
         or class_id = any ((select app.academy_class_manage_ids())::uuid[]) or class_id = any ((select app.academy_taught_class_ids())::uuid[]));

grant insert, update on public.academy_signatories, public.academy_schools, public.academy_programmes, public.academy_courses, public.academy_programme_courses,
  public.academy_prerequisites, public.academy_modules, public.academy_lessons, public.academy_resources, public.academy_assessments, public.academy_questions,
  public.academy_students, public.academy_instructors, public.academy_classes, public.academy_class_instructors, public.academy_sessions, public.academy_attendance,
  public.academy_fees, public.academy_charges, public.academy_announcements to authenticated;
grant delete on public.academy_programme_courses, public.academy_prerequisites, public.academy_modules, public.academy_lessons, public.academy_resources,
  public.academy_assessments, public.academy_questions, public.academy_class_instructors, public.academy_announcements to authenticated;

-- ---------------------------------------------------------------------------
-- Private storage
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('academy-content', 'academy-content', false, 52428800,
        array['application/pdf', 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/ogg', 'image/jpeg', 'image/png', 'image/webp']),
       ('academy-submissions', 'academy-submissions', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy "academy-content read" on storage.objects for select to authenticated
  using (bucket_id = 'academy-content' and (select app.academy_content_readable(name)));
create policy "academy-content put" on storage.objects for insert to authenticated
  with check (bucket_id = 'academy-content' and (select app.academy_content_writable(name)));
create policy "academy-content remove" on storage.objects for delete to authenticated
  using (bucket_id = 'academy-content' and (select app.academy_content_writable(name)));
create policy "academy-submissions read" on storage.objects for select to authenticated
  using (bucket_id = 'academy-submissions' and (select app.academy_submission_readable(name)));
create policy "academy-submissions put" on storage.objects for insert to authenticated
  with check (bucket_id = 'academy-submissions' and (select app.academy_submission_writable(name)));
