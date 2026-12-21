-- Division 12 · Church Intelligence & Governance · 06 · compliance, risk and assets: functions.

create function app.gov_reader(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and p_org = any (app.permission_org_ids('governance.view') || app.permission_org_ids('governance.manage') || app.permission_org_ids('governance.approve'))
$$;
revoke all on function app.gov_reader(uuid) from public;
grant execute on function app.gov_reader(uuid) to authenticated;

create function app.gov_next_due(p_from date, p_frequency text) returns date
language sql immutable set search_path = '' as $$
  select case p_frequency when 'monthly' then (p_from + interval '1 month')::date when 'quarterly' then (p_from + interval '3 months')::date
                          when 'yearly' then (p_from + interval '1 year')::date when 'every_two_years' then (p_from + interval '2 years')::date else null end
$$;
revoke all on function app.gov_next_due(date, text) from public;
grant execute on function app.gov_next_due(date, text) to authenticated;

create function public.gov_save_settings(p_organization_id uuid, p_jurisdiction text, p_access_review_months integer, p_alert_days integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.gov_manager(p_organization_id);
  perform app.gov_flow(true);
  insert into public.gov_settings (organization_id, jurisdiction, access_review_months, alert_days)
  values (p_organization_id, nullif(btrim(coalesce(p_jurisdiction, '')), ''), coalesce(p_access_review_months, 6), coalesce(p_alert_days, 30))
  on conflict (organization_id) do update set jurisdiction = excluded.jurisdiction, access_review_months = excluded.access_review_months, alert_days = excluded.alert_days;
end $$;

-- ---------------------------------------------------------------------------
-- Compliance register

create function public.gov_compliance_save(p_item uuid, p_organization_id uuid, p_branch_id uuid, p_jurisdiction text, p_area text, p_title text, p_requirement text,
  p_authority text, p_legal_reference text, p_frequency text, p_owner uuid, p_next_due_on date, p_status text, p_document uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform app.gov_manager(p_organization_id);
  if p_branch_id is not null and not exists (select 1 from public.branches b where b.id = p_branch_id and b.organization_id = p_organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_owner is not null and not exists (select 1 from public.persons p where p.id = p_owner and p.organization_id = p_organization_id) then raise exception 'unknown person' using errcode = '22023'; end if;
  if p_document is not null and not exists (select 1 from public.gov_documents d where d.id = p_document and d.organization_id = p_organization_id) then raise exception 'unknown document' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  if p_item is null then
    insert into public.gov_compliance_items (organization_id, branch_id, jurisdiction, area, title, requirement, authority, legal_reference, frequency, owner_person_id,
      next_due_on, status, document_id)
    values (p_organization_id, p_branch_id, nullif(btrim(coalesce(p_jurisdiction, '')), ''), p_area, btrim(p_title), nullif(btrim(coalesce(p_requirement, '')), ''),
      nullif(btrim(coalesce(p_authority, '')), ''), nullif(btrim(coalesce(p_legal_reference, '')), ''), p_frequency, p_owner, p_next_due_on, coalesce(p_status, 'pending'), p_document)
    returning id into v_id;
    return v_id;
  end if;
  update public.gov_compliance_items set branch_id = p_branch_id, jurisdiction = nullif(btrim(coalesce(p_jurisdiction, '')), ''), area = p_area, title = btrim(p_title),
    requirement = nullif(btrim(coalesce(p_requirement, '')), ''), authority = nullif(btrim(coalesce(p_authority, '')), ''),
    legal_reference = nullif(btrim(coalesce(p_legal_reference, '')), ''), frequency = p_frequency, owner_person_id = p_owner, next_due_on = p_next_due_on,
    status = coalesce(p_status, status), document_id = p_document
  where id = p_item and organization_id = p_organization_id
  returning id into v_id;
  if v_id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  return v_id;
end $$;

-- Records a check of an obligation; the next due date follows the frequency.
create function public.gov_compliance_check(p_item uuid, p_done_on date, p_result text, p_note text, p_evidence uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i public.gov_compliance_items;
begin
  select * into i from public.gov_compliance_items where id = p_item for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(i.organization_id);
  if p_result not in ('compliant', 'non_compliant', 'not_applicable') then raise exception 'invalid result' using errcode = '22023'; end if;
  if p_done_on is null or p_done_on > current_date then raise exception 'invalid date' using errcode = '22023'; end if;
  if p_result = 'non_compliant' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'say what is missing' using errcode = '22023'; end if;
  if p_evidence is not null and not exists (select 1 from public.gov_documents d where d.id = p_evidence and d.organization_id = i.organization_id) then raise exception 'unknown document' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  insert into public.gov_compliance_checks (organization_id, item_id, done_on, result, note, evidence_document_id, by_name)
  values (i.organization_id, i.id, p_done_on, p_result, nullif(btrim(coalesce(p_note, '')), ''), p_evidence, app.my_name());
  update public.gov_compliance_items set last_done_on = p_done_on, status = p_result,
    next_due_on = case when p_result = 'compliant' then app.gov_next_due(p_done_on, i.frequency) else i.next_due_on end
  where id = i.id;
end $$;

-- A policy document was reviewed: the review is logged and the next review date set.
create function public.gov_doc_reviewed(p_document uuid, p_done_on date, p_next_review_on date, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.gov_documents;
begin
  select * into d from public.gov_documents where id = p_document for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(d.organization_id);
  if d.status <> 'approved' then raise exception 'only an approved document is reviewed' using errcode = 'P0001'; end if;
  if p_done_on is null or p_done_on > current_date or (p_next_review_on is not null and p_next_review_on <= p_done_on) then raise exception 'invalid date' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  insert into public.gov_compliance_checks (organization_id, document_id, done_on, result, note, by_name)
  values (d.organization_id, d.id, p_done_on, 'reviewed', nullif(btrim(coalesce(p_note, '')), ''), app.my_name());
  update public.gov_documents set review_on = p_next_review_on where id = d.id;
end $$;

create function public.gov_retention_save(p_rule uuid, p_organization_id uuid, p_category text, p_description text, p_keep_years integer, p_keep_rule text,
  p_after text, p_basis text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not (app.is_active() and p_organization_id = any (app.permission_org_ids('governance.manage') || app.permission_org_ids('privacy.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app.gov_flow(true);
  if p_rule is null then
    insert into public.gov_retention_rules (organization_id, data_category, description, keep_years, keep_rule, after_period, basis)
    values (p_organization_id, p_category, nullif(btrim(coalesce(p_description, '')), ''), p_keep_years, nullif(btrim(coalesce(p_keep_rule, '')), ''), p_after,
            nullif(btrim(coalesce(p_basis, '')), ''))
    returning id into v_id;
    return v_id;
  end if;
  update public.gov_retention_rules set data_category = p_category, description = nullif(btrim(coalesce(p_description, '')), ''), keep_years = p_keep_years,
    keep_rule = nullif(btrim(coalesce(p_keep_rule, '')), ''), after_period = p_after, basis = nullif(btrim(coalesce(p_basis, '')), '')
  where id = p_rule and organization_id = p_organization_id returning id into v_id;
  if v_id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  return v_id;
end $$;

create function public.gov_retention_remove(p_rule uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.gov_retention_rules;
begin
  select * into r from public.gov_retention_rules where id = p_rule;
  if not found or not (app.is_active() and r.organization_id = any (app.permission_org_ids('governance.manage') || app.permission_org_ids('privacy.manage'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform app.gov_flow(true);
  delete from public.gov_retention_rules where id = r.id;
end $$;

-- A periodic access review: the reviewer went through the register of roles; the
-- list as it stood is kept, with how many roles the reviewer removed since the previous review.
create function public.gov_access_review_record(p_organization_id uuid, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_prev timestamptz; v_snapshot jsonb; v_count integer; v_removed integer;
begin
  if not (app.is_active() and p_organization_id = any (app.permission_org_ids('access.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  select max(r.reviewed_at) into v_prev from public.gov_access_reviews r where r.organization_id = p_organization_id;
  select coalesce(jsonb_agg(jsonb_build_object('profile_id', ra.profile_id, 'name', pr.display_name, 'role', r.code, 'scope', ra.scope_type, 'branch_id', ra.branch_id,
           'since', ra.valid_from, 'last_seen_at', pr.last_seen_at) order by pr.display_name, r.code), '[]'::jsonb), count(*)
    into v_snapshot, v_count
  from public.role_assignments ra join public.roles r on r.id = ra.role_id join public.profiles pr on pr.id = ra.profile_id
  where ra.organization_id = p_organization_id and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now()) and r.code <> 'member';
  select count(*) into v_removed from public.role_assignments ra
  where ra.organization_id = p_organization_id and ra.revoked_by = (select auth.uid()) and ra.revoked_at > coalesce(v_prev, now() - interval '30 days');
  perform app.gov_flow(true);
  insert into public.gov_access_reviews (organization_id, by_name, by_profile_id, assignments, snapshot, removed, note)
  values (p_organization_id, app.my_name(), (select auth.uid()), v_count, v_snapshot, v_removed, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Who can approve what: for each approval right of the platform, the roles that hold it and how many people.
create function public.gov_approval_controls(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.code), '[]'::jsonb) from (
    select p.code, jsonb_build_object('permission', p.code,
      'roles', (select coalesce(jsonb_agg(distinct r.name), '[]'::jsonb) from public.role_permissions rp join public.roles r on r.id = rp.role_id
                where rp.permission_code = p.code and (r.organization_id is null or r.organization_id = p_organization_id) and r.archived_at is null),
      'holders', (select count(distinct ra.profile_id) from public.role_assignments ra join public.role_permissions rp on rp.role_id = ra.role_id
                  where rp.permission_code = p.code and ra.organization_id = p_organization_id and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now()))) as j
    from public.permissions p
    where (app.gov_reader(p_organization_id) or p_organization_id = any (app.permission_org_ids('audit.view')))
      and p.scope_kind = 'tenant'
      and (p.code like '%.approve' or p.code in ('finance.validate', 'finance.authorize', 'social.approve', 'hr.payroll', 'academy.certify', 'access.manage', 'care.cases.reassign'))
  ) x
$$;

-- What is due: obligations, policy reviews, expiries, insurance, the next access review, open data requests, high risks.
create function public.gov_compliance_overview(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id; s public.gov_settings; v_days integer; v_last timestamptz;
begin
  if not app.gov_reader(o) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into s from public.gov_settings where organization_id = o;
  v_days := coalesce(s.alert_days, 30);
  select max(reviewed_at) into v_last from public.gov_access_reviews where organization_id = o;
  return jsonb_build_object(
    'jurisdiction', s.jurisdiction, 'alert_days', v_days, 'access_review_months', coalesce(s.access_review_months, 6),
    'items_overdue', (select count(*) from public.gov_compliance_items i where i.organization_id = o and i.status not in ('retired', 'not_applicable') and i.next_due_on < current_date),
    'items_due', (select count(*) from public.gov_compliance_items i where i.organization_id = o and i.status not in ('retired', 'not_applicable')
                    and i.next_due_on between current_date and current_date + v_days),
    'items_non_compliant', (select count(*) from public.gov_compliance_items i where i.organization_id = o and i.status = 'non_compliant'),
    'reviews_due', (select count(*) from public.gov_documents d where d.organization_id = o and d.status = 'approved' and d.review_on <= current_date + v_days),
    'documents_expiring', (select count(*) from public.gov_documents d where d.organization_id = o and d.status = 'approved' and d.expires_on <= current_date + v_days),
    'insurance_expiring', (select count(*) from public.gov_assets a where a.organization_id = o and a.status <> 'disposed' and a.insurance_expires_on <= current_date + v_days),
    'last_access_review', v_last,
    'access_review_due', v_last is null or v_last < now() - make_interval(months => coalesce(s.access_review_months, 6)),
    'privacy_open', (select count(*) from public.gov_dp_requests r where r.organization_id = o and r.status in ('received', 'in_review', 'waiting_requester')),
    'privacy_overdue', (select count(*) from public.gov_dp_requests r where r.organization_id = o and r.status in ('received', 'in_review') and r.due_on < current_date),
    'risks_high', (select count(*) from public.gov_risks k where k.organization_id = o and k.status <> 'closed' and k.score >= 15),
    'risks_review_due', (select count(*) from public.gov_risks k where k.organization_id = o and k.status <> 'closed' and k.review_on <= current_date));
end $$;

-- ---------------------------------------------------------------------------
-- Risks

create function public.gov_risk_save(p_risk uuid, p_organization_id uuid, p_branch_id uuid, p_title text, p_description text, p_category text, p_likelihood integer,
  p_impact integer, p_mitigation text, p_owner uuid, p_review_on date, p_status text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_year text := to_char(current_date, 'YYYY'); v_seq integer; k public.gov_risks;
begin
  perform app.gov_manager(p_organization_id);
  if p_branch_id is not null and not exists (select 1 from public.branches b where b.id = p_branch_id and b.organization_id = p_organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_owner is not null and not exists (select 1 from public.persons p where p.id = p_owner and p.organization_id = p_organization_id) then raise exception 'unknown person' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  if p_risk is null then
    perform pg_advisory_xact_lock(hashtextextended('gov_risk:' || p_organization_id::text, 0));
    select coalesce(max(substr(r.reference, 10)::integer), 0) + 1 into v_seq from public.gov_risks r where r.organization_id = p_organization_id and r.reference like 'RSK-' || v_year || '-%';
    insert into public.gov_risks (organization_id, branch_id, reference, title, description, category, likelihood, impact, mitigation, owner_person_id, review_on, status)
    values (p_organization_id, p_branch_id, 'RSK-' || v_year || '-' || lpad(v_seq::text, 3, '0'), btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), p_category,
            p_likelihood, p_impact, nullif(btrim(coalesce(p_mitigation, '')), ''), p_owner, p_review_on, coalesce(p_status, 'open'))
    returning * into k;
    insert into public.gov_risk_reviews (organization_id, risk_id, reviewed_on, likelihood, impact, status, note, by_name)
    values (k.organization_id, k.id, current_date, k.likelihood, k.impact, k.status, 'Risque enregistré', app.my_name());
    return k.id;
  end if;
  select * into k from public.gov_risks where id = p_risk and organization_id = p_organization_id for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.gov_risks set branch_id = p_branch_id, title = btrim(p_title), description = nullif(btrim(coalesce(p_description, '')), ''), category = p_category,
    mitigation = nullif(btrim(coalesce(p_mitigation, '')), ''), owner_person_id = p_owner, review_on = p_review_on
  where id = k.id;
  return k.id;
end $$;

-- A review: likelihood, impact and status as assessed today, and the next review date.
create function public.gov_risk_review(p_risk uuid, p_likelihood integer, p_impact integer, p_status text, p_note text, p_next_review_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.gov_risks;
begin
  select * into k from public.gov_risks where id = p_risk for update;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.gov_manager(k.organization_id);
  if p_status not in ('open', 'mitigating', 'accepted', 'closed') or p_likelihood not between 1 and 5 or p_impact not between 1 and 5 then raise exception 'invalid' using errcode = '22023'; end if;
  if p_status in ('accepted', 'closed') and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'say why' using errcode = '22023'; end if;
  if p_next_review_on is not null and p_next_review_on <= current_date then raise exception 'invalid date' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  insert into public.gov_risk_reviews (organization_id, risk_id, reviewed_on, likelihood, impact, status, note, by_name)
  values (k.organization_id, k.id, current_date, p_likelihood, p_impact, p_status, nullif(btrim(coalesce(p_note, '')), ''), app.my_name());
  update public.gov_risks set likelihood = p_likelihood, impact = p_impact, status = p_status, review_on = p_next_review_on where id = k.id;
end $$;

-- ---------------------------------------------------------------------------
-- Assets: the governance team, or the facilities team of the asset's local church.

create function app.gov_asset_writer(p_org uuid, p_branch uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and (p_org = any (app.permission_org_ids('governance.manage'))
                              or (p_branch is not null and p_branch = any (app.branch_ids('facilities.manage'))
                                  and exists (select 1 from public.branches b where b.id = p_branch and b.organization_id = p_org)))
$$;
revoke all on function app.gov_asset_writer(uuid, uuid) from public;

create function public.gov_asset_save(p_asset uuid, p_organization_id uuid, p_branch_id uuid, p_category text, p_name text, p_description text, p_location text,
  p_ownership text, p_title_reference text, p_acquired_on date, p_value numeric, p_currency text, p_valued_on date, p_insurance_expires_on date,
  p_condition text, p_status text, p_responsible uuid, p_resource uuid, p_ownership_document uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets; v_seq integer; v_id uuid;
begin
  if not app.gov_asset_writer(p_organization_id, p_branch_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_responsible is not null and not exists (select 1 from public.persons p where p.id = p_responsible and p.organization_id = p_organization_id) then raise exception 'unknown person' using errcode = '22023'; end if;
  if p_resource is not null and not exists (select 1 from public.resources r where r.id = p_resource and r.organization_id = p_organization_id
                                             and (p_branch_id is null or r.branch_id = p_branch_id)) then raise exception 'unknown resource' using errcode = '22023'; end if;
  if p_ownership_document is not null and not exists (select 1 from public.gov_documents d where d.id = p_ownership_document and d.organization_id = p_organization_id) then
    raise exception 'unknown document' using errcode = '22023';
  end if;
  if (p_value is null) <> (p_currency is null) then raise exception 'value and currency go together' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  if p_asset is null then
    perform pg_advisory_xact_lock(hashtextextended('gov_asset:' || p_organization_id::text, 0));
    select coalesce(max(substr(x.reference, 5)::integer), 0) + 1 into v_seq from public.gov_assets x where x.organization_id = p_organization_id;
    insert into public.gov_assets (organization_id, branch_id, reference, category, name, description, location, ownership, title_reference, acquired_on, value, currency,
      valued_on, insurance_expires_on, condition, status, responsible_person_id, resource_id, ownership_document_id, disposed_on)
    values (p_organization_id, p_branch_id, 'AST-' || lpad(v_seq::text, 4, '0'), p_category, btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''),
      nullif(btrim(coalesce(p_location, '')), ''), coalesce(p_ownership, 'owned'), nullif(btrim(coalesce(p_title_reference, '')), ''), p_acquired_on, p_value, p_currency,
      p_valued_on, p_insurance_expires_on, coalesce(p_condition, 'good'), coalesce(p_status, 'in_use'), p_responsible, p_resource, p_ownership_document,
      case when p_status = 'disposed' then current_date end)
    returning id into v_id;
    return v_id;
  end if;
  select * into a from public.gov_assets where id = p_asset and organization_id = p_organization_id for update;
  if not found or not app.gov_asset_writer(a.organization_id, a.branch_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if a.status = 'disposed' then raise exception 'disposed' using errcode = 'P0001'; end if;
  update public.gov_assets set branch_id = p_branch_id, category = p_category, name = btrim(p_name), description = nullif(btrim(coalesce(p_description, '')), ''),
    location = nullif(btrim(coalesce(p_location, '')), ''), ownership = coalesce(p_ownership, ownership), title_reference = nullif(btrim(coalesce(p_title_reference, '')), ''),
    acquired_on = p_acquired_on, value = p_value, currency = p_currency, valued_on = p_valued_on, insurance_expires_on = p_insurance_expires_on,
    condition = coalesce(p_condition, condition), status = coalesce(p_status, status), responsible_person_id = p_responsible, resource_id = p_resource,
    ownership_document_id = p_ownership_document, disposed_on = case when p_status = 'disposed' then current_date end
  where id = a.id;
  if p_status = 'disposed' then
    insert into public.gov_asset_events (organization_id, asset_id, kind, occurred_on, description, by_name)
    values (a.organization_id, a.id, 'disposal', current_date, 'Sorti du registre', app.my_name());
  end if;
  return a.id;
end $$;

create function public.gov_asset_event(p_asset uuid, p_kind text, p_occurred_on date, p_description text, p_cost numeric, p_currency text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a public.gov_assets; v_id uuid;
begin
  select * into a from public.gov_assets where id = p_asset;
  if not found or not app.gov_asset_writer(a.organization_id, a.branch_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_kind not in ('maintenance', 'inspection', 'valuation', 'insurance', 'ownership', 'incident', 'note') then raise exception 'invalid' using errcode = '22023'; end if;
  if p_occurred_on is null or p_occurred_on > current_date then raise exception 'invalid date' using errcode = '22023'; end if;
  perform app.gov_flow(true);
  insert into public.gov_asset_events (organization_id, asset_id, kind, occurred_on, description, cost, currency, by_name)
  values (a.organization_id, a.id, p_kind, p_occurred_on, btrim(p_description), p_cost, p_currency, app.my_name())
  returning id into v_id;
  return v_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.gov_save_settings(uuid, text, integer, integer)',
    'public.gov_compliance_save(uuid, uuid, uuid, text, text, text, text, text, text, text, uuid, date, text, uuid)',
    'public.gov_compliance_check(uuid, date, text, text, uuid)', 'public.gov_doc_reviewed(uuid, date, date, text)',
    'public.gov_retention_save(uuid, uuid, text, text, integer, text, text, text)', 'public.gov_retention_remove(uuid)',
    'public.gov_access_review_record(uuid, text)', 'public.gov_approval_controls(uuid)', 'public.gov_compliance_overview(uuid)',
    'public.gov_risk_save(uuid, uuid, uuid, text, text, text, integer, integer, text, uuid, date, text)',
    'public.gov_risk_review(uuid, integer, integer, text, text, date)',
    'public.gov_asset_save(uuid, uuid, uuid, text, text, text, text, text, text, date, numeric, text, date, date, text, text, uuid, uuid, uuid)',
    'public.gov_asset_event(uuid, text, date, text, numeric, text)']
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
