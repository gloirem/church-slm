-- CHURCH OS · Work on the member form: situation (from a list), trade, and the
-- activity or business of a liberal profession, an entrepreneur or someone
-- without a job. Kept in persons.custom_fields under situation_pro, profession
-- and activite, like the fields imported from SLM App 7.5.

-- ---------------------------------------------------------------------------
-- 1. The member list also returns the situation and the activity.
-- ---------------------------------------------------------------------------
create or replace function public.member_directory(
  p_organization_id  uuid,
  p_search           text default null,
  p_branch_id        uuid default null,
  p_status           text default null,
  p_include_archived boolean default false,
  p_joined_from      date default null,
  p_joined_to        date default null,
  p_gender           text default null,
  p_age_min          integer default null,
  p_age_max          integer default null,
  p_field_key        text default null,
  p_field_value      text default null,
  p_limit            integer default 25,
  p_offset           integer default 0
) returns table (
  member_id uuid, person_id uuid, member_number text, status text,
  branch_id uuid, branch_name text,
  first_name text, last_name text, other_names text, gender text,
  phone text, email text, joined_on date, archived_at timestamptz,
  date_of_birth date, household_id uuid, household_name text, photo_path text,
  extra jsonb, total_count bigint
)
language sql stable set search_path = '' as $$
  with q as (
    select nullif(btrim(p_search), '') as term,
           nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '') as digits,
           nullif(btrim(p_field_value), '') as field_value
  )
  select m.id, p.id, m.member_number, m.status, m.branch_id, b.name,
         p.first_name, p.last_name, p.other_names, p.gender, p.phone, p.email,
         m.joined_on, m.archived_at, p.date_of_birth, p.household_id, h.name, p.photo_path,
         jsonb_strip_nulls(jsonb_build_object(
           'profession', p.custom_fields -> 'profession', 'qualification', p.custom_fields -> 'qualification',
           'niveau_etudes', p.custom_fields -> 'niveau_etudes', 'fonction', p.custom_fields -> 'fonction',
           'situation_pro', p.custom_fields -> 'situation_pro', 'activite', p.custom_fields -> 'activite')),
         count(*) over ()
  from public.members m
  join public.persons p  on p.id = m.person_id
  join public.branches b on b.id = m.branch_id
  left join public.households h on h.id = p.household_id
  cross join q
  where m.organization_id = p_organization_id
    and (p_branch_id is null or m.branch_id = p_branch_id)
    and (p_status is null or m.status = p_status)
    and (p_include_archived or m.archived_at is null)
    and (p_joined_from is null or m.joined_on >= p_joined_from)
    and (p_joined_to is null or m.joined_on <= p_joined_to)
    and (p_gender is null or p.gender = p_gender)
    and (p_age_min is null or (p.date_of_birth is not null and p.date_of_birth <= (current_date - make_interval(years => p_age_min))::date))
    and (p_age_max is null or (p.date_of_birth is not null and p.date_of_birth > (current_date - make_interval(years => p_age_max + 1))::date))
    and (p_field_key is null or q.field_value is null
         or (p_field_key ~ '^[a-z_]{1,40}$' and p.custom_fields ->> p_field_key ilike '%' || q.field_value || '%'))
    and (q.term is null
         or (char_length(q.term) <= 3 and q.digits is null
             and (p.first_name ilike q.term || '%' or p.last_name ilike q.term || '%' or p.other_names ilike q.term || '%'))
         or (char_length(q.term) > 3 and (
                (p.first_name || ' ' || p.last_name) ilike '%' || q.term || '%'
             or (p.last_name || ' ' || p.first_name) ilike '%' || q.term || '%'
             or p.other_names ilike '%' || q.term || '%'
             or m.member_number ilike '%' || q.term || '%'
             or p.email ilike '%' || q.term || '%'))
         or (length(q.digits) >= 3 and regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') like '%' || q.digits || '%')
         or (q.digits is not null and m.member_number ilike '%' || q.term || '%'))
  order by lower(p.last_name), lower(p.first_name), m.member_number
  limit least(greatest(coalesce(p_limit, 25), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

-- ---------------------------------------------------------------------------
-- 2. The three work answers are extra fields every church has: the check on
--    extra fields accepts them without a definition (the situation must be
--    one of the list).
-- ---------------------------------------------------------------------------
create or replace function app.check_person_custom_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_key text; v_value jsonb; v_text text;
  v_def public.person_field_definitions;
begin
  if tg_op = 'UPDATE' and new.custom_fields = old.custom_fields then return new; end if;
  for v_key, v_value in select * from jsonb_each(new.custom_fields) loop
    if tg_op = 'UPDATE' and old.custom_fields -> v_key = v_value then continue; end if;
    if jsonb_typeof(v_value) <> 'string' then
      raise exception 'extra field % must be text', v_key using errcode = '23514';
    end if;
    v_text := v_value #>> '{}';
    if v_key in ('situation_pro', 'profession', 'activite') then
      if char_length(v_text) = 0 or char_length(v_text) > 300
         or (v_key = 'situation_pro' and v_text not in
             ('salarie', 'fonctionnaire', 'liberale', 'entrepreneur', 'sans_emploi', 'etudiant', 'foyer', 'retraite', 'autre')) then
        raise exception 'value not accepted for extra field %', v_key using errcode = '23514';
      end if;
      continue;
    end if;
    select * into v_def from public.person_field_definitions d
    where d.organization_id = new.organization_id and d.key = v_key and d.archived_at is null;
    if v_def.id is null then
      raise exception 'unknown extra field %', v_key using errcode = '23514';
    end if;
    if char_length(v_text) = 0 or char_length(v_text) > 300
       or (v_def.field_type = 'number' and v_text !~ '^-?[0-9]{1,12}([.][0-9]{1,4})?$')
       or (v_def.field_type = 'date' and v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
       or (v_def.field_type = 'choice' and not v_def.options ? v_text) then
      raise exception 'value not accepted for extra field %', v_key using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Sorting a 7.5 "profession" into a situation. 7.5 mixed situations
--    ("Libérale", "Chômeur", "Travailleur") with trades ("Ingénieur").
--    work_situation_of names the situation the text starts with, or nothing;
--    work_text_is_situation says the text is only that word (nothing to keep
--    as a trade). The 7.5 text itself stays in the 7.5 copy (v75_records).
-- ---------------------------------------------------------------------------
create function app.work_norm(p_text text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(lower(translate(coalesce(p_text, ''), 'ÉÈÊËÀÂÄÎÏÔÖÛÜÙÇéèêëàâäîïôöûüùç’', 'eeeeaaaiioouuuceeeeaaaiioouuuc''')), '[[:space:].,;:!]+$', ''))
$$;

create function app.work_situation_of(p_text text) returns text
language sql immutable set search_path = '' as $$
  select case
    when t ~ '^(profession )?liberale?s?$' then 'liberale'
    when t ~ '^(chomeur|chomeuse|chaumeur|chaumeuse|sans emploi|sans travail|aucune?)$' then 'sans_emploi'
    when t ~ '^(entrepreneur|entreprenueur|entrepreneuse|commercant|commercante)( |$)' then 'entrepreneur'
    when t ~ '^(etudiant|etudiante|eleve)$' then 'etudiant'
    when t ~ '^(menagere|femme au foyer|au foyer)$' then 'foyer'
    when t ~ '^(travailleur|travailleuse|salarie|salariee)( |/|$)' then 'salarie'
    when t ~ '^(agent de l.etat|fonctionnaire)( |/|$)' then 'fonctionnaire'
    when t ~ '^(retraite|retraitee)$' then 'retraite'
  end
  from (select app.work_norm(p_text) as t) n
$$;

create function app.work_text_is_situation(p_text text) returns boolean
language sql immutable set search_path = '' as $$
  select app.work_norm(p_text) ~ '^((profession )?liberale?s?|chomeur|chomeuse|chaumeur|chaumeuse|sans emploi|sans travail|aucune?|entrepreneur|entreprenueur|entrepreneuse|commercant|commercante|etudiant|etudiante|eleve|menagere|femme au foyer|au foyer|travailleur|travailleuse|salarie|salariee|agent de l.etat|fonctionnaire|retraite|retraitee)$'
$$;

-- Sorts the professions of one church: sets the situation where there is none
-- yet; a text that is only a situation word leaves the trade field; a longer
-- entrepreneur's text ("Entrepreneur dans le secteur…") becomes the activity.
create function app.work_sort(p_organization_id uuid) returns integer
language plpgsql set search_path = '' as $$
declare n integer;
begin
  update public.persons p
     set custom_fields = case
           when app.work_text_is_situation(p.custom_fields ->> 'profession')
             then (p.custom_fields - 'profession') || jsonb_build_object('situation_pro', app.work_situation_of(p.custom_fields ->> 'profession'))
           when app.work_situation_of(p.custom_fields ->> 'profession') = 'entrepreneur' and not (p.custom_fields ? 'activite')
             then (p.custom_fields - 'profession') || jsonb_build_object('situation_pro', 'entrepreneur', 'activite', p.custom_fields ->> 'profession')
           else p.custom_fields || jsonb_build_object('situation_pro', app.work_situation_of(p.custom_fields ->> 'profession'))
         end
   where p.organization_id = p_organization_id
     and not (p.custom_fields ? 'situation_pro')
     and app.work_situation_of(p.custom_fields ->> 'profession') is not null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app.work_sort(uuid) from public, anon, authenticated;

-- The 7.5 import sorts the professions too (after carrying "niveau d'études").
create or replace function public.v75_apply_extra(p_organization_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare o uuid := p_organization_id; n integer;
begin
  perform app.v75_require(o);
  insert into public.person_field_definitions (organization_id, key, label, field_type, sort_order)
  values (o, 'niveau_etudes', '{"fr": "Niveau d''études", "en": "Level of studies"}', 'text', 502)
  on conflict do nothing;
  update public.persons p
     set custom_fields = p.custom_fields || jsonb_build_object('niveau_etudes', app.v75_text(x.data, 'niveauEtudes', 200))
    from public.v75_records x
   where x.organization_id = o and x.collection = 'membres' and x.target_table = 'persons' and x.target_id = p.id
     and app.v75_text(x.data, 'niveauEtudes', 200) is not null
     and (p.custom_fields ->> 'niveau_etudes') is distinct from app.v75_text(x.data, 'niveauEtudes', 200);
  get diagnostics n = row_count;
  perform app.work_sort(o);
  return n;
end $$;
revoke all on function public.v75_apply_extra(uuid) from public, anon;
grant execute on function public.v75_apply_extra(uuid) to authenticated;

-- Sorts what every church already has.
select app.work_sort(id) from public.organizations;
