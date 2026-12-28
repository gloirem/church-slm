-- Members: several criteria at once, and an export with chosen columns.
-- Owner, 28 Dec 2026: "right now there no way of combining profession and qualification"; Pastor Jacques:
-- "exportation excel, avec la possibilité de sélectionner les champs".

/** Text without capitals or French accents, so that « ingenieur » finds « Ingénieur ». */
create function app.fold(p_text text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(lower(translate(coalesce(p_text, ''),
    'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖòóôõöÙÚÛÜùúûüÝýÿ',
    'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOoooooUUUUuuuuYyy')))
$$;

/**
 * Whether a person's extra fields meet every criterion: {"profession": "infirmier, médecin", "etat_civil": "=Marié"}.
 * Commas mean "or"; a leading "=" asks for the exact answer; an empty criterion is ignored.
 */
create function app.fields_match(p_custom jsonb, p_wanted jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select not exists (
    select 1 from jsonb_each_text(case when jsonb_typeof(p_wanted) = 'object' then p_wanted else '{}'::jsonb end) w
    where btrim(w.value, ' ,=') <> ''
      and not case
        when left(w.value, 1) = '=' then app.fold(p_custom ->> w.key) = app.fold(substr(w.value, 2))
        else exists (select 1 from regexp_split_to_table(w.value, ',') as part
                     where btrim(part) <> '' and strpos(app.fold(p_custom ->> w.key), app.fold(part)) > 0)
      end)
$$;
revoke all on function app.fold(text), app.fields_match(jsonb, jsonb) from public;
grant execute on function app.fold(text), app.fields_match(jsonb, jsonb) to authenticated;

-- The register gains p_fields; everything else is unchanged.
drop function public.member_directory(uuid, text, uuid, text, boolean, date, date, text, integer, integer, text, text, integer, integer);
create function public.member_directory(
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
  p_fields jsonb default null,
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
    and (p_fields is null or app.fields_match(p.custom_fields, p_fields))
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
revoke all on function public.member_directory(uuid, text, uuid, text, boolean, date, date, text, integer, integer, text, text, jsonb, integer, integer) from public, anon;
grant execute on function public.member_directory(uuid, text, uuid, text, boolean, date, date, text, integer, integer, text, text, jsonb, integer, integer) to authenticated;

/** Answers already given for some extra fields, most frequent first, to pick from instead of typing. Row-level security applies. */
create function public.member_field_values(p_organization_id uuid, p_keys text[])
returns table (field text, answer text, people bigint)
language sql stable set search_path = '' as $$
  select v.field, v.answer, v.people from (
    select k.key as field, min(btrim(p.custom_fields ->> k.key)) as answer, count(*) as people,
           row_number() over (partition by k.key order by count(*) desc, min(btrim(p.custom_fields ->> k.key))) as place
    from public.members m
    join public.persons p on p.id = m.person_id
    cross join unnest(p_keys[1:30]) as k(key)
    where m.organization_id = p_organization_id and m.archived_at is null and app.fold(p.custom_fields ->> k.key) <> ''
    group by k.key, app.fold(p.custom_fields ->> k.key)) v
  where v.place <= 80
  order by v.field, v.people desc, v.answer
$$;
revoke all on function public.member_field_values(uuid, text[]) from public, anon;
grant execute on function public.member_field_values(uuid, text[]) to authenticated;

/**
 * The register with the chosen columns only, for a spreadsheet. Same filters as member_directory, archived records left out.
 * Extra fields are asked for as "f_<key>". Needs persons.export, church by church, and writes who took what in the access log.
 */
create function public.export_people(
  p_organization_id uuid, p_columns text[], p_search text default null, p_branch_id uuid default null, p_status text default null,
  p_joined_from date default null, p_joined_to date default null, p_gender text default null,
  p_age_min integer default null, p_age_max integer default null, p_fields jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_branches uuid[]; v_columns text[]; v_rows jsonb;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select coalesce(array_agg(b.id), '{}') into v_branches
  from public.branches b
  where b.organization_id = p_organization_id and b.id = any ((select app.branch_ids('persons.export'))::uuid[]);
  if cardinality(v_branches) = 0 then
    raise exception 'missing permission to export members' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct c), '{}') into v_columns
  from unnest(p_columns) c
  where c in ('member_number', 'last_name', 'first_name', 'other_names', 'gender', 'date_of_birth', 'phone', 'email', 'address',
              'branch', 'status', 'joined_on', 'household', 'married_on')
     or c in ('f_situation_pro', 'f_profession', 'f_activite')
     or c in (select 'f_' || d.key from public.person_field_definitions d where d.organization_id = p_organization_id and d.archived_at is null);
  if cardinality(v_columns) = 0 then raise exception 'no column chosen' using errcode = '22023'; end if;

  select coalesce(jsonb_agg(x.chosen order by x.a, x.b, x.c), '[]'::jsonb) into v_rows from (
    with q as (
      select nullif(btrim(p_search), '') as term, nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '') as digits
    )
    select lower(p.last_name) as a, lower(p.first_name) as b, m.member_number as c,
      (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(
          jsonb_build_object('member_number', m.member_number, 'last_name', p.last_name, 'first_name', p.first_name, 'other_names', p.other_names,
            'gender', p.gender, 'date_of_birth', p.date_of_birth, 'phone', p.phone, 'email', p.email, 'address', p.address,
            'branch', b.name, 'status', m.status, 'joined_on', m.joined_on, 'household', h.name, 'married_on', p.married_on)
          || coalesce((select jsonb_object_agg('f_' || c.key, c.value) from jsonb_each(p.custom_fields) c), '{}'::jsonb)) e
        where e.key = any (v_columns)) as chosen
    from public.members m
    join public.persons p  on p.id = m.person_id
    join public.branches b on b.id = m.branch_id
    left join public.households h on h.id = p.household_id
    cross join q
    where m.organization_id = p_organization_id
      and m.branch_id = any (v_branches)
      and m.archived_at is null
      and (p_branch_id is null or m.branch_id = p_branch_id)
      and (p_status is null or m.status = p_status)
      and (p_joined_from is null or m.joined_on >= p_joined_from)
      and (p_joined_to is null or m.joined_on <= p_joined_to)
      and (p_gender is null or p.gender = p_gender)
      and (p_age_min is null or (p.date_of_birth is not null and p.date_of_birth <= (current_date - make_interval(years => p_age_min))::date))
      and (p_age_max is null or (p.date_of_birth is not null and p.date_of_birth > (current_date - make_interval(years => p_age_max + 1))::date))
      and (p_fields is null or app.fields_match(p.custom_fields, p_fields))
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
    order by 1, 2, 3
    limit 5000) x;

  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (p_organization_id, (select auth.uid()), 'export',
          jsonb_strip_nulls(jsonb_build_object('what', 'members', 'rows', jsonb_array_length(v_rows), 'columns', to_jsonb(v_columns),
            'branch_id', p_branch_id, 'status', p_status, 'search', nullif(btrim(p_search), ''), 'joined_from', p_joined_from, 'joined_to', p_joined_to,
            'gender', p_gender, 'age_min', p_age_min, 'age_max', p_age_max, 'fields', p_fields)));
  return v_rows;
end $$;
revoke all on function public.export_people(uuid, text[], text, uuid, text, date, date, text, integer, integer, jsonb) from public, anon;
grant execute on function public.export_people(uuid, text[], text, uuid, text, date, date, text, integer, integer, jsonb) to authenticated;

-- Replaced by export_people.
drop function public.export_members(uuid, text, uuid, text, date, date);
