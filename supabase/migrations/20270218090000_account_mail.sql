-- The link asked for in "Créer mon compte" or "Mot de passe oublié" leaves by
-- itself, by e-mail (owner, 30 Dec 2026: "can the link be sent automatically?",
-- "yes start with email"). It goes to the address on the record, or to the
-- account's own address, never to one typed on the page. When that is not safe
-- or not possible, the request stays with the church office as before.

-- A waiting invitation holds a secret link: nobody reads it in the queue.
drop policy comm_deliveries_select on public.comm_deliveries;
create policy comm_deliveries_select on public.comm_deliveries for select to authenticated
  using (kind <> 'invitation'
         and (organization_id = any ((select app.comm_view_org_ids())::uuid[])
              or exists (select 1 from public.comm_messages m where m.id = message_id and m.created_by = (select auth.uid()))));

-- The link of an invitation is shown as a button, and forgotten once the e-mail has left.
do $$
declare v text; w text;
begin
  v := pg_get_functiondef('app.comm_collect()'::regprocedure);
  w := replace(v, 'body = case when kind = ''invitation'' then null else body end', 'body = case when kind = ''invitation'' then null else body end, link = case when kind = ''invitation'' then null else link end');
  if w = v then raise exception 'comm_collect has changed'; end if;
  execute w;
  v := pg_get_functiondef('app.comm_dispatch()'::regprocedure);
  w := replace(v, 'case when v_link is not null then ''<p><a href="''',
    'case when v_link is not null and d.kind = ''invitation'' then ''<p style="margin:24px 0"><a href="'' || app.comm_html(v_link) || ''" style="background:#a51c35;color:#ffffff;padding:13px 26px;border-radius:8px;text-decoration:none;font-weight:bold">Ouvrir mon lien / Open my link</a></p>'' when v_link is not null then ''<p><a href="''');
  if w = v then raise exception 'comm_dispatch has changed'; end if;
  execute w;
end $$;

alter table public.account_requests add column link_channel text check (link_channel in ('email', 'office'));

create function app.new_link_token() returns text
language sql volatile set search_path = '' as $$ select translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_') $$;

-- Sends the person their link by e-mail; false when the office has to do it.
--   * No account yet: an invitation, to the address on the record, when nobody else
--     in the church has the same one and it was not changed in the last seven days
--     (somebody who may edit records must not be able to open an account for them).
--   * An account with its own address: a new-password link to that address.
--   * An account opened with a telephone: the same rules as without an account,
--     and only when the account has no right in the workspace.
create function app.account_mail(p_org uuid, p_person uuid, p_profile uuid default null) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare s public.comm_settings; p public.persons; v_own text; v_to text; v_token text := app.new_link_token(); v_hash text; v_church text; v_new boolean; v_role uuid; v_path text;
begin
  select * into s from public.comm_settings where organization_id = p_org;
  select * into p from public.persons where id = p_person and organization_id = p_org and archived_at is null;
  -- `p_profile`: an account of this church without a member record.
  if p.id is null and p_profile is not null and exists (select 1 from public.role_assignments ra where ra.profile_id = p_profile and ra.organization_id = p_org and ra.revoked_at is null) then
    p.id := p_profile; p.profile_id := p_profile;
  end if;
  if p.id is null or not coalesce(s.email_enabled, false) or app.comm_provider_key() is null then return false; end if;
  v_new := p.profile_id is null;
  if not v_new then
    select nullif(lower(u.email), '') into v_own from auth.users u join public.profiles pr on pr.id = u.id
    where u.id = p.profile_id and u.email_confirmed_at is not null and not app.is_internal_email(u.email);
  end if;
  v_to := coalesce(v_own, nullif(lower(btrim(p.email)), ''));
  if v_to is null or v_to !~ '^[^@[:space:]<>"]+@[^@[:space:]<>"]+\.[^@[:space:]<>"]+$' then return false; end if;
  if v_own is null and (
       exists (select 1 from public.persons o where o.organization_id = p_org and o.id <> p.id and o.archived_at is null and lower(btrim(o.email)) = v_to)
    or exists (select 1 from public.audit_logs a where a.table_name = 'persons' and a.row_id = p.id and a.action = 'UPDATE' and a.changed_columns && array['email', 'phone'] and a.occurred_at > now() - interval '7 days')
    or (not v_new and exists (select 1 from public.role_assignments ra join public.role_permissions rp on rp.role_id = ra.role_id where ra.profile_id = p.profile_id and ra.revoked_at is null))
  ) then return false; end if;
  -- Three links an hour for one person; the day's allowance is kept for the queue.
  if (select count(*) from public.login_attempts a where a.phone = 'account-mail:' || p.id and a.failed_at > now() - interval '1 hour') >= 3
     or (select count(*) from public.comm_deliveries d where d.channel = 'email' and (d.status in ('queued', 'sending') or d.sent_at >= date_trunc('day', now()))) >= least(app.comm_platform_daily_cap(), s.daily_email_cap) then
    return false;
  end if;
  insert into public.login_attempts (phone) values ('account-mail:' || p.id);

  v_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');
  select name into v_church from public.organizations where id = p_org;
  if v_new then
    if app.login_phone(p.phone) is null or exists (select 1 from public.login_phones l where l.phone = app.login_phone(p.phone)) then return false; end if;
    select id into v_role from public.roles where code = 'member' and organization_id is null and archived_at is null;
    update public.invitations set status = 'revoked' where organization_id = p_org and person_id = p.id and status = 'pending';
    insert into public.invitations (organization_id, email, phone, role_id, scope_type, person_id, token_hash) values (p_org, 'phone@pending', p.phone, v_role, 'organization', p.id, v_hash);
    v_path := '/invitation/';
  else
    update public.password_links set expires_at = now() where profile_id = p.profile_id and used_at is null and expires_at > now();
    insert into public.password_links (organization_id, profile_id, token_hash) values (p_org, p.profile_id, v_hash);
    v_path := '/reset-password/';
  end if;
  perform app.comm_flow(true);
  insert into public.comm_deliveries (organization_id, kind, channel, to_email, recipient_name, subject, body, link)
  values (p_org, 'invitation', 'email', v_to, nullif(concat_ws(' ', p.first_name, p.last_name), ''),
    case when v_new then 'Votre compte · ' else 'Nouveau mot de passe · ' end || v_church,
    'Bonjour' || coalesce(' ' || p.first_name, '') || ',' || chr(10) || chr(10)
    || case when v_new then 'Voici votre lien personnel pour ouvrir votre compte. Vous y choisissez votre mot de passe. Il est valable 7 jours et ne sert qu''une fois.'
            else 'Voici votre lien personnel pour choisir un nouveau mot de passe. Il est valable 48 heures et ne sert qu''une fois.' end
    || chr(10) || 'Ne le partagez pas. Si vous n''avez rien demandé, ne faites rien.' || chr(10) || chr(10)
    || case when v_new then 'Here is your personal link to open your account and choose your password. It works once, for 7 days.'
            else 'Here is your personal link to choose a new password. It works once, for 48 hours.' end
    || chr(10) || 'Please do not share it. If you did not ask for it, do nothing.',
    s.site_url || '/' || case when p.preferred_locale = 'en' then 'en' else 'fr' end || v_path || v_token);
  perform app.comm_flow(false);
  return true;
