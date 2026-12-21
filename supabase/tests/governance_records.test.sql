-- EYANO Church OS · Division 12, governance documents and meetings: acceptance tests.
-- gov_secretary = Church Secretary (view, manage); gov_pastor = Senior Pastor (view, approve); org1_admin = view, manage, approve;
-- gov_board = Board Member (view), linked to person "Board" in B1; member1 = member with a login (Member1); b1_admin = no governance permission.

create function tests.gr_setup() returns void language plpgsql as $fn$
begin
  insert into auth.users (email, email_confirmed_at) values ('gov_secretary@example.test', now()), ('gov_pastor@example.test', now()), ('gov_board@example.test', now());
  insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, branch_id, granted_by) values
    (tests.org('org1'), tests.uid('gov_secretary'), tests.role('church_secretary'), 'organization', null, tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('gov_pastor'), tests.role('senior_pastor'), 'organization', null, tests.uid('org1_admin')),
    (tests.org('org1'), tests.uid('gov_board'), tests.role('board_member'), 'organization', null, tests.uid('org1_admin'));
  insert into public.persons (organization_id, primary_branch_id, profile_id, person_type, first_name, last_name, phone)
  values (tests.org('org1'), tests.branch('B1'), tests.uid('gov_board'), 'member', 'Test', 'Board', '000');
