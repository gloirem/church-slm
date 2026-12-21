-- Seed 01 · reference data every environment needs (idempotent: safe to re-run).
-- Apply after the migrations. Policies refer to the permission codes below, so
-- production needs this file too (see supabase/README.md).

-- ---------------------------------------------------------------------------
-- Currencies (DRC first market)
-- ---------------------------------------------------------------------------
insert into public.currencies (code, name, minor_units) values
  ('USD', '{"fr": "Dollar américain", "en": "US dollar"}', 2),
  ('CDF', '{"fr": "Franc congolais",  "en": "Congolese franc"}', 2)
on conflict (code) do update set name = excluded.name, minor_units = excluded.minor_units;

-- ---------------------------------------------------------------------------
-- Modules. `core` is always on. Gating something today: core, people,
-- custom_roles, multi_site (Phase 1) and website, sermons, events (Phase 2).
-- The others are listed so plans can be described now.
-- ---------------------------------------------------------------------------
insert into public.modules (code, name, is_core) values
  ('core',          '{"fr": "Socle",                     "en": "Core"}',              true),
  ('people',        '{"fr": "Personnes et membres",      "en": "People and membership"}', false),
  ('custom_roles',  '{"fr": "Rôles personnalisés",       "en": "Custom roles"}',      false),
  ('multi_site',    '{"fr": "Régions et multi-sites",    "en": "Regions and multi-site"}', false),
  ('attendance',    '{"fr": "Présences",                 "en": "Attendance"}',        false),
  ('website',       '{"fr": "Site web",                  "en": "Website"}',           false),
  ('sermons',       '{"fr": "Prédications",              "en": "Sermons"}',           false),
  ('ministries',    '{"fr": "Ministères",                "en": "Ministries"}',        false),
  ('events',        '{"fr": "Événements",                "en": "Events"}',            false),
  ('communication', '{"fr": "Communication",             "en": "Communication"}',     false),
  ('bible_reading', '{"fr": "Lecture biblique",          "en": "Bible reading"}',     false),
  ('finance',       '{"fr": "Finances",                  "en": "Finance"}',           false),
  ('pastoral',      '{"fr": "Accompagnement pastoral",   "en": "Pastoral care"}',     false),
  ('academy',       '{"fr": "Académie",                  "en": "Academy"}',           false),
  ('hr',            '{"fr": "Ressources humaines",       "en": "Human resources"}',   false),
  ('planning',      '{"fr": "Planification pastorale",   "en": "Pastoral planning"}', false)
on conflict (code) do update set name = excluded.name, is_core = excluded.is_core;

