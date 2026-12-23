-- app.grantable_roles must answer exactly like app.can_grant, whoever asks.
begin;
create function tests.grant_gaps(p_org uuid) returns table (role_code text) language sql stable security definer set search_path = '' as $$
  select r.code from public.roles r left join app.grantable_roles(p_org) g on g.role_id = r.id
  where r.max_scope <> 'platform' and (
    coalesce(g.church_wide, false) is distinct from app.can_grant(r.id, p_org, 'organization', null, null)
    or exists (select 1 from public.branches b where b.organization_id = p_org
               and coalesce(b.id = any (g.branches), false) is distinct from app.can_grant(r.id, p_org, 'branch', null, b.id)))
$$;
grant execute on function tests.grant_gaps(uuid) to public;
select tests.login('org1_admin');
select tests.row_count('GR01 [+] org1_admin, org1: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org1')) $q$, 0);
select tests.row_count('GR02 [+] org1_admin, org2: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org2')) $q$, 0);
select tests.login('delegate');
select tests.row_count('GR03 [+] delegate, org1: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org1')) $q$, 0);
select tests.row_count('GR04 [+] delegate, org2: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org2')) $q$, 0);
select tests.login('capped');
select tests.row_count('GR05 [+] capped, org1: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org1')) $q$, 0);
select tests.row_count('GR06 [+] capped, org2: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org2')) $q$, 0);
select tests.login('member1');
select tests.row_count('GR07 [+] member1, org1: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org1')) $q$, 0);
select tests.row_count('GR08 [+] member1, org2: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org2')) $q$, 0);
select tests.login('outsider');
select tests.row_count('GR09 [+] outsider, org1: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org1')) $q$, 0);
select tests.row_count('GR10 [+] outsider, org2: same answer as can_grant for every role and place', $q$ select 1 from tests.grant_gaps(tests.org('org2')) $q$, 0);
select tests.login('org1_admin');
select tests.row_count('GR11 [+] the administrator is offered roles', $q$ select 1 where jsonb_array_length(public.gov_grantable_roles(tests.org('org1'))) > 5 $q$, 1);
select tests.login('member1');
select tests.row_count('GR12 [-] a member is offered none', $q$ select 1 where jsonb_array_length(public.gov_grantable_roles(tests.org('org1'))) = 0 $q$, 1);
rollback;
