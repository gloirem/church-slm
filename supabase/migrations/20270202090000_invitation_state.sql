-- An invitation link opened a second time: say so and offer to sign in, instead
-- of creating an account that belongs to nobody. The link's secret is the proof;
-- the answer names no address, only the last three digits of the number.
create function public.invitation_state(p_token text, p_email text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') as hash),
       x as (
    select case when i.status = 'accepted' then 'used' when i.status = 'pending' and i.expires_at > now() then 'open' else 'expired' end as state,
           lower(i.email) as email, i.phone, i.accepted_by is not null and i.accepted_by = (select auth.uid()) as mine
    from public.invitations i, t where i.token_hash = t.hash
    union all
    select case when s.invite_expires_at > now() then 'open' else 'expired' end, lower(s.invite_email), s.invite_phone, false from public.academy_students s, t where s.invite_token_hash = t.hash
    union all
    select case when n.invite_expires_at > now() then 'open' else 'expired' end, lower(n.invite_email), null, false from public.academy_instructors n, t where n.invite_token_hash = t.hash)
  select coalesce((select jsonb_build_object('state', x.state, 'mine', x.mine, 'phone_end', case when x.state = 'used' then right(x.phone, 3) end,
                                             'email_ok', p_email is null or x.email = lower(btrim(p_email))) from x limit 1),
                  -- An Academy link forgets its secret once used: same answer as a link that never existed.
                  jsonb_build_object('state', 'unknown', 'mine', false, 'phone_end', null, 'email_ok', false))
$$;
revoke all on function public.invitation_state(text, text) from public;
grant execute on function public.invitation_state(text, text) to anon, authenticated;