-- ---------------------------------------------------------------------------
-- Permission catalogue (Phase 1 + Phase 2 tables; later phases add their own).
-- cms.* and inquiries.* belong to module `website`: without it no CMS at all.
-- Sermon and event tables additionally need their own module (see the policies).
-- ---------------------------------------------------------------------------
insert into public.permissions (code, scope_kind, module_code, description) values
  ('platform.tenants.manage', 'platform', 'core', '{"en": "Create, suspend and subscribe organizations"}'),
  ('platform.plans.manage',   'platform', 'core', '{"en": "Manage plans and their modules"}'),
  ('platform.access.manage',  'platform', 'core', '{"en": "Grant and revoke platform roles"}'),
  ('platform.audit.view',     'platform', 'core', '{"en": "Read platform-level audit events"}'),
  ('organization.edit',       'tenant',   'core', '{"en": "Edit the organization name, locale and timezone"}'),
  ('structure.manage',        'tenant',   'core', '{"en": "Manage regions and branches"}'),
  ('settings.view',           'tenant',   'core', '{"en": "Read settings"}'),
  ('settings.manage',         'tenant',   'core', '{"en": "Change settings"}'),
  ('access.view',             'tenant',   'core', '{"en": "See who holds which role"}'),
  ('access.manage',           'tenant',   'core', '{"en": "Invite users, grant and revoke roles"}'),
  ('audit.view',              'tenant',   'core', '{"en": "Read the audit and access logs"}'),
  ('roles.manage',            'tenant',   'custom_roles', '{"en": "Create and edit custom roles"}'),
  ('persons.view',            'tenant',   'people', '{"en": "See person records"}'),
  ('persons.create',          'tenant',   'people', '{"en": "Add person records"}'),
  ('persons.edit',            'tenant',   'people', '{"en": "Edit person records, branch and login link"}'),
  ('persons.archive',         'tenant',   'people', '{"en": "Archive and restore person records"}'),
  ('persons.export',          'tenant',   'people', '{"en": "Export person records (enforced by the export function, not by RLS)"}'),
  ('attendance.view',         'tenant',   'attendance', '{"en": "See attendance sessions and who was present"}'),
  ('attendance.record',       'tenant',   'attendance', '{"en": "Open a session, mark people present, enter counts, close it"}'),
  ('attendance.manage',       'tenant',   'attendance', '{"en": "Reopen a closed session and correct it, with a reason"}'),
  ('services.plan',           'tenant',   'attendance', '{"en": "Plan services: details, programme, team assignments, templates, volunteer directory"}'),
  ('children.checkin',        'tenant',   'attendance', '{"en": "Check children in and release them to an authorised contact"}'),
  ('children.care',           'tenant',   'attendance', '{"en": "Read and write allergy and care notes and incident reports of children"}'),
  ('facilities.view',         'tenant',   'attendance', '{"en": "See rooms, equipment, bookings and maintenance"}'),
  ('facilities.book',         'tenant',   'attendance', '{"en": "Request a booking of a room or of equipment"}'),
  ('facilities.manage',       'tenant',   'attendance', '{"en": "Manage rooms and equipment, approve bookings, record maintenance"}'),
  ('tasks.manage',            'tenant',   'attendance', '{"en": "Assign and follow operational tasks"}'),
  -- Division 03. PROPOSED. None of these shows a pastoral case: a case is visible to its lead and to the people the lead names.
  ('care.prayer.manage',       'tenant',  'pastoral',   '{"en": "Receive, route and follow prayer requests that are not private"}'),
  ('care.cases.open',          'tenant',  'pastoral',   '{"en": "Open confidential pastoral cases and be named on one (pastors and counsellors)"}'),
  ('care.cases.reassign',      'tenant',  'pastoral',   '{"en": "Hand a pastoral case over to another pastor, by reference, without reading it"}'),
  ('care.appointments.manage', 'tenant',  'pastoral',   '{"en": "Receive counselling appointment requests and keep one''s own counselling diary"}'),
  ('care.dashboard',           'tenant',  'pastoral',   '{"en": "See pastoral care totals (numbers only, no names)"}'),
  ('care.rules.manage',        'tenant',  'pastoral',   '{"en": "Switch the pastoral follow-up reminders on and off"}'),
  ('care.interviews.all',      'tenant',  'pastoral',   '{"en": "Read and keep every pastoral interview of the branches covered (senior pastor)"}'),
  ('discipleship.manage',      'tenant',  'pastoral',   '{"en": "Create discipleship pathways, enrol people and name mentors"}'),
  ('groups.manage',            'tenant',  'pastoral',   '{"en": "Create small groups, name their leaders and members"}'),
  -- Division 07. PROPOSED.
  ('ministries.view',          'tenant',  'ministries', '{"en": "Oversee every ministry: dashboards, plans, budgets and reports"}'),
  ('ministries.manage',        'tenant',  'ministries', '{"en": "Create ministries, appoint their leaders and acknowledge their reports"}'),
  ('social.view',              'tenant',  'ministries', '{"en": "Read the cases of the social department (besides its own team)"}'),
  ('social.approve',           'tenant',  'ministries', '{"en": "Approve social aid above the threshold, for a team member or beyond the emergency limit"}'),
  ('evangelism.view',          'tenant',  'ministries', '{"en": "See evangelism campaigns, plans and counts (never individual responses)"}'),
  ('evangelism.manage',        'tenant',  'ministries', '{"en": "Plan campaigns, send teams, read and assign Gospel responses for follow-up"}'),
  ('evangelism.approve',       'tenant',  'ministries', '{"en": "Approve evangelism strategies, plans and campaigns"}'),
  -- Division 10. Pay is church-wide only (hr.payroll); supervisors need no permission to see their own team.
  ('hr.view',                  'tenant',  'hr',         '{"en": "See staff files and the organisation chart (no pay, no confidential documents)"}'),
  ('hr.manage',                'tenant',  'hr',         '{"en": "Manage staff files, contracts, documents, recruitment, leave, reviews and training"}'),
  ('hr.payroll',               'tenant',  'hr',         '{"en": "See and prepare salaries, payroll runs and payslips"}'),
  ('hr.approve',               'tenant',  'hr',         '{"en": "Approve appointments and payroll runs"}'),
  -- Division 05. Instructors and students need no permission: their access comes from their own records.
  ('academy.view',             'tenant',  'academy',    '{"en": "See students, classes, results and Academy reports"}'),
  ('academy.manage',           'tenant',  'academy',    '{"en": "Manage the catalogue, students, applications, instructors, classes and enrolments"}'),
  ('academy.finance',          'tenant',  'academy',    '{"en": "Manage Academy fees, scholarships and payments"}'),
  ('academy.certify',          'tenant',  'academy',    '{"en": "Issue, revoke and reissue Academy certificates"}'),
  -- Division 08. Ministry leaders plan the events of their own ministry without any of these.
  ('events.view',              'tenant',  'events',     '{"en": "See event plans, registrations, check-ins and the events dashboard"}'),
  ('events.manage',            'tenant',  'events',     '{"en": "Plan events, manage registrations, teams, budgets and fee payments"}'),
  ('events.approve',           'tenant',  'events',     '{"en": "Approve or return event plans (opens registration and publishes public events)"}'),
  ('events.checkin',           'tenant',  'events',     '{"en": "Check people in at the door of an event"}'),
  ('privacy.manage',           'tenant',  'core',       '{"en": "Handle data-protection requests (access, correction, deletion)"}'),
  ('governance.view',          'tenant',  'core',       '{"en": "Read governance documents and leadership meetings"}'),
  ('governance.manage',        'tenant',  'core',       '{"en": "Keep governance documents and meeting records (secretariat)"}'),
  ('governance.approve',       'tenant',  'core',       '{"en": "Approve document versions and meeting minutes"}'),
  ('data.import',              'tenant',  'core',       '{"en": "Bring in data from another application (whole church only)"}'),
  -- Division 09. Leaders write to their own ministry, group or class without any of these.
  ('comms.view',               'tenant',  'communication', '{"en": "See messages, delivery results and the communications dashboard"}'),
  ('comms.send',               'tenant',  'communication', '{"en": "Write messages to the church, a branch or chosen people (approval required)"}'),
  ('comms.approve',            'tenant',  'communication', '{"en": "Approve or return church-wide and branch-wide messages"}'),
  ('comms.manage',             'tenant',  'communication', '{"en": "Manage communication settings, templates and paper consents"}'),
  ('finance.view',             'tenant',  'finance',    '{"en": "See the finance dashboards, accounts and journal"}'),
  ('finance.enter',            'tenant',  'finance',    '{"en": "Record income and expense entries"}'),
  ('finance.validate',         'tenant',  'finance',    '{"en": "Validate or reject entries recorded by someone else"}'),
  ('finance.manage',           'tenant',  'finance',    '{"en": "Manage accounts, rates, budget, recurring costs, projects and imports"}'),
  ('finance.request',          'tenant',  'finance',    '{"en": "Submit a disbursement request"}'),
  ('finance.giving',           'tenant',  'finance',    '{"en": "See and record giving by named givers, and issue their receipts"}'),
  ('finance.approve',          'tenant',  'finance',    '{"en": "Give the pastoral approval on a disbursement request"}'),
  ('finance.authorize',        'tenant',  'finance',    '{"en": "Give the council authorization or counter-signature on a disbursement request"}'),
  -- Division 13. PROPOSED.
  ('planning.calendar',        'tenant',  'planning',   '{"en": "Keep one''s own pastoral calendar and name delegates"}'),
  ('planning.view',            'tenant',  'planning',   '{"en": "See the year plan and the preaching schedule"}'),
  ('planning.manage',          'tenant',  'planning',   '{"en": "Write the year plan, the preaching schedule, guest speakers and invitations"}'),
  ('sermons.draft',            'tenant',  'planning',   '{"en": "Write one''s own sermon drafts"}'),
  ('reading.manage',          'tenant',   'bible_reading', '{"en": "Create, publish and archive Bible reading plans"}'),
  ('reading.view',            'tenant',   'bible_reading', '{"en": "See the reading progress of members who share it (never their reflections)"}'),
  ('reading.encourage',       'tenant',   'bible_reading', '{"en": "Send a word of encouragement to a reader"}'),
  ('consent.view',            'tenant',   'people', '{"en": "See consent records"}'),
  ('consent.record',          'tenant',   'people', '{"en": "Record consent given or withdrawn"}'),
  ('cms.view',                'tenant',   'website', '{"en": "See website content in every status, and its publication history"}'),
  ('cms.create',              'tenant',   'website', '{"en": "Add drafts and media; edit and submit your own drafts"}'),
  ('cms.edit',                'tenant',   'website', '{"en": "Edit any draft and send it to review"}'),
  ('cms.approve',             'tenant',   'website', '{"en": "Approve content in review, or send it back"}'),
  ('cms.publish',             'tenant',   'website', '{"en": "Publish and unpublish; edit navigation, service times and the public profile"}'),
  ('cms.archive',             'tenant',   'website', '{"en": "Archive and restore content"}'),
  ('inquiries.view',          'tenant',   'website', '{"en": "Read contact and visit form submissions"}'),
  ('inquiries.manage',        'tenant',   'website', '{"en": "Follow up contact and visit form submissions"}')
