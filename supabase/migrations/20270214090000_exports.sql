-- Files taken out of the app: the finance report, the activities report and the safety copy.
-- Each one leaves a line in the access history: who, when, what.

create function public.log_export(p_organization_id uuid, p_what text, p_detail jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_rights text[];
begin
  if (select auth.uid()) is null or not app.is_active() then raise exception 'sign-in required' using errcode = '42501'; end if;
  v_rights := case p_what
    when 'finance_report' then array['finance.view']
    when 'activities_report' then array['events.view', 'events.manage', 'events.approve']
    when 'backup' then array['settings.view', 'settings.manage', 'organization.edit'] end;
  if v_rights is null then raise exception 'unknown file' using errcode = '22023'; end if;
  if not exists (select 1 from unnest(v_rights) r, public.branches b where b.organization_id = p_organization_id and b.id = any (app.branch_ids(r))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_detail, '{}')) <> 'object' or length(p_detail::text) > 2000 then raise exception 'invalid detail' using errcode = '22023'; end if;
  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (p_organization_id, (select auth.uid()), 'export', coalesce(p_detail, '{}') || jsonb_build_object('what', p_what));
end $$;

-- When the last safety copy was taken, for those who may take one.
create function public.last_backup(p_organization_id uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(l.occurred_at) from public.access_logs l
   where l.organization_id = p_organization_id and l.event = 'export' and l.detail ->> 'what' = 'backup'
     and exists (select 1 from unnest(array['settings.view', 'settings.manage', 'organization.edit']) r, public.branches b
                 where b.organization_id = p_organization_id and b.id = any (app.branch_ids(r)))
$$;

do $$ declare f text; begin
  foreach f in array array['log_export(uuid, text, jsonb)', 'last_backup(uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
