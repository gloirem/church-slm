-- Sign in with a telephone number (owner, 22 Dec 2026).
-- 406 of the pilot church's 475 people have a telephone number, 252 an e-mail
-- address. No SMS is sent: the number stands for the account, the password
-- proves who the person is. An account created without an e-mail address gets a
-- random internal one, which receives nothing and is never shown.

-- One spelling for a number: digits with the country code. A national number
-- (0… or nine digits) is Congolese.
create function app.login_phone(p_phone text) returns text
language sql immutable set search_path = '' as $$
  select case
    when d ~ '^00[1-9]\d{8,12}$' then substr(d, 3)
    when d ~ '^0\d{9}$' then '243' || substr(d, 2)
    when d ~ '^[1-9]\d{8}$' then '243' || d
    when d ~ '^2430\d{9}$' then '243' || substr(d, 5)
    when d ~ '^[1-9]\d{9,14}$' then d
  end
  from (select regexp_replace(split_part(coalesce(p_phone, ''), '/', 1), '\D', '', 'g') as d) x
$$;

-- Internal addresses. The host belongs to the platform's own site, so nobody
-- else can receive a message sent to it.
create function app.is_internal_email(p_email text) returns boolean
language sql immutable set search_path = '' as $$ select coalesce(p_email, '') like '%@tel.church-platform-slm.netlify.app' $$;

