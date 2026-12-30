-- One person in several groups at once (owner, 30 Dec 2026).
-- All the groups chosen, or none. Each call checks the pastor's rights.
create function public.group_people_under_needs(p_organization_id uuid, p_names text[], p_people text[], p_branch_id uuid default null) returns integer
language plpgsql volatile security invoker set search_path = '' as $$
declare v text; v_count integer := 0;
begin
  if coalesce(cardinality(p_names), 0) not between 1 and 20 then raise exception 'choose a need' using errcode = '23514'; end if;
  foreach v in array p_names loop
    perform public.group_people_under_need(p_organization_id, v, p_people, p_branch_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
revoke all on function public.group_people_under_needs(uuid, text[], text[], uuid) from public, anon, authenticated;
grant execute on function public.group_people_under_needs(uuid, text[], text[], uuid) to authenticated;

-- The same function as before, with "also": the other groups chosen in the note.
create or replace function public.save_pastoral_note(p_id uuid, p jsonb, p_settled uuid[] default '{}') returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare v_id uuid; c public.pastoral_comments; v_also text[];
begin
  if p_id is null then
    insert into public.pastoral_comments (organization_id, branch_id, person_id, external_name, comment_on, label, body, interview_id, author_name)
    values ((p ->> 'organization_id')::uuid, (p ->> 'branch_id')::uuid, nullif(p ->> 'person_id', '')::uuid, nullif(p ->> 'external_name', ''), (p ->> 'comment_on')::date,
            p ->> 'label', p ->> 'body', nullif(p ->> 'interview_id', '')::uuid, nullif(p ->> 'author_name', ''))
    returning id into v_id;
  else
    update public.pastoral_comments set comment_on = (p ->> 'comment_on')::date, label = p ->> 'label', body = p ->> 'body' where id = p_id returning id into v_id;
  end if;
  if v_id is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into c from public.pastoral_comments where id = v_id;
  if cardinality(coalesce(p_settled, '{}')) > 0 then
    -- Only the needs of the person the note is about.
    update public.pastoral_need_people n set status = 'resolved'
    where n.id = any (p_settled) and n.organization_id = c.organization_id and n.status = 'open'
      and ((c.person_id is not null and n.person_id = c.person_id) or (c.person_id is null and n.person_id is null and app.care_key(n.external_name) = app.care_key(c.external_name)));
  end if;
  if jsonb_typeof(p -> 'also') = 'array' and jsonb_array_length(p -> 'also') > 0 then
    select array_agg(value) into v_also from jsonb_array_elements_text(p -> 'also');
    perform public.group_people_under_needs(c.organization_id, v_also, array[case when c.person_id is not null then 'm:' || c.person_id else 'x:' || c.external_name end], c.branch_id);
  end if;
  return v_id;
end $$;
