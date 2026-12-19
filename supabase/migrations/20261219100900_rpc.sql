-- Phase 1 foundation · 10 · the two public RPCs.

-- ---------------------------------------------------------------------------
-- Tenant resolution for visitors who are not signed in (login page, public
-- site): slug → the minimum needed to brand the page and start sign-in.
--
-- Why an RPC and not a view:
--   * a view would let anyone list every church on the platform; this function
--     answers only for a slug the caller already knows (no enumeration);
--   * a plain view runs with its owner's rights and silently bypasses RLS,
--     while a security_invoker view would need an anon policy on the base table,
--     and RLS cannot hide columns — one careless grant would expose them all;
--   * the returned column list is fixed here, in one reviewed place.
-- Suspended organizations do not resolve.
-- ---------------------------------------------------------------------------
create function public.resolve_organization(p_slug text)
returns table (id uuid, slug text, name text, default_locale text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.slug, o.name, o.default_locale
  from public.organizations o
  where o.slug = lower(btrim(p_slug)) and o.status = 'active'
$$;
grant execute on function public.resolve_organization(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Redeem an invitation. This is the one place where a login receives a role
-- without an administrator being the caller, hence SECURITY DEFINER and the
-- checks below: signed in, active, e-mail confirmed and equal to the invited
-- address (read from auth.users, not from the possibly stale JWT), invitation
-- pending and not expired. The invariant trigger on role_assignments still runs.
-- Known limit: the inviter's own rights are checked when the invitation is
-- created, not again here — hence the short default expiry (7 days) and the
-- ability to revoke.
-- ---------------------------------------------------------------------------
create function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := (select auth.uid());
  v_email text;
  v_inv   public.invitations;
  v_id    uuid;
begin
  if v_uid is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;

  select lower(u.email) into v_email
  from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;

  select * into v_inv
  from public.invitations i
  where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
    and i.status = 'pending' and i.expires_at > now()
  for update;

  -- One message for every failure, so the function is not an oracle for tokens.
  if v_inv.id is null or v_email is null or v_inv.email <> v_email then
    raise exception 'invitation is invalid, expired or addressed to another account' using errcode = '42501';
  end if;

  insert into public.role_assignments
    (organization_id, profile_id, role_id, scope_type, region_id, branch_id, granted_by)
  values
    (v_inv.organization_id, v_uid, v_inv.role_id, v_inv.scope_type, v_inv.region_id, v_inv.branch_id, v_inv.invited_by)
  returning id into v_id;

  if v_inv.person_id is not null then
    update public.persons set profile_id = v_uid
    where id = v_inv.person_id and profile_id is null;
  end if;

  update public.invitations
  set status = 'accepted', accepted_by = v_uid, accepted_at = now()
  where id = v_inv.id;

  return v_id;
end $$;
grant execute on function public.accept_invitation(text) to authenticated;
