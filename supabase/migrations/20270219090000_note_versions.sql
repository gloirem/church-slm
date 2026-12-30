-- The pastor sees the old and the new notes (Pastor Jacques, 30 Dec 2026).
-- Correcting a note keeps the text it replaces. Read by those who read the note,
-- erased with it, and never in the general audit log.
create table public.pastoral_comment_versions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  comment_id      uuid not null references public.pastoral_comments (id) on delete cascade,
  comment_on      date not null,
  label           text not null,
  body            text not null,
  replaced_at     timestamptz not null default now()
);
create index pastoral_comment_versions_idx on public.pastoral_comment_versions (comment_id, replaced_at desc);
create index pastoral_comment_versions_org_idx on public.pastoral_comment_versions (organization_id);
create trigger pastoral_comment_versions_lock_tenant before update on public.pastoral_comment_versions for each row execute function app.lock_tenant_key();
alter table public.pastoral_comment_versions enable row level security;
revoke all on public.pastoral_comment_versions from anon, authenticated;
grant all on public.pastoral_comment_versions to service_role;
grant select on public.pastoral_comment_versions to authenticated;
create policy pastoral_comment_versions_select on public.pastoral_comment_versions for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and exists (select 1 from public.pastoral_comments c where c.id = comment_id));

create function app.keep_note_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.pastoral_comment_versions (organization_id, comment_id, comment_on, label, body) values (old.organization_id, old.id, old.comment_on, old.label, old.body);
  return null;
end $$;
revoke all on function app.keep_note_version() from public, anon, authenticated;
create trigger pastoral_comments_versions after update on public.pastoral_comments
  for each row when ((old.body, old.label) is distinct from (new.body, new.label)) execute function app.keep_note_version();

-- "The first need is settled, here is the new one": the note and the groups change
-- together, or not at all. Runs with the pastor's own rights (row security applies).
create function public.save_pastoral_note(p_id uuid, p jsonb, p_settled uuid[] default '{}') returns uuid
language plpgsql volatile security invoker set search_path = '' as $$
declare v_id uuid; c public.pastoral_comments;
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
  if cardinality(coalesce(p_settled, '{}')) > 0 then
    select * into c from public.pastoral_comments where id = v_id;
    -- Only the needs of the person the note is about.
    update public.pastoral_need_people n set status = 'resolved'
    where n.id = any (p_settled) and n.organization_id = c.organization_id and n.status = 'open'
      and ((c.person_id is not null and n.person_id = c.person_id) or (c.person_id is null and n.person_id is null and app.care_key(n.external_name) = app.care_key(c.external_name)));
  end if;
  return v_id;
end $$;
revoke all on function public.save_pastoral_note(uuid, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.save_pastoral_note(uuid, jsonb, uuid[]) to authenticated;
