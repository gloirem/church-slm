-- CHURCH OS · The website's member form is the app's own (owner, 29 Dec 2026:
-- "I want the member's form to be identical with the one in the app").
--
-- A request now also carries the rest of the form. It still creates nobody:
-- the office reads it, accepts it, and the app then writes the whole record.

alter table public.membership_requests
  add column details jsonb not null default '{}' check (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 32000);

-- What the empty form shows: the church's own fields and the names of its departments. No answer anybody gave.
create function public.public_member_form(p_organization_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'fields', coalesce((select jsonb_agg(jsonb_build_object('key', d.key, 'type', d.field_type, 'label', d.label, 'options', d.options) order by d.sort_order, d.key)
                          from public.person_field_definitions d where d.organization_id = o.id and d.archived_at is null), '[]'::jsonb),
    'departments', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name) order by m.name)
                               from public.ministries m where m.organization_id = o.id and m.status = 'active'), '[]'::jsonb))
  from public.organizations o where o.slug = lower(btrim(coalesce(p_organization_slug, ''))) and o.status = 'active'
$$;
revoke all on function public.public_member_form(text) from public;
grant execute on function public.public_member_form(text) to anon, authenticated;

create or replace function public.submit_membership_request(p_organization_slug text, p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  o        public.organizations%rowtype;
  v_branch uuid; v_known uuid;
  v_first  text; v_last text; v_phone text; v_email text; v_message text; v_nine text; v_details jsonb := coalesce(p -> 'details', '{}');
begin
  select * into o from public.organizations where slug = lower(btrim(coalesce(p_organization_slug, ''))) and status = 'active';
  if o.id is null then raise exception 'unknown_organization' using errcode = '22023'; end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text) > 40000 then raise exception 'invalid' using errcode = '22023'; end if;
  v_first := btrim(regexp_replace(coalesce(p ->> 'first_name', ''), '[[:space:]]+', ' ', 'g'));
  v_last := upper(btrim(regexp_replace(coalesce(p ->> 'last_name', ''), '[[:space:]]+', ' ', 'g')));
  v_phone := btrim(coalesce(p ->> 'phone', ''));
  v_email := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
  v_message := left(nullif(btrim(coalesce(p ->> 'message', '')), ''), 1000);
  if char_length(v_first) not between 2 and 80 or char_length(v_last) not between 2 and 80 or (v_first || v_last) ~ '[[:cntrl:]<>0-9]' then raise exception 'invalid_name' using errcode = '22023'; end if;
  if v_phone !~ '^\+?[0-9][0-9 ().-]{7,24}$' then raise exception 'invalid_phone' using errcode = '22023'; end if;
  v_nine := right(regexp_replace(v_phone, '[^0-9]', '', 'g'), 9);
  if char_length(v_nine) < 9 then raise exception 'invalid_phone' using errcode = '22023'; end if;
  if v_email is not null and (char_length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then raise exception 'invalid_email' using errcode = '22023'; end if;

  -- The rest of the member form: short texts under known names, nothing else.
  if jsonb_typeof(v_details) is distinct from 'object' or octet_length(v_details::text) > 30000
     or (select count(*) from jsonb_object_keys(v_details)) > 250
     or exists (select 1 from jsonb_each(v_details) d
                 where jsonb_typeof(d.value) <> 'string' or char_length(d.value #>> '{}') not between 1 and 300
                    or d.key !~ '^(other_names|gender|date_of_birth|address|preferred_locale|married_on|joined_on|first_visit_on|situation_pro|profession|activite|baptized_on|spouse_(last|other|first)|cf_[a-z][a-z0-9_]{1,39}|child_[0-9]{1,3}_(last|other|first|gender|born)|dep_(duty_)?[0-9a-f-]{36})$') then
    raise exception 'invalid_details' using errcode = '22023';
  end if;

  -- The church chosen in the list, else the headquarters.
  select b.id into v_branch from public.branches b
   where b.organization_id = o.id and b.archived_at is null and b.status = 'active'
   order by (b.id::text = coalesce(p ->> 'branch', '')) desc, b.is_headquarters desc, b.created_at limit 1;
  if v_branch is null then raise exception 'unknown_organization' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('membership_requests:' || o.id::text, 0));
  -- The same person pressing twice: nothing new to handle.
  -- A complete form sent after a short one completes it.
  select q.id into v_known from public.membership_requests q
   where q.organization_id = o.id and q.status = 'pending'
     and right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9) = v_nine
     and app.plain_name(q.first_name) = app.plain_name(v_first) and app.plain_name(q.last_name) = app.plain_name(v_last)
   order by q.created_at limit 1;
  if v_known is not null then
    update public.membership_requests q set details = v_details where q.id = v_known and q.details = '{}' and v_details <> '{}';
    return 'sent';
  end if;
  if (select count(*) from public.membership_requests q where q.organization_id = o.id and q.created_at > now() - interval '10 minutes') >= 20
     or (select count(*) from public.membership_requests q where q.organization_id = o.id and q.created_at > now() - interval '1 day'
           and right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9) = v_nine) >= 5 then
    raise exception 'too_many' using errcode = '54000';
  end if;
  insert into public.membership_requests (organization_id, branch_id, first_name, last_name, phone, email, message, details)
  values (o.id, v_branch, v_first, v_last, v_phone, v_email, v_message, v_details);
  return 'sent';
end $$;

create or replace function public.membership_requests_waiting(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_view uuid[] := app.branch_ids('persons.view'); v_edit uuid[] := app.branch_ids('persons.edit');
begin
  if (select auth.uid()) is null or not app.is_active() or not p_organization_id = any (app.org_ids()) then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'first_name', q.first_name, 'last_name', q.last_name, 'phone', q.phone, 'email', q.email, 'message', q.message, 'details', q.details,
      'branch', b.name, 'sent_at', q.created_at, 'acknowledged_at', q.acknowledged_at, 'can_decide', q.branch_id = any (v_edit),
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('person_id', x.id, 'name', x.name, 'phone', x.phone, 'status', x.status) order by x.same_phone desc, x.name), '[]'::jsonb)
                    from (select p.id, concat_ws(' ', p.last_name, p.other_names, p.first_name) as name, p.phone, m.status,
                                 right(regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9) as same_phone
                            from public.persons p left join public.members m on m.person_id = p.id and m.archived_at is null
                           where p.organization_id = q.organization_id and p.archived_at is null and p.primary_branch_id = any (v_edit)
                             and (right(regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9)
                                  or (app.plain_name(p.first_name) = app.plain_name(q.first_name)
                                      and app.plain_name(q.last_name) in (app.plain_name(p.last_name), app.plain_name(p.other_names), app.plain_name(p.last_name || coalesce(p.other_names, '')))))
                           order by same_phone desc limit 5) x)) order by q.created_at), '[]'::jsonb)
    from public.membership_requests q join public.branches b on b.id = q.branch_id
   where q.organization_id = p_organization_id and q.status = 'pending' and q.branch_id = any (v_view));
end $$;

-- A refused request keeps the name and the reason; the rest of the form is erased.
create function app.membership_request_forget() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'rejected' then new.details := '{}'; end if;
  return new;
end $$;
create trigger membership_requests_forget before update of status on public.membership_requests for each row execute function app.membership_request_forget();

-- The change history says who decided what, without a copy of the form.
drop trigger audit on public.membership_requests;
create trigger audit after insert or update or delete on public.membership_requests for each row execute function app.audit('details');