on conflict (code) do update
  set scope_kind = excluded.scope_kind, module_code = excluded.module_code, description = excluded.description;

-- ---------------------------------------------------------------------------
-- System roles. 11 of the 25 roles of the design (§5.1): the ones whose
-- permissions exist so far (Phase 2 added the three website roles). The other
-- 14 (finance, ministry, pastoral, HR, academy, small-group, volunteer, student)
-- are added together with their domain tables, because a role without
-- permissions would only be noise.
-- ---------------------------------------------------------------------------
insert into public.roles (organization_id, code, name, is_system, max_scope) values
  (null, 'super_administrator',        '{"fr": "Super administrateur",          "en": "Super Administrator"}',        true, 'platform'),
  (null, 'organization_administrator', '{"fr": "Administrateur de l''organisation", "en": "Organization Administrator"}', true, 'organization'),
  (null, 'senior_pastor',              '{"fr": "Pasteur principal",             "en": "Senior Pastor"}',              true, 'organization'),
  (null, 'headquarters_administrator', '{"fr": "Administrateur du siège",       "en": "Headquarters Administrator"}', true, 'organization'),
  (null, 'regional_overseer',          '{"fr": "Superviseur régional",          "en": "Regional Overseer"}',          true, 'region'),
  (null, 'branch_pastor',              '{"fr": "Pasteur de branche",            "en": "Branch Pastor"}',              true, 'branch'),
  (null, 'branch_administrator',       '{"fr": "Administrateur de branche",     "en": "Branch Administrator"}',       true, 'branch'),
  (null, 'pastoral_counselor',         '{"fr": "Conseiller pastoral",           "en": "Pastoral Counselor"}',         true, 'branch'),
  (null, 'member',                     '{"fr": "Membre",                        "en": "Member"}',                     true, 'organization'),
  (null, 'website_author',             '{"fr": "Rédacteur du site",             "en": "Website Author"}',             true, 'organization'),
  (null, 'website_editor',             '{"fr": "Éditeur du site",               "en": "Website Editor"}',             true, 'organization'),
  (null, 'website_publisher',          '{"fr": "Responsable de publication",    "en": "Website Publisher"}',          true, 'organization'),
  -- Finance roles, as named in the finance tool SLM already uses. PROPOSED.
  (null, 'treasurer',                  '{"fr": "Trésorier(ère)",                "en": "Treasurer"}',                  true, 'organization'),
  (null, 'finance_officer',            '{"fr": "Responsable des finances",      "en": "Finance Officer"}',            true, 'organization'),
  (null, 'board_chair',                '{"fr": "Président(e) du conseil",       "en": "Board Chair"}',                true, 'organization'),
  (null, 'auditor',                    '{"fr": "Auditeur",                      "en": "Auditor"}',                    true, 'organization'),
  (null, 'board_member',               '{"fr": "Membre du conseil",             "en": "Board Member"}',               true, 'organization'),
  (null, 'evangelism_coordinator',     '{"fr": "Coordinateur de l''évangélisation", "en": "Evangelism Coordinator"}', true, 'organization'),
  (null, 'hr_officer',                 '{"fr": "Responsable des ressources humaines", "en": "HR Officer"}', true, 'organization'),
  (null, 'academy_director',           '{"fr": "Directeur de l''Académie", "en": "Academy Director"}', true, 'organization'),
  (null, 'academy_registrar',          '{"fr": "Secrétaire académique", "en": "Academy Registrar"}', true, 'branch'),
  (null, 'communications_officer',     '{"fr": "Chargé de communication", "en": "Communications Officer"}', true, 'organization'),
  (null, 'events_coordinator',         '{"fr": "Coordinateur des événements", "en": "Events Coordinator"}', true, 'organization'),
  (null, 'church_secretary',           '{"fr": "Secrétaire de l''Église", "en": "Church Secretary"}', true, 'organization'),
  (null, 'data_protection_officer',    '{"fr": "Responsable de la protection des données", "en": "Data Protection Officer"}', true, 'organization'),
  (null, 'welcome_team',               '{"fr": "Équipe d''accueil", "en": "Welcome Team"}', true, 'branch')
