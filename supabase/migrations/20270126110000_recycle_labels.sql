-- Some titles are kept in two languages ({"fr": …, "en": …}), events for one:
-- the recycle bin names the record in either form.
create function app.plain_label(p_value jsonb) returns text
language sql immutable set search_path = '' as $$
  select left(coalesce(nullif(btrim(case jsonb_typeof(p_value) when 'object' then coalesce(p_value ->> 'fr', p_value ->> 'en') else p_value #>> '{}' end), ''), '—'), 200)
$$;
revoke all on function app.plain_label(jsonb) from public, anon, authenticated;

create or replace function app.recycle_row(p_organization_id uuid, p_kind text, p_id uuid, out k_tbl text, out k_owned text[], out k_detach text[], out r jsonb, out label text)
language plpgsql stable security definer set search_path = '' as $$
declare k record;
begin
  select * into k from app.recycle_kinds() x where x.kind = p_kind;
  if not found then raise exception 'unknown kind' using errcode = '22023'; end if;
  execute format('select to_jsonb(r), app.plain_label(to_jsonb(%s)) from public.%I r where r.id = $1 and r.organization_id = $2', k.label, k.tbl) into r, label using p_id, p_organization_id;
  if r is null or not app.recycle_allowed(k.permission, k.branch_column, r) then raise exception 'not allowed' using errcode = '42501'; end if;
  k_tbl := k.tbl; k_owned := k.owned; k_detach := k.detach;
end $$;