end $$;

-- "Mot de passe oublié" with an e-mail address. Same answer for everybody;
-- 'off' only says that the church does not send e-mail yet.
create function public.request_password_mail(p_organization_slug text, p_email text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare v_org uuid; v_email text := lower(btrim(coalesce(p_email, ''))); v_person uuid; v_profile uuid; v_ip text := coalesce(host(app.request_ip()), '-');
begin
  select id into v_org from public.organizations where slug = lower(btrim(coalesce(p_organization_slug, ''))) and status = 'active';
  if v_org is null or char_length(v_email) > 200 or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'invalid' using errcode = '22023'; end if;
  if app.comm_provider_key() is null or not exists (select 1 from public.comm_settings s where s.organization_id = v_org and s.email_enabled) then return 'off'; end if;
  if (select count(*) from public.login_attempts a where a.phone = 'mail-ip:' || v_ip and a.failed_at > now() - interval '1 hour') >= 60 then raise exception 'too_many' using errcode = '54000'; end if;
  insert into public.login_attempts (phone) values ('mail-ip:' || v_ip);
  -- The account with this address, else the one record with it.
  select u.id into v_profile from auth.users u where lower(u.email) = v_email;
  if v_profile is not null then
    select p.id into v_person from public.persons p where p.organization_id = v_org and p.archived_at is null and p.profile_id = v_profile limit 1;
    perform app.account_mail(v_org, v_person, v_profile);
  else
    select case when count(*) = 1 then min(p.id::text)::uuid end into v_person from public.persons p where p.organization_id = v_org and p.archived_at is null and lower(btrim(p.email)) = v_email;
    if v_person is not null then perform app.account_mail(v_org, v_person); end if;
  end if;
  return 'sent';
end $$;

revoke all on function app.new_link_token(), app.account_mail(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.request_password_mail(text, text) from public, anon, authenticated;
grant execute on function public.request_password_mail(text, text) to anon, authenticated;

-- The request tries the e-mail at once; the office's list says how the link left.
do $$
declare v text; w text;
begin
  v := pg_get_functiondef('public.request_account(text, jsonb)'::regprocedure);
  w := replace(v, 'insert into public.account_requests (organization_id, branch_id, first_name, last_name, phone) values (v_org, v_branch, v_first, v_last, v_phone);',
    'insert into public.account_requests (organization_id, branch_id, first_name, last_name, phone, link_sent_at, link_channel)
  select v_org, v_branch, v_first, v_last, v_phone, case when x.sent then now() end, case when x.sent then ''email'' end
  from (select case when v_person is null then false else app.account_mail(v_org, v_person) end as sent) x;');
  if w = v then raise exception 'request_account has changed'; end if;
  execute w;
  v := pg_get_functiondef('public.account_requests_waiting(uuid)'::regprocedure);
  w := replace(v, '''link_sent_at'', w.link_sent_at,', '''link_sent_at'', w.link_sent_at, ''link_channel'', w.link_channel,');
  if w = v then raise exception 'account_requests_waiting has changed'; end if;
  execute w;
  v := pg_get_functiondef('public.mark_account_request(uuid, boolean)'::regprocedure);
  w := replace(v, 'set link_sent_at = now() where', 'set link_sent_at = now(), link_channel = ''office'' where');
  if w = v then raise exception 'mark_account_request has changed'; end if;
  execute w;
end $$;