on conflict (organization_id, code) do update set name = excluded.name, max_scope = excluded.max_scope;

-- Role → permissions, from the default matrix (design §5.2) restricted to
-- Phase 1 domains. The seed is authoritative for system roles: rows missing
-- from the list are removed, new ones added, unchanged ones left alone (so a
-- re-run writes nothing to the audit log).
--   * Super Administrator: platform permissions only — no church content.
--   * Member: no permission at all. The assignment makes the login part of the
--     organization; access to its own record comes from the own-record policies.
--   * Only the Organization Administrator can grant roles (matrix "Users …M").
--   * Website roles (matrix rows 23–25), assignable at organization or branch scope:
--       Author    view, create            → writes drafts, edits and submits their own
--       Editor    view, create, edit, approve
--       Publisher view, publish, archive  → cannot write or approve content
--     The design's "edit, own only" of the Author is carried by cms.create, so
--     that cms.edit always means "any draft in scope".
--   * PROPOSED for the owner to confirm: who else sees the CMS and the
--     inquiries (Senior Pastor, Headquarters / Branch Administrator, Branch Pastor).
with wanted (role_code, permission_code) as (values
  ('super_administrator', 'platform.tenants.manage'),
  ('super_administrator', 'platform.plans.manage'),
  ('super_administrator', 'platform.access.manage'),
  ('super_administrator', 'platform.audit.view'),

  ('organization_administrator', 'organization.edit'),
  ('organization_administrator', 'structure.manage'),
  ('organization_administrator', 'settings.view'),
  ('organization_administrator', 'settings.manage'),
  ('organization_administrator', 'access.view'),
  ('organization_administrator', 'access.manage'),
  ('organization_administrator', 'audit.view'),
  ('organization_administrator', 'roles.manage'),
  ('organization_administrator', 'persons.view'),
  ('organization_administrator', 'attendance.view'),
  ('organization_administrator', 'services.plan'),
  ('organization_administrator', 'children.checkin'),
  ('organization_administrator', 'children.care'),
  ('organization_administrator', 'facilities.view'),
  ('organization_administrator', 'facilities.book'),
  ('organization_administrator', 'facilities.manage'),
  ('organization_administrator', 'tasks.manage'),
  ('organization_administrator', 'attendance.record'),
  ('organization_administrator', 'attendance.manage'),
  ('organization_administrator', 'reading.manage'),
  ('organization_administrator', 'reading.view'),
  ('organization_administrator', 'reading.encourage'),
  ('organization_administrator', 'persons.create'),
  ('organization_administrator', 'persons.edit'),
  ('organization_administrator', 'persons.archive'),
  ('organization_administrator', 'persons.export'),
  ('organization_administrator', 'consent.view'),
  ('organization_administrator', 'consent.record'),
  ('organization_administrator', 'cms.view'),
  ('organization_administrator', 'cms.create'),
  ('organization_administrator', 'cms.edit'),
  ('organization_administrator', 'cms.approve'),
  ('organization_administrator', 'cms.publish'),
  ('organization_administrator', 'cms.archive'),
  ('organization_administrator', 'inquiries.view'),
  ('organization_administrator', 'inquiries.manage'),

  ('website_author', 'cms.view'),
  ('website_author', 'cms.create'),

  ('website_editor', 'cms.view'),
  ('website_editor', 'cms.create'),
  ('website_editor', 'cms.edit'),
  ('website_editor', 'cms.approve'),

  ('website_publisher', 'cms.view'),
  ('website_publisher', 'cms.publish'),
  ('website_publisher', 'cms.archive'),

  ('senior_pastor', 'settings.view'),
  ('senior_pastor', 'access.view'),
  ('senior_pastor', 'persons.view'),
  ('senior_pastor', 'attendance.view'),
  ('organization_administrator', 'finance.view'),
  ('organization_administrator', 'finance.manage'),
  ('senior_pastor', 'finance.view'),
  ('treasurer', 'finance.view'),
  ('treasurer', 'finance.enter'),
  ('finance_officer', 'finance.view'),
  ('finance_officer', 'finance.enter'),
  ('finance_officer', 'finance.validate'),
  ('finance_officer', 'finance.manage'),
  ('board_chair', 'finance.view'),
  ('board_chair', 'finance.manage'),
  ('auditor', 'finance.view'),
  ('treasurer', 'finance.request'),
  ('organization_administrator', 'ministries.view'),
  ('organization_administrator', 'ministries.manage'),
  ('senior_pastor', 'ministries.view'),
  ('senior_pastor', 'ministries.manage'),
  ('senior_pastor', 'social.view'),
  ('senior_pastor', 'social.approve'),
  ('senior_pastor', 'evangelism.view'),
  ('senior_pastor', 'evangelism.manage'),
  ('senior_pastor', 'evangelism.approve'),
  ('organization_administrator', 'evangelism.view'),
  ('headquarters_administrator', 'evangelism.view'),
  ('branch_pastor', 'evangelism.view'),
  ('branch_pastor', 'evangelism.manage'),
  ('branch_administrator', 'evangelism.view'),
  ('evangelism_coordinator', 'evangelism.view'),
  ('evangelism_coordinator', 'evangelism.manage'),
  ('academy_director', 'academy.view'),
  ('academy_director', 'academy.manage'),
  ('academy_director', 'academy.finance'),
  ('academy_director', 'academy.certify'),
  ('academy_registrar', 'academy.view'),
  ('academy_registrar', 'academy.manage'),
  ('academy_registrar', 'academy.finance'),
  ('senior_pastor', 'academy.view'),
  ('senior_pastor', 'academy.certify'),
  ('organization_administrator', 'academy.view'),
  ('organization_administrator', 'academy.manage'),
  ('headquarters_administrator', 'academy.view'),
  ('branch_administrator', 'academy.view'),
  ('branch_pastor', 'academy.view'),
  ('events_coordinator', 'events.view'),
  ('events_coordinator', 'events.manage'),
  ('events_coordinator', 'events.checkin'),
  ('welcome_team', 'events.checkin'),
  ('data_protection_officer', 'privacy.manage'),
  ('data_protection_officer', 'persons.view'),
  ('data_protection_officer', 'consent.view'),
  ('organization_administrator', 'privacy.manage'),
  ('church_secretary', 'governance.view'),
  ('church_secretary', 'governance.manage'),
  ('church_secretary', 'persons.view'),
  ('organization_administrator', 'governance.view'),
  ('organization_administrator', 'governance.manage'),
  ('organization_administrator', 'governance.approve'),
  ('organization_administrator', 'data.import'),
  ('senior_pastor', 'governance.view'),
  ('senior_pastor', 'governance.approve'),
  ('headquarters_administrator', 'governance.view'),
  ('headquarters_administrator', 'governance.manage'),
  ('board_chair', 'governance.view'),
  ('board_chair', 'governance.approve'),
  ('board_member', 'governance.view'),
  ('auditor', 'governance.view'),
  ('organization_administrator', 'events.view'),
  ('organization_administrator', 'events.manage'),
  ('organization_administrator', 'events.approve'),
  ('organization_administrator', 'events.checkin'),
  ('senior_pastor', 'events.view'),
  ('senior_pastor', 'events.approve'),
  ('headquarters_administrator', 'events.view'),
  ('headquarters_administrator', 'events.manage'),
  ('headquarters_administrator', 'events.approve'),
  ('headquarters_administrator', 'events.checkin'),
  ('branch_administrator', 'events.view'),
  ('branch_administrator', 'events.manage'),
  ('branch_administrator', 'events.checkin'),
  ('branch_pastor', 'events.view'),
  ('branch_pastor', 'events.approve'),
  ('communications_officer', 'comms.view'),
  ('communications_officer', 'comms.send'),
  ('communications_officer', 'comms.manage'),
  ('organization_administrator', 'comms.view'),
  ('organization_administrator', 'comms.send'),
  ('organization_administrator', 'comms.approve'),
  ('organization_administrator', 'comms.manage'),
  ('senior_pastor', 'comms.view'),
  ('senior_pastor', 'comms.approve'),
  ('headquarters_administrator', 'comms.view'),
  ('headquarters_administrator', 'comms.send'),
  ('headquarters_administrator', 'comms.approve'),
  ('branch_administrator', 'comms.view'),
  ('branch_administrator', 'comms.send'),
  ('branch_administrator', 'comms.approve'),
  ('branch_pastor', 'comms.view'),
  ('branch_pastor', 'comms.approve'),
  ('hr_officer', 'hr.view'),
  ('hr_officer', 'hr.manage'),
  ('hr_officer', 'hr.payroll'),
  ('senior_pastor', 'hr.view'),
  ('senior_pastor', 'hr.manage'),
  ('senior_pastor', 'hr.payroll'),
  ('senior_pastor', 'hr.approve'),
  ('organization_administrator', 'hr.view'),
  ('organization_administrator', 'hr.manage'),
  ('headquarters_administrator', 'hr.view'),
  ('branch_administrator', 'hr.view'),
  ('branch_pastor', 'hr.view'),
  ('headquarters_administrator', 'ministries.view'),
  ('headquarters_administrator', 'ministries.manage'),
  ('branch_administrator', 'ministries.view'),
  ('branch_administrator', 'ministries.manage'),
  ('branch_pastor', 'ministries.view'),
  ('treasurer', 'finance.giving'),
  ('finance_officer', 'finance.giving'),
  ('auditor', 'finance.giving'),
  ('finance_officer', 'finance.request'),
  ('senior_pastor', 'finance.request'),
  ('senior_pastor', 'finance.approve'),
  ('board_chair', 'finance.request'),
  ('board_chair', 'finance.authorize'),
  ('board_member', 'finance.view'),
  ('board_member', 'finance.authorize'),
  ('auditor', 'audit.view'),
  ('organization_administrator', 'planning.view'),
  ('organization_administrator', 'planning.manage'),
  ('senior_pastor', 'planning.calendar'),
  ('senior_pastor', 'planning.view'),
  ('senior_pastor', 'planning.manage'),
  ('senior_pastor', 'sermons.draft'),
  ('headquarters_administrator', 'planning.view'),
  ('headquarters_administrator', 'planning.manage'),
  ('branch_pastor', 'planning.calendar'),
  ('branch_pastor', 'planning.view'),
  ('branch_pastor', 'planning.manage'),
  ('branch_pastor', 'sermons.draft'),
  ('branch_administrator', 'planning.view'),
  ('pastoral_counselor', 'planning.calendar'),
  ('pastoral_counselor', 'planning.view'),
  ('organization_administrator', 'care.dashboard'),
  ('organization_administrator', 'care.rules.manage'),
  ('organization_administrator', 'discipleship.manage'),
  ('organization_administrator', 'groups.manage'),
  ('senior_pastor', 'care.rules.manage'),
  ('senior_pastor', 'discipleship.manage'),
  ('senior_pastor', 'groups.manage'),
  ('branch_pastor', 'discipleship.manage'),
  ('branch_pastor', 'groups.manage'),
  ('branch_administrator', 'groups.manage'),
  ('senior_pastor', 'care.prayer.manage'),
  ('senior_pastor', 'care.cases.open'),
  ('senior_pastor', 'care.cases.reassign'),
  ('senior_pastor', 'care.appointments.manage'),
  ('senior_pastor', 'care.dashboard'),
  ('senior_pastor', 'care.interviews.all'),
  ('branch_pastor', 'care.prayer.manage'),
  ('branch_pastor', 'care.cases.open'),
  ('branch_pastor', 'care.appointments.manage'),
  ('branch_pastor', 'care.dashboard'),
  ('pastoral_counselor', 'persons.view'),
  ('pastoral_counselor', 'care.prayer.manage'),
  ('pastoral_counselor', 'care.cases.open'),
  ('pastoral_counselor', 'care.appointments.manage'),
  ('senior_pastor', 'services.plan'),
  ('senior_pastor', 'facilities.view'),
  ('senior_pastor', 'reading.manage'),
  ('senior_pastor', 'reading.view'),
  ('senior_pastor', 'reading.encourage'),
  ('senior_pastor', 'persons.export'),
  ('senior_pastor', 'consent.view'),
  ('senior_pastor', 'cms.view'),
  ('senior_pastor', 'inquiries.view'),

  ('headquarters_administrator', 'settings.view'),
  ('headquarters_administrator', 'access.view'),
  ('headquarters_administrator', 'persons.view'),
  ('headquarters_administrator', 'attendance.view'),
  ('headquarters_administrator', 'services.plan'),
  ('headquarters_administrator', 'children.checkin'),
  ('headquarters_administrator', 'facilities.view'),
  ('headquarters_administrator', 'facilities.book'),
  ('headquarters_administrator', 'facilities.manage'),
  ('headquarters_administrator', 'tasks.manage'),
  ('headquarters_administrator', 'attendance.record'),
  ('headquarters_administrator', 'attendance.manage'),
  ('headquarters_administrator', 'persons.create'),
  ('headquarters_administrator', 'persons.edit'),
  ('headquarters_administrator', 'persons.archive'),
  ('headquarters_administrator', 'consent.view'),
  ('headquarters_administrator', 'consent.record'),
  ('headquarters_administrator', 'cms.view'),
  ('headquarters_administrator', 'inquiries.view'),
  ('headquarters_administrator', 'inquiries.manage'),

  ('regional_overseer', 'access.view'),
  ('regional_overseer', 'persons.view'),
  ('regional_overseer', 'attendance.view'),
  ('regional_overseer', 'consent.view'),

  ('branch_pastor', 'access.view'),
  ('branch_pastor', 'persons.view'),
  ('branch_pastor', 'attendance.view'),
  ('branch_pastor', 'services.plan'),
  ('branch_pastor', 'children.checkin'),
  ('branch_pastor', 'children.care'),
  ('branch_pastor', 'facilities.view'),
  ('branch_pastor', 'facilities.book'),
  ('branch_pastor', 'tasks.manage'),
  ('branch_pastor', 'attendance.record'),
  ('branch_pastor', 'reading.view'),
  ('branch_pastor', 'reading.encourage'),
  ('branch_pastor', 'persons.create'),
  ('branch_pastor', 'persons.edit'),
  ('branch_pastor', 'consent.view'),
  ('branch_pastor', 'consent.record'),
  ('branch_pastor', 'inquiries.view'),

  ('branch_administrator', 'settings.view'),
  ('branch_administrator', 'settings.manage'),
  ('branch_administrator', 'access.view'),
  ('branch_administrator', 'persons.view'),
  ('branch_administrator', 'attendance.view'),
  ('branch_administrator', 'services.plan'),
  ('branch_administrator', 'children.checkin'),
  ('branch_administrator', 'children.care'),
  ('branch_administrator', 'facilities.view'),
  ('branch_administrator', 'facilities.book'),
  ('branch_administrator', 'facilities.manage'),
  ('branch_administrator', 'tasks.manage'),
  ('branch_administrator', 'attendance.record'),
  ('branch_administrator', 'attendance.manage'),
  ('branch_administrator', 'persons.create'),
  ('branch_administrator', 'persons.edit'),
  ('branch_administrator', 'persons.archive'),
  ('branch_administrator', 'persons.export'),
  ('branch_administrator', 'consent.view'),
  ('branch_administrator', 'consent.record'),
  ('branch_administrator', 'inquiries.view'),
  ('branch_administrator', 'inquiries.manage')
),
removed as (
  delete from public.role_permissions rp
  using public.roles r
  where r.id = rp.role_id and r.is_system
    and not exists (select 1 from wanted w where w.role_code = r.code and w.permission_code = rp.permission_code)
)
insert into public.role_permissions (role_id, organization_id, permission_code)
select r.id, null, w.permission_code
from wanted w
join public.roles r on r.is_system and r.code = w.role_code
on conflict (role_id, permission_code) do nothing;

