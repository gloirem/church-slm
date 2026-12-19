-- CHURCH OS · Division 01 · increment C · member portal.
--
-- A member with a login reads their own record through the own-record policies
-- that already exist (persons, members, member_status_history, households).
-- This migration adds what was missing for a portal:
--   1. the own-record path may change contact details only;
--   2. the names of the people in one's own household and of one's family
--      links, which the own-record policies cannot show;
--   3. one open invitation per person.
-- No new access for anonymous visitors: an invitation is still redeemed by
-- public.accept_invitation (signed in, confirmed e-mail, secret token).

-- ---------------------------------------------------------------------------
-- 1. Own record: contact details only.
-- Until now a person could rewrite their own name, date of birth and gender on
-- the church register. Those are changed by staff holding persons.edit.
-- ---------------------------------------------------------------------------
create or replace function app.guard_person_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_staff boolean;
begin
  if not app.is_api_user() then return new; end if;
  v_staff := app.has_permission('persons.edit', old.organization_id, old.primary_branch_id);
  if (new.primary_branch_id, new.profile_id, new.person_type, new.household_id, new.household_role)
       is distinct from (old.primary_branch_id, old.profile_id, old.person_type, old.household_id, old.household_role)
     and not v_staff then
    raise exception 'branch, login link, person type and household need persons.edit' using errcode = '42501';
  end if;
  if (new.first_name, new.last_name, new.other_names, new.date_of_birth, new.gender)
       is distinct from (old.first_name, old.last_name, old.other_names, old.date_of_birth, old.gender)
     and not v_staff then
    raise exception 'name, date of birth and gender are changed by the church office' using errcode = '42501';
  end if;
  if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    if not app.has_permission('persons.archive', old.organization_id, old.primary_branch_id) then
      raise exception 'archiving needs persons.archive' using errcode = '42501';
    end if;
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 2. My household and my family links.
-- SECURITY DEFINER because the caller may not read the other persons' rows.
-- What leaves: first name, last name and household role of the people who
-- share the caller's household; for family links, the other party's name, and
-- a phone number only when it is a contact outside the church that was typed
-- on the caller's own record. Nothing for a caller without a linked person.
-- ---------------------------------------------------------------------------
create function public.my_household(p_organization_id uuid)
returns table (household_id uuid, household_name text, address text, person_id uuid,
               first_name text, last_name text, household_role text, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select h.id, h.name, h.address, p.id, p.first_name, p.last_name, p.household_role, p.id = me.id
  from public.persons me
  join public.households h on h.id = me.household_id and h.organization_id = me.organization_id and h.archived_at is null
  join public.persons p    on p.household_id = h.id and p.organization_id = me.organization_id and p.archived_at is null
  where me.id = any (app.my_person_ids()) and me.organization_id = p_organization_id
  order by case p.household_role when 'head' then 0 when 'spouse' then 1 when 'child' then 2 else 3 end,
           lower(p.first_name), p.id
$$;

create function public.my_relationships(p_organization_id uuid)
returns table (relationship_id uuid, kind text, recorded_on_me boolean, first_name text, last_name text,
               outside_name text, outside_phone text, is_emergency_contact boolean, is_authorized_guardian boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.kind, true, o.first_name, o.last_name, r.related_name, r.related_phone,
         r.is_emergency_contact, r.is_authorized_guardian
  from public.person_relationships r
  left join public.persons o on o.id = r.related_person_id
  where r.person_id = any (app.my_person_ids()) and r.organization_id = p_organization_id and r.archived_at is null
  union all
  select r.id, r.kind, false, o.first_name, o.last_name, null, null,
         r.is_emergency_contact, r.is_authorized_guardian
  from public.person_relationships r
  join public.persons o on o.id = r.person_id
  where r.related_person_id = any (app.my_person_ids()) and r.organization_id = p_organization_id and r.archived_at is null
$$;

grant execute on function public.my_household(uuid), public.my_relationships(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Invitations linked to a person: found by person, one open at a time.
-- ---------------------------------------------------------------------------
create index invitations_person_idx on public.invitations (person_id) where person_id is not null;
create unique index invitations_one_pending_per_person_idx
  on public.invitations (person_id) where person_id is not null and status = 'pending';