end $fn$;
create function tests.grdoc(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.gov_documents where title = p_title $$;
create function tests.grver(p_title text, p_version integer) returns uuid language sql stable security definer set search_path = '' as $$
  select v.id from public.gov_document_versions v join public.gov_documents d on d.id = v.document_id where d.title = p_title and v.version = p_version $$;
create function tests.grmeet(p_title text) returns uuid language sql stable security definer set search_path = '' as $$ select id from public.gov_meetings where title = p_title $$;
create function tests.grval(p_sql text) returns text language plpgsql security definer set search_path = '' as $$ declare v text; begin execute p_sql into v; return v; end $$;
grant execute on all functions in schema tests to anon, authenticated;

begin;
select tests.gr_setup();
commit;

\echo
\echo == GR-A. Governance documents
begin;
select tests.login('b1_admin');
select tests.rejects('GRA01 [-] a branch administrator does not create governance documents', $q$
  select public.gov_doc_create(tests.org('org1'), null, 'policy', 'Politique test', null, 'leaders', null, null, null, null) $q$);
select tests.login('gov_secretary');
select tests.affects('GRA02 [+] the secretary registers the constitution, readable by members once approved', $q$
  select public.gov_doc_create(tests.org('org1'), null, 'constitution', 'Constitution test', 'Texte fondateur', 'members', current_date, current_date + 365, null, 'Secrétariat') $q$, 1);
select tests.row_count('GRA03 [+] … with a yearly reference', $q$ select 1 from public.gov_documents where title = 'Constitution test' and reference ~ '^DOC-[0-9]{4}-0001$' and status = 'draft' $q$, 1);
select tests.rejects('GRA04 [-] a version needs a text or a file', $q$ select public.gov_doc_add_version(tests.grdoc('Constitution test'), 'v1', ' ', null, null, null) $q$, '22023');
select tests.affects('GRA05 [+] … adds version 1 as text', $q$ select public.gov_doc_add_version(tests.grdoc('Constitution test'), 'Première version', 'Article 1. Nom de l''Église.', null, null, null) $q$, 1);
select tests.rejects('GRA06 [-] … one draft at a time', $q$ select public.gov_doc_add_version(tests.grdoc('Constitution test'), 'bis', 'Autre texte', null, null, null) $q$, 'P0001');
select tests.rejects('GRA07 [-] the secretary does not approve', $q$ select public.gov_doc_approve(tests.grver('Constitution test', 1)) $q$);
select tests.rejects('GRA08 [-] documents are not written directly', $q$ update public.gov_documents set status = 'approved' $q$);
select tests.affects('GRA09 [+] the secretary registers a restricted correspondence file', $q$
  select public.gov_doc_create(tests.org('org1'), null, 'correspondence', 'Courrier confidentiel test', null, 'restricted', null, null, null, null) $q$, 1);
select tests.affects('GRA10 [+] … with a file to put', $q$
  select 1 from (select public.gov_doc_add_version(tests.grdoc('Courrier confidentiel test'), null, null, 'Lettre au notaire.pdf', 'application/pdf', 2048) v) x
  where x.v ->> 'storage_path' like '%/Lettre-au-notaire.pdf' $q$, 1);
commit;
begin;
select tests.login('member1');
select tests.sees_nothing('GRA11 [-] a member does not see a draft', $q$ select 1 from public.gov_documents where title = 'Constitution test' $q$);
select tests.login('gov_board');
select tests.sees_nothing('GRA12 [-] a board member does not see drafts', $q$ select 1 from public.gov_documents $q$);
select tests.login('gov_pastor');
select tests.row_count('GRA13 [+] the senior pastor sees the draft to approve', $q$ select 1 from public.gov_document_versions where body like 'Article 1%' and status = 'draft' $q$, 1);
select tests.sees_nothing('GRA14 [-] … but not a restricted document he is not named on', $q$ select 1 from public.gov_documents where title = 'Courrier confidentiel test' $q$);
select tests.affects('GRA15 [+] … approves version 1', $q$ select public.gov_doc_approve(tests.grver('Constitution test', 1)) $q$, 1);
select tests.row_count('GRA16 [+] … the document is approved at version 1', $q$
  select 1 from public.gov_documents d join public.gov_document_versions v on v.document_id = d.id
  where d.title = 'Constitution test' and d.status = 'approved' and d.current_version = 1 and v.approved_by_name is not null $q$, 1);
commit;
begin;
select tests.login('member1');
select tests.row_count('GRA17 [+] a member reads the approved constitution and its text', $q$
  select 1 from public.gov_documents d join public.gov_document_versions v on v.document_id = d.id where d.title = 'Constitution test' and v.status = 'approved' $q$, 1);
select tests.sees_nothing('GRA18 [-] … never a restricted document', $q$ select 1 from public.gov_documents where access_level = 'restricted' $q$);
select tests.login('gov_secretary');
select tests.affects('GRA19 [+] the secretary drafts version 2', $q$ select public.gov_doc_add_version(tests.grdoc('Constitution test'), 'Article 2 ajouté', 'Article 1. Nom. Article 2. Siège.', null, null, null) $q$, 1);
select tests.affects('GRA20 [+] … and names the senior pastor on the restricted letter', $q$ select public.gov_doc_readers_set(tests.grdoc('Courrier confidentiel test'), array[tests.uid('gov_pastor')]) $q$, 1);
commit;
begin;
select tests.login('member1');
select tests.row_count('GRA21 [-] members keep reading version 1 while version 2 is a draft', $q$ select 1 from public.gov_document_versions v join public.gov_documents d on d.id = v.document_id where d.title = 'Constitution test' $q$, 1);
select tests.login('org1_admin');
select tests.affects('GRA22 [+] the administrator approves version 2 (he did not write it)', $q$ select public.gov_doc_approve(tests.grver('Constitution test', 2)) $q$, 1);
select tests.row_count('GRA23 [+] … version 1 is kept, marked superseded', $q$
  select 1 from public.gov_document_versions v join public.gov_documents d on d.id = v.document_id
  where d.title = 'Constitution test' and ((v.version = 1 and v.status = 'superseded') or (v.version = 2 and v.status = 'approved')) $q$, 2);
commit;
select tests.rejects('GRA24 [-] an approved version is never changed, even by the database owner', $q$
  update public.gov_document_versions set body = 'Falsifié' where id = tests.grver('Constitution test', 1) $q$);
select tests.rejects('GRA25 [-] … nor deleted', $q$ delete from public.gov_document_versions where id = tests.grver('Constitution test', 2) $q$);
begin;
select tests.login('gov_pastor');
select tests.row_count('GRA26 [+] the named pastor now sees the restricted letter', $q$ select 1 from public.gov_documents where title = 'Courrier confidentiel test' $q$, 1);
select tests.rejects('GRA27 [-] … a version with a file is not approved before its file is put', $q$ select public.gov_doc_approve(tests.grver('Courrier confidentiel test', 1)) $q$, 'P0001');
select tests.login('gov_secretary');
select tests.row_count('GRA28 [+] the secretary may put the file at its path', $q$ select 1 where app.gov_file_writable(tests.grval('select storage_path from public.gov_document_versions where file_name = ''Lettre au notaire.pdf''')) $q$, 1);
select tests.login('gov_pastor');
select tests.row_count('GRA29 [-] … nobody else may', $q$ select 1 where app.gov_file_writable(tests.grval('select storage_path from public.gov_document_versions where file_name = ''Lettre au notaire.pdf''')) $q$, 0);
select tests.login('member1');
select tests.row_count('GRA30 [-] a member may not read the file of a restricted document', $q$ select 1 where app.gov_file_readable(tests.grval('select storage_path from public.gov_document_versions where file_name = ''Lettre au notaire.pdf''')) $q$, 0);
select tests.login('gov_secretary');
select tests.affects('GRA31 [+] the secretary archives a document', $q$ select public.gov_doc_archive(tests.grdoc('Courrier confidentiel test')) $q$, 1);
select tests.rejects('GRA32 [-] … an archived document takes no new version', $q$ select public.gov_doc_add_version(tests.grdoc('Courrier confidentiel test'), null, 'x', null, null, null) $q$, 'P0001');
commit;

\echo
\echo == GR-B. Board and leadership meetings
begin;
select tests.login('gov_board');
select tests.rejects('GRB01 [-] a board member does not organise meetings', $q$
  select public.gov_meeting_save(null, tests.org('org1'), null, 'board', 'Réunion pirate', now() + interval '3 days', null, null, null, false, 3) $q$);
select tests.login('gov_secretary');
select tests.affects('GRB02 [+] the secretary plans a board meeting', $q$
  select public.gov_meeting_save(null, tests.org('org1'), null, 'board', 'Conseil test', now() + interval '30 minutes', now() + interval '3 hours', 'Salle du conseil', null, false, 2) $q$, 1);
select tests.affects('GRB03 [+] … invites the board member', $q$ select public.gov_meeting_invite(tests.grmeet('Conseil test'), tests.person('Board'), 'member') $q$, 1);
select tests.affects('GRB04 [+] … and the member as guest', $q$ select public.gov_meeting_invite(tests.grmeet('Conseil test'), tests.person('Member1'), 'guest') $q$, 1);
select tests.affects('GRB05 [+] … builds the agenda', $q$ select public.gov_agenda_add(tests.grmeet('Conseil test'), 'Budget 2027', 'Trésorier') $q$, 1);
select tests.rejects('GRB07 [-] minutes wait until the meeting is held', $q$ select public.gov_minutes_save(tests.grmeet('Conseil test'), 'PV') $q$, 'P0001');
select tests.affects('GRB08 [+] a confidential meeting is planned too', $q$
  select public.gov_meeting_save(null, tests.org('org1'), null, 'committee', 'Comité confidentiel test', now() + interval '5 days', null, null, null, true, null) $q$, 1);
select tests.affects('GRB08b [+] … with one invitee', $q$ select public.gov_meeting_invite(tests.grmeet('Comité confidentiel test'), tests.person('Alpha'), 'member') $q$, 1);
select tests.rejects('GRB06 [-] attendance is not taken days before a meeting', $q$
  select public.gov_meeting_attendance((select id from public.gov_meeting_invitees where person_id = tests.person('Alpha')), 'present') $q$, 'P0001');
commit;
begin;
select tests.login('member1');
select tests.row_count('GRB09 [+] the invited member sees the invitation in his inbox', $q$ select 1 from public.notifications where source_kind = 'meeting' and title like 'Invitation%Conseil test' $q$, 1);
select tests.row_count('GRB10 [+] … and the meeting with its agenda', $q$
  select 1 from jsonb_array_elements(public.gov_my_meetings(tests.org('org1')) -> 'meetings') m where m ->> 'title' = 'Conseil test' and jsonb_array_length(m -> 'agenda') = 1 $q$, 1);
select tests.affects('GRB11 [+] … accepts', $q$ select public.gov_meeting_answer(tests.grmeet('Conseil test'), 'accepted') $q$, 1);
select tests.rejects('GRB12 [-] … cannot answer for a meeting he is not invited to', $q$ select public.gov_meeting_answer(tests.grmeet('Comité confidentiel test'), 'accepted') $q$);
select tests.login('gov_board');
select tests.row_count('GRB13 [+] a board member sees ordinary meetings', $q$ select 1 from public.gov_meetings where title = 'Conseil test' $q$, 1);
select tests.sees_nothing('GRB14 [-] … not a confidential meeting he is not invited to', $q$ select 1 from public.gov_meetings where confidential $q$);
select tests.login('b1_admin');
select tests.sees_nothing('GRB15 [-] a branch administrator sees no meeting', $q$ select 1 from public.gov_meetings $q$);
commit;
begin;
select tests.login('gov_secretary');
select tests.affects('GRB16 [+] the secretary marks the meeting held', $q$ select public.gov_meeting_close(tests.grmeet('Conseil test'), 'held', null) $q$, 1);
select tests.affects('GRB17 [+] … records attendance', $q$
  select public.gov_meeting_attendance((select id from public.gov_meeting_invitees where person_id = tests.person('Board')), 'present') $q$, 1);
select tests.affects('GRB18 [+] … records a resolution with its vote', $q$
  select public.gov_resolution_add(tests.grmeet('Conseil test'), 'Adoption du budget', 'Le conseil adopte le budget 2027.', 5, 1, 0, 'adopted') $q$, 1);
select tests.row_count('GRB19 [+] … numbered for the year', $q$ select 1 from public.gov_resolutions where number ~ '^RES-[0-9]{4}-001$' and outcome = 'adopted' $q$, 1);
select tests.affects('GRB20 [+] … gives an action to the board member', $q$
  select public.gov_action_add(tests.grmeet('Conseil test'), (select id from public.gov_resolutions where title = 'Adoption du budget'), 'Publier le budget', tests.person('Board'), current_date + 14) $q$, 1);
select tests.affects('GRB21 [+] … writes the minutes', $q$ select public.gov_minutes_save(tests.grmeet('Conseil test'), 'Présents : 5. Le budget est adopté.') $q$, 1);
select tests.rejects('GRB22 [-] … and cannot approve them himself', $q$ select public.gov_minutes_approve(tests.grmeet('Conseil test')) $q$);
commit;
begin;
select tests.login('member1');
select tests.row_count('GRB23 [-] the invitee does not see minutes before they are approved', $q$
  select 1 from jsonb_array_elements(public.gov_my_meetings(tests.org('org1')) -> 'meetings') m where m ->> 'title' = 'Conseil test' and m ->> 'minutes' is not null $q$, 0);
select tests.login('gov_board');
select tests.row_count('GRB24 [+] the board member sees the action given to him', $q$
  select 1 from jsonb_array_elements(public.gov_my_meetings(tests.org('org1')) -> 'actions') a where a ->> 'title' = 'Publier le budget' $q$, 1);
select tests.rejects('GRB25 [-] … cannot cancel it', $q$ select public.gov_action_update((select id from public.gov_actions where title = 'Publier le budget'), 'cancelled', null) $q$);
select tests.affects('GRB26 [+] … marks it done', $q$ select public.gov_action_update((select id from public.gov_actions where title = 'Publier le budget'), 'done', 'Affiché au tableau.') $q$, 1);
select tests.login('gov_pastor');
select tests.affects('GRB27 [+] the senior pastor approves the minutes', $q$ select public.gov_minutes_approve(tests.grmeet('Conseil test')) $q$, 1);
select tests.rejects('GRB28 [-] … no resolution is added after approval', $q$
  select public.gov_resolution_add(tests.grmeet('Conseil test'), 'Ajout tardif', 'Texte', null, null, null, 'adopted') $q$);
commit;
begin;
select tests.login('member1');
select tests.row_count('GRB29 [+] the invitee reads the approved minutes and the resolution', $q$
  select 1 from jsonb_array_elements(public.gov_my_meetings(tests.org('org1')) -> 'meetings') m
  where m ->> 'title' = 'Conseil test' and m ->> 'minutes' like 'Présents%' and jsonb_array_length(m -> 'resolutions') = 1 $q$, 1);
select tests.login('gov_secretary');
select tests.rejects('GRB30 [-] approved minutes are not rewritten', $q$ select public.gov_minutes_save(tests.grmeet('Conseil test'), 'Autre PV') $q$, 'P0001');
select tests.rejects('GRB31 [-] a cancellation gives its reason', $q$ select public.gov_meeting_close(tests.grmeet('Comité confidentiel test'), 'cancelled', ' ') $q$, '22023');
select tests.affects('GRB32 [+] … the confidential meeting is cancelled with a reason', $q$ select public.gov_meeting_close(tests.grmeet('Comité confidentiel test'), 'cancelled', 'Reporté en janvier.') $q$, 1);
commit;
select tests.rejects('GRB33 [-] resolutions of approved minutes are never changed, even by the database owner', $q$
  update public.gov_resolutions set outcome = 'rejected' where title = 'Adoption du budget' $q$);
select tests.row_count('GRB34 [+] the audit log keeps the facts of the minutes, not their text', $q$
  select 1 from public.audit_logs where table_name = 'gov_meetings' and action = 'UPDATE' and 'minutes_status' = any (changed_columns) and not (new_values ? 'minutes') $q$, 2);