-- ---------------------------------------------------------------------------
-- Plans — PROPOSED. Neutral codes, NOT PRICED (price_* stay null) and the
-- module split below is a working proposal for the owner to confirm, not a
-- commercial decision. Each plan includes everything of the one before it.
-- ---------------------------------------------------------------------------
insert into public.plans (code, name, description, sort_order) values
  ('entry',     '{"fr": "Entry",     "en": "Entry"}',     '{"en": "PROPOSED — unpriced"}', 10),
  ('essential', '{"fr": "Essential", "en": "Essential"}', '{"en": "PROPOSED — unpriced"}', 20),
  ('growth',    '{"fr": "Growth",    "en": "Growth"}',    '{"en": "PROPOSED — unpriced"}', 30),
  ('network',   '{"fr": "Network",   "en": "Network"}',   '{"en": "PROPOSED — unpriced"}', 40)
on conflict (code) do update
  set name = excluded.name, description = excluded.description, sort_order = excluded.sort_order;

with wanted (module_code, from_sort_order) as (values
  -- PROPOSED mapping: module, first plan (by sort_order) that includes it
  ('core',          10), ('people',        10), ('attendance',    10), ('website',       10),
  ('sermons',       10),
  ('ministries',    20), ('events',        20), ('communication', 20), ('bible_reading', 20),
  ('planning',      20),
  ('finance',       30), ('pastoral',      30), ('academy',       30), ('custom_roles',  30),
  ('multi_site',    40), ('hr',            40)
),
target as (
  select p.id as plan_id, w.module_code
  from wanted w
  join public.plans p on p.code in ('entry', 'essential', 'growth', 'network') and p.sort_order >= w.from_sort_order
),
removed as (
  delete from public.plan_modules pm
  using public.plans p
  where p.id = pm.plan_id and p.code in ('entry', 'essential', 'growth', 'network')
    and not exists (select 1 from target t where t.plan_id = pm.plan_id and t.module_code = pm.module_code)
)
insert into public.plan_modules (plan_id, module_code)
select plan_id, module_code from target
on conflict (plan_id, module_code) do nothing;
