-- CHURCH OS · Pastoral interviews as in SLM App v7.5 (owner's decision, 21 Dec
-- 2026: 7.5's interview register and its "fiche d'entretien" replace Church
-- OS's appointment screens; those tables stay, unused by the screens).
--
-- One row per interview: who was received (a person of the church or a name),
-- when, by which pastor or counsellor, the next follow-up, confidential notes
-- and the interview sheet (place, request, how it went, discernment, Word and
-- prayer, advice and commitments, orientation, next steps, points to check).
--
-- Confidentiality: an interview is seen by the counsellor who holds it, by the
-- person who wrote it, and by holders of care.interviews.all in its branch
-- (given to the senior pastor). Nobody else: not administrators, not the
-- person received.

create table public.pastoral_interviews (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id),
  branch_id            uuid not null,
  person_id            uuid,
  external_name        text check (external_name is null or char_length(btrim(external_name)) between 1 and 160),
  interview_on         date not null,
  interview_time       time,
  counselor_name       text check (counselor_name is null or char_length(counselor_name) <= 120),
  counselor_profile_id uuid references public.profiles (id),
  next_followup_on     date,
  notes                text check (notes is null or char_length(notes) <= 8000),
  sheet                jsonb not null default '{}' check (jsonb_typeof(sheet) = 'object' and octet_length(sheet::text) <= 60000),
  topic                text check (topic is null or char_length(topic) <= 120),   -- 7.5's former "Motif"
  status               text check (status is null or char_length(status) <= 40),  -- 7.5's former "Statut"
  source               text not null default 'church_os' check (source in ('church_os', 'slm_75')),
  archived_at          timestamptz,
  archived_by          uuid,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  created_by           uuid,
  updated_by           uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id),
  check (person_id is not null or external_name is not null),
  check (next_followup_on is null or next_followup_on >= interview_on)
);
create index pastoral_interviews_org_branch_idx on public.pastoral_interviews (organization_id, branch_id);
create index pastoral_interviews_branch_idx on public.pastoral_interviews (branch_id, interview_on desc);
create index pastoral_interviews_person_idx on public.pastoral_interviews (person_id) where person_id is not null;
create index pastoral_interviews_counselor_idx on public.pastoral_interviews (counselor_profile_id) where counselor_profile_id is not null;

create trigger pastoral_interviews_lock_tenant before update on public.pastoral_interviews
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.pastoral_interviews
  for each row execute function app.stamp();

-- Through the API: the branch, the person and the origin are fixed once
-- written, and archiving records who did it.
create function app.guard_pastoral_interview() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_api_user() then return new; end if;
  if tg_op = 'INSERT' then
    new.source := 'church_os';
    new.created_by := (select auth.uid());
    return new;
  end if;
  if (new.branch_id, new.person_id, new.source, new.created_by) is distinct from (old.branch_id, old.person_id, old.source, old.created_by) then
    raise exception 'the branch, the person and the origin of an interview are fixed' using errcode = '42501';
  end if;
  if new.archived_at is distinct from old.archived_at then
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;
create trigger pastoral_interviews_guard before insert or update on public.pastoral_interviews
  for each row execute function app.guard_pastoral_interview();

grant all on public.pastoral_interviews to service_role;
grant select, insert, update on public.pastoral_interviews to authenticated;
alter table public.pastoral_interviews enable row level security;

-- Who may see one interview.
create function app.can_see_interview(p_branch_id uuid, p_counselor uuid, p_created_by uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
     and ((p_counselor = (select auth.uid()) and p_branch_id = any (app.branch_ids('care.appointments.manage')))
          or (p_created_by = (select auth.uid()) and p_branch_id = any (app.branch_ids('care.appointments.manage')))
          or p_branch_id = any (app.branch_ids('care.interviews.all')))
$$;
grant execute on function app.can_see_interview(uuid, uuid, uuid) to authenticated;

create policy pastoral_interviews_select on public.pastoral_interviews for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and app.can_see_interview(branch_id, counselor_profile_id, created_by));
create policy pastoral_interviews_insert on public.pastoral_interviews for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and (branch_id = any ((select app.branch_ids('care.appointments.manage'))::uuid[])
                   or branch_id = any ((select app.branch_ids('care.interviews.all'))::uuid[])));
