-- CHURCH OS · Personal space after sign-in (as SLM App 7.5's accounts): who
-- the signed-in person is in this church, the roles they hold and the
-- departments they serve in. Used for the greeting and to show only the menu
-- entries their roles open. Reads the caller's own rows only.

create or replace function public.my_workspace(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); o uuid := p_organization_id;
begin
  if me is null or not app.is_active() or not (o = any (app.org_ids())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'person', (select jsonb_build_object('id', p.id, 'first_name', p.first_name, 'last_name', p.last_name, 'branch_name', b.name)
               from public.persons p left join public.branches b on b.id = p.primary_branch_id
               where p.profile_id = me and p.organization_id = o and p.archived_at is null limit 1),
    'display_name', (select nullif(btrim(pr.display_name), '') from public.profiles pr where pr.id = me),
    'roles', (select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'name', r.name, 'scope_type', ra.scope_type, 'branch_name', b.name)
                                         order by r.code), '[]'::jsonb)
              from public.role_assignments ra join public.roles r on r.id = ra.role_id and r.archived_at is null
              left join public.branches b on b.id = ra.branch_id
              where ra.profile_id = me and ra.organization_id = o and ra.revoked_at is null
                and ra.valid_from <= now() and (ra.valid_to is null or ra.valid_to > now()) and r.code <> 'member'),
    'ministries', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'role', mm.role) order by m.name), '[]'::jsonb)
                   from public.ministry_members mm join public.ministries m on m.id = mm.ministry_id and m.status = 'active'
                   where mm.left_on is null and mm.organization_id = o and mm.person_id = any (app.my_person_ids()))
  );
end $$;
revoke all on function public.my_workspace(uuid) from public, anon;
grant execute on function public.my_workspace(uuid) to authenticated;