create table public.login_phones (
  profile_id uuid primary key references public.profiles (id),
  phone      text not null unique check (phone ~ '^[1-9]\d{8,14}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid
);
create table public.login_attempts (
  id        bigint generated always as identity primary key,
  phone     text not null,
  failed_at timestamptz not null default now()
);
create index login_attempts_phone_idx on public.login_attempts (phone, failed_at desc);

-- A link that lets a person choose a new password. Only its hash is kept.
create table public.password_links (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  profile_id      uuid not null references public.profiles (id),
  token_hash      text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at      timestamptz not null default now() + interval '48 hours',
  used_at         timestamptz,
  created_by      uuid,
  created_at      timestamptz not null default now()
);
create index password_links_profile_idx on public.password_links (profile_id);
create index password_links_org_idx on public.password_links (organization_id);

do $$ declare t text; begin
  foreach t in array array['login_phones', 'login_attempts', 'password_links'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    -- Read and written by the functions below only.
    execute format('create policy %I on public.%I for select to authenticated using (false)', t || '_none', t);
  end loop;
end $$;
create trigger zz_stamp before insert or update on public.login_phones for each row execute function app.stamp();
create trigger password_links_lock_tenant before update on public.password_links for each row execute function app.lock_tenant_key();
create trigger audit after insert or update or delete on public.password_links for each row execute function app.audit('token_hash');

-- ---------------------------------------------------------------------------
-- Signing in
-- ---------------------------------------------------------------------------
-- Answers with the account's address only to someone who already gives the right
-- password. Unknown number, wrong password: the same answer. Eight wrong tries
-- on one number close it for fifteen minutes.
create function public.phone_login(p_phone text, p_password text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_phone text := app.login_phone(p_phone); v_email text; v_hash text;
begin
  if v_phone is null or coalesce(p_password, '') = '' or octet_length(p_password) > 200 then return jsonb_build_object('status', 'invalid'); end if;
  perform pg_advisory_xact_lock(hashtextextended('login:' || v_phone, 0));
  if (select count(*) from public.login_attempts a where a.phone = v_phone and a.failed_at > now() - interval '15 minutes') >= 8 then
    return jsonb_build_object('status', 'locked');
  end if;
  select u.email, u.encrypted_password into v_email, v_hash
  from public.login_phones l join auth.users u on u.id = l.profile_id where l.phone = v_phone;
  -- An unknown number costs the same time as a wrong password.
  if v_hash is null or v_hash !~ '^\$2[aby]\$' then
    v_email := null;
    v_hash := '$2a$10$abcdefghijklmnopqrstuuQbKLA9y0ZQlTQGQ5q2h1hWkE9mGZ3e2';
  end if;
  if extensions.crypt(p_password, v_hash) = v_hash and v_email is not null then
    delete from public.login_attempts where phone = v_phone;
    return jsonb_build_object('status', 'ok', 'email', v_email);
  end if;
  insert into public.login_attempts (phone) values (v_phone);
  delete from public.login_attempts where failed_at < now() - interval '1 day';
  return jsonb_build_object('status', 'invalid');
end $$;

-- ---------------------------------------------------------------------------
-- Which number opens which account
-- ---------------------------------------------------------------------------
-- A number already used by another account stays with that account.
create function app.claim_login_phone(p_profile uuid, p_phone text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_phone text := app.login_phone(p_phone);
begin
  if p_profile is null or v_phone is null or exists (select 1 from public.login_phones where phone = v_phone and profile_id <> p_profile) then return false; end if;
  insert into public.login_phones (profile_id, phone) values (p_profile, v_phone)
  on conflict (profile_id) do update set phone = excluded.phone where public.login_phones.phone <> excluded.phone;
  return true;
exception when unique_violation then return false;
end $$;

-- The number of the member record follows: on linking a record to an account,
-- and when a number that was the login number is corrected.
create function app.person_login_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.profile_id is null then return null; end if;
  if tg_op = 'INSERT' or old.profile_id is distinct from new.profile_id then
    if not exists (select 1 from public.login_phones where profile_id = new.profile_id) then perform app.claim_login_phone(new.profile_id, new.phone); end if;
  elsif new.phone is distinct from old.phone
        and (not exists (select 1 from public.login_phones where profile_id = new.profile_id)
             or exists (select 1 from public.login_phones where profile_id = new.profile_id and phone = app.login_phone(old.phone))) then
    perform app.claim_login_phone(new.profile_id, new.phone);
  end if;
  return null;
end $$;
create trigger person_login_phone after insert or update of profile_id, phone on public.persons for each row execute function app.person_login_phone();

-- Accounts already linked to a member record.
do $$ declare r record; begin
  for r in select profile_id, phone from public.persons where profile_id is not null and archived_at is null and app.login_phone(phone) is not null order by created_at loop
    if not exists (select 1 from public.login_phones where profile_id = r.profile_id) then perform app.claim_login_phone(r.profile_id, r.phone); end if;
  end loop;
end $$;

-- Who may help an account: someone who holds, at the same place, every right
-- the account holds (and access.manage), when the account belongs to no other
-- church and not to the platform. An administrator therefore cannot take over a
-- pastor's account and read what only the pastor may read.
create function app.can_help_login(p_profile uuid, p_organization_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active()
     and p_profile <> (select auth.uid())
     and p_organization_id = any (app.org_ids())
     and exists (select 1 from public.role_assignments ra where ra.profile_id = p_profile and ra.organization_id = p_organization_id and ra.revoked_at is null)
     and not exists (
       select 1 from public.role_assignments ra
       where ra.profile_id = p_profile and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now())
         and (ra.organization_id is distinct from p_organization_id
              or not app.has_permission('access.manage', ra.organization_id, ra.branch_id, ra.region_id)
              or exists (select 1 from public.role_permissions rp where rp.role_id = ra.role_id
                           and not app.has_permission(rp.permission_code, ra.organization_id, ra.branch_id, ra.region_id))))
$$;

create function public.set_login_phone(p_organization_id uuid, p_profile uuid, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_active() or p_profile is null or not (p_profile = (select auth.uid()) or app.can_help_login(p_profile, p_organization_id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_phone, '')), '') is null then
    if exists (select 1 from auth.users u where u.id = p_profile and app.is_internal_email(u.email)) then
      raise exception 'this account signs in with its number only' using errcode = '23514';
    end if;
    delete from public.login_phones where profile_id = p_profile;
    return;
  end if;
  if app.login_phone(p_phone) is null then raise exception 'not a telephone number' using errcode = '22023'; end if;
  if not app.claim_login_phone(p_profile, p_phone) then raise exception 'this number opens another account' using errcode = '23505'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- Invitations by telephone number
-- ---------------------------------------------------------------------------
alter table public.invitations add column phone text check (phone ~ '^[1-9]\d{8,14}$');
create function app.invitation_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.phone is null then
    if app.is_internal_email(new.email) then raise exception 'an internal address needs its number' using errcode = '23514'; end if;
    return new;
  end if;
  new.phone := app.login_phone(new.phone);
  if new.phone is null then raise exception 'not a telephone number' using errcode = '22023'; end if;
  if exists (select 1 from public.login_phones l where l.phone = new.phone) then raise exception 'this number opens an account already' using errcode = '23505'; end if;
  new.email := 'p' || replace(gen_random_uuid()::text, '-', '') || '@tel.church-platform-slm.netlify.app';
  return new;
end $$;
create trigger aa_phone before insert on public.invitations for each row execute function app.invitation_phone();

-- What the invitation page needs for someone without an e-mail address. The
-- link's secret is the proof; an ordinary invitation answers nothing.
create function public.invitation_phone(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('phone', i.phone, 'email', i.email)
  from public.invitations i
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    and i.status = 'pending' and i.expires_at > now() and i.phone is not null
$$;
create function app.invitation_accepted_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.phone is not null and new.status = 'accepted' and old.status = 'pending' then
    if not app.claim_login_phone(new.accepted_by, new.phone) then raise exception 'this number opens another account' using errcode = '23505'; end if;
  end if;
  return null;
end $$;
create trigger accepted_phone after update on public.invitations for each row execute function app.invitation_accepted_phone();

-- ---------------------------------------------------------------------------
-- A new password without e-mail
-- ---------------------------------------------------------------------------
create function public.create_password_link(p_organization_id uuid, p_profile uuid, p_token_hash text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.can_help_login(p_profile, p_organization_id) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.password_links set expires_at = now() where profile_id = p_profile and used_at is null and expires_at > now();
  insert into public.password_links (organization_id, profile_id, token_hash, created_by) values (p_organization_id, p_profile, p_token_hash, (select auth.uid()));
end $$;
-- For the server function that sets the password; never for logins.
create function public.password_link_account(p_token text, p_use boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.password_links;
begin
  select * into l from public.password_links where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and used_at is null and expires_at > now() for update;
  if not found then return null; end if;
  if p_use then update public.password_links set used_at = now() where id = l.id; end if;
  return (select jsonb_build_object('profile_id', l.profile_id, 'email', u.email) from auth.users u where u.id = l.profile_id);
end $$;

-- Comptes: the login number, no internal address, and whom the reader may help.
create function public.admin_logins(p_organization_id uuid) returns table (profile_id uuid, phone text, internal_email boolean, can_help boolean)
language sql stable security definer set search_path = '' as $$
  select pr.id, l.phone, app.is_internal_email(u.email), app.can_help_login(pr.id, p_organization_id)
  from public.profiles pr left join public.login_phones l on l.profile_id = pr.id left join auth.users u on u.id = pr.id
  where app.is_active() and p_organization_id = any (app.org_ids())
    and (pr.id = (select auth.uid()) or exists (select 1 from public.role_assignments ra where ra.organization_id = p_organization_id and ra.profile_id = pr.id and ra.revoked_at is null
           and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id)
           and app.has_permission('access.view', ra.organization_id, ra.branch_id, ra.region_id)))
$$;

revoke all on function app.login_phone(text), app.is_internal_email(text), app.claim_login_phone(uuid, text), app.person_login_phone(), app.can_help_login(uuid, uuid), app.invitation_phone(), app.invitation_accepted_phone() from public, anon, authenticated;
revoke all on function public.phone_login(text, text), public.set_login_phone(uuid, uuid, text), public.invitation_phone(text), public.create_password_link(uuid, uuid, text),
  public.password_link_account(text, boolean), public.admin_logins(uuid) from public, anon, authenticated;
grant execute on function public.phone_login(text, text), public.invitation_phone(text) to anon, authenticated;
grant execute on function public.set_login_phone(uuid, uuid, text), public.create_password_link(uuid, uuid, text), public.admin_logins(uuid) to authenticated;
grant execute on function public.password_link_account(text, boolean) to service_role;