create policy pastoral_interviews_update on public.pastoral_interviews for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and app.can_see_interview(branch_id, counselor_profile_id, created_by))
  with check (organization_id = any ((select app.org_ids())::uuid[])
              and app.can_see_interview(branch_id, counselor_profile_id, created_by));

-- ---------------------------------------------------------------------------
-- From SLM App v7.5: the kept "consultations" become interviews.
-- ---------------------------------------------------------------------------
create function public.v75_apply_interviews(p_organization_id uuid)
returns table (step text, created integer, updated integer, skipped integer)
language plpgsql security definer set search_path = '' as $$
declare
  r         record;
  v_id      uuid;
  v_hq      uuid;
  v_created integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_sheet   jsonb;
  v_on      date;
begin
  perform app.v75_require(p_organization_id);
  select b.id into v_hq from public.branches b
  where b.organization_id = p_organization_id and b.archived_at is null
  order by b.is_headquarters desc, b.created_at limit 1;

  for r in
    select x.id, x.target_id, x.data, p.id as person_id, p.primary_branch_id
    from public.v75_records x
    left join public.v75_records m
      on m.organization_id = x.organization_id and m.collection = 'membres' and m.source_id = x.data ->> 'membre'
    left join public.persons p on p.id = m.target_id
    where x.organization_id = p_organization_id and x.collection = 'consultations'
      and coalesce(x.data ->> 'kind', '') <> 'commentaire'
  loop
    v_on := app.v75_date(r.data ->> 'date');
    if v_on is null or (r.person_id is null and app.v75_text(r.data, 'nomExterne', 160) is null) then
      v_skipped := v_skipped + 1; continue;
    end if;
    v_sheet := case when jsonb_typeof(r.data -> 'fiche') = 'object' then (r.data -> 'fiche') - 'majLe' else '{}' end;
    if octet_length(v_sheet::text) > 60000 then v_sheet := '{}'; end if;
    if r.target_id is null then
      insert into public.pastoral_interviews (organization_id, branch_id, person_id, external_name, interview_on, interview_time,
                                              counselor_name, next_followup_on, notes, sheet, topic, status, source)
      values (p_organization_id, coalesce(r.primary_branch_id, v_hq), r.person_id,
              case when r.person_id is null then app.v75_text(r.data, 'nomExterne', 160) end,
              v_on,
              case when r.data ->> 'heure' ~ '^[0-2][0-9]:[0-5][0-9]' then left(r.data ->> 'heure', 5)::time end,
              app.v75_text(r.data, 'conseiller', 120),
              case when app.v75_date(r.data ->> 'prochainSuivi') >= v_on then app.v75_date(r.data ->> 'prochainSuivi') end,
              app.v75_text(r.data, 'notes', 8000), v_sheet,
              app.v75_text(r.data, 'motif', 120), app.v75_text(r.data, 'statut', 40), 'slm_75')
      returning id into v_id;
      v_created := v_created + 1;
    else
      v_id := r.target_id;
      update public.pastoral_interviews i
         set interview_on = v_on,
             counselor_name = coalesce(app.v75_text(r.data, 'conseiller', 120), i.counselor_name),
             next_followup_on = case when app.v75_date(r.data ->> 'prochainSuivi') >= v_on then app.v75_date(r.data ->> 'prochainSuivi') else i.next_followup_on end,
             notes = coalesce(app.v75_text(r.data, 'notes', 8000), i.notes),
             sheet = case when v_sheet = '{}' then i.sheet else v_sheet end
       where i.id = v_id and i.source = 'slm_75';
      v_updated := v_updated + 1;
    end if;
    update public.v75_records set target_table = 'pastoral_interviews', target_id = v_id, applied_at = now() where id = r.id;
  end loop;
  step := 'consultations'; created := v_created; updated := v_updated; skipped := v_skipped; return next;
end $$;
grant execute on function public.v75_apply_interviews(uuid) to authenticated;

-- The kept 7.5 records of interviews, prayer requests and social cases are
-- confidential: the import uses them, nobody reads them through the API (not
-- even the administrator who imported them).
drop policy v75_records_select on public.v75_records;
create policy v75_records_select on public.v75_records for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('data.import'))::uuid[])
         and collection not in ('consultations', 'prieres', 'cassociaux'));
