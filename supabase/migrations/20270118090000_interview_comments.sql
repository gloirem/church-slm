-- CHURCH OS · Pastoral interviews, as SLM App 7.5 has them (owner, 21 Dec 2026:
-- "7.5's forms, unchanged"): the pastors' comments on a person, each with a
-- short "need" label (Emploi, Mariage, Santé…), and the list of pastors the
-- interview form offers.
--
-- Comments are shared by the pastors of the person's church (care.appointments
-- .manage) and the senior pastor (care.interviews.all); only their author (or
-- the senior pastor) changes or deletes one. As with interviews, nobody else:
-- not administrators, not the person.

create table public.pastoral_comments (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id),
  branch_id         uuid not null,
  person_id         uuid,
  external_name     text check (external_name is null or char_length(btrim(external_name)) between 1 and 160),
  comment_on        date not null default current_date,
  label             text not null check (char_length(btrim(label)) between 1 and 40),
  body              text not null check (char_length(btrim(body)) between 1 and 4000),
  author_name       text check (author_name is null or char_length(author_name) <= 120),
  author_profile_id uuid references public.profiles (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  created_by        uuid,
  updated_by        uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check (person_id is not null or external_name is not null)
);
create index pastoral_comments_org_branch_idx on public.pastoral_comments (organization_id, branch_id);
create index pastoral_comments_person_idx on public.pastoral_comments (person_id) where person_id is not null;
create index pastoral_comments_branch_idx on public.pastoral_comments (branch_id, comment_on desc);

create trigger pastoral_comments_lock_tenant before update on public.pastoral_comments
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.pastoral_comments
  for each row execute function app.stamp();

-- The author is the person writing; who and about whom is fixed afterwards.
create function app.guard_pastoral_comment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if tg_op = 'INSERT' then
    new.author_profile_id := (select auth.uid());
    return new;
  end if;
  if (new.branch_id, new.person_id, new.external_name, new.author_profile_id, new.author_name)
       is distinct from (old.branch_id, old.person_id, old.external_name, old.author_profile_id, old.author_name) then
    raise exception 'the person and the author of a comment are fixed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger pastoral_comments_guard before insert or update on public.pastoral_comments
  for each row execute function app.guard_pastoral_comment();

grant all on public.pastoral_comments to service_role;
grant select, insert, update, delete on public.pastoral_comments to authenticated;
alter table public.pastoral_comments enable row level security;

create policy pastoral_comments_select on public.pastoral_comments for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and (branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[])
              or branch_id = any ((select app.branch_ids('care.interviews.all'))::uuid[])));
create policy pastoral_comments_insert on public.pastoral_comments for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and (branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[])
                   or branch_id = any ((select app.branch_ids('care.interviews.all'))::uuid[])));
create policy pastoral_comments_update on public.pastoral_comments for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and ((author_profile_id = (select auth.uid()) and branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[]))
              or branch_id = any ((select app.branch_ids('care.interviews.all'))::uuid[])));
create policy pastoral_comments_delete on public.pastoral_comments for delete to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and ((author_profile_id = (select auth.uid()) and branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[]))
              or branch_id = any ((select app.branch_ids('care.interviews.all'))::uuid[])));

-- ---------------------------------------------------------------------------
-- The pastors the interview form offers, as in 7.5: the pastor of each church
-- and the pastors listed in 7.5's settings, plus every name already used on an
-- interview of the church. Names only; for those who record interviews.
-- ---------------------------------------------------------------------------
create function public.interview_counselors(p_organization_id uuid)
returns table (name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not app.is_active()
     or (cardinality(app.branch_ids('care.appointments.manage')) = 0 and cardinality(app.branch_ids('care.interviews.all')) = 0) then
    raise exception 'for those who record interviews' using errcode = '42501';
  end if;
  return query
  select distinct n
  from (
    select btrim(x.data ->> 'pasteur') as n
    from public.v75_records x where x.organization_id = p_organization_id and x.collection = 'branches'
    union all
    select btrim(p #>> '{}')
    from public.v75_records x, jsonb_array_elements(case when jsonb_typeof(x.data -> 'pasteurs') = 'array' then x.data -> 'pasteurs' else '[]' end) p
    where x.organization_id = p_organization_id and x.collection = 'config'
    union all
    select btrim(i.counselor_name) from public.pastoral_interviews i
    where i.organization_id = p_organization_id and i.counselor_name is not null
  ) s
  where n is not null and n <> '' and char_length(n) <= 120
  order by n;
end $$;
grant execute on function public.interview_counselors(uuid) to authenticated;
