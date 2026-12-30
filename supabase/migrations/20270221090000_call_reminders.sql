-- The pastor's memory aid: the people to call back (owner, 30 Dec 2026).
-- Read and written by its owner alone; never in the general audit log.
create table public.pastor_call_reminders (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  owner_profile_id uuid not null default auth.uid() references public.profiles (id),
  person_id        uuid,
  name             text not null check (char_length(btrim(name)) between 1 and 160),
  phone            text check (phone is null or char_length(phone) <= 40),
  reason           text check (reason is null or char_length(reason) <= 300),
  call_on          date not null,
  call_at          time,
  done_at          timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  created_by       uuid,
  updated_by       uuid,
  foreign key (organization_id, person_id) references public.persons (organization_id, id) on delete set null (person_id)
);
create index pastor_call_reminders_owner_idx on public.pastor_call_reminders (owner_profile_id, call_on) where done_at is null;
create index pastor_call_reminders_org_idx on public.pastor_call_reminders (organization_id);
create index pastor_call_reminders_person_idx on public.pastor_call_reminders (organization_id, person_id) where person_id is not null;
create trigger pastor_call_reminders_lock_tenant before update on public.pastor_call_reminders for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.pastor_call_reminders for each row execute function app.stamp();
alter table public.pastor_call_reminders enable row level security;
revoke all on public.pastor_call_reminders from anon, authenticated;
grant all on public.pastor_call_reminders to service_role;
grant select, insert, update, delete on public.pastor_call_reminders to authenticated;
create policy pastor_call_reminders_owner on public.pastor_call_reminders for all to authenticated
  using (owner_profile_id = (select auth.uid())
         and exists (select 1 from public.branches b where b.organization_id = pastor_call_reminders.organization_id and b.id = any ((select app.branch_ids('planning.calendar'))::uuid[])))
  with check (owner_profile_id = (select auth.uid())
              and exists (select 1 from public.branches b where b.organization_id = pastor_call_reminders.organization_id and b.id = any ((select app.branch_ids('planning.calendar'))::uuid[])));
