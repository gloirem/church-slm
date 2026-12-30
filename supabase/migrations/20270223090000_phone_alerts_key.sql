-- The live database refuses an update without a condition.
-- The first time, the function makes its own pair of keys; then, phones that no longer exist.
create or replace function public.push_report(p_token text, p jsonb) returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_token is null or p_token is distinct from app.push_secret('push_hook_token') then raise exception 'not allowed' using errcode = '42501'; end if;
  if p ? 'public_key' and (select public_key from app.push_config) is null then
    execute 'select vault.create_secret($1, $2)' using p ->> 'private_key', 'push_private_key'::text;
    update app.push_config set public_key = p ->> 'public_key' where id;
  end if;
  delete from public.push_devices where id in (select value::uuid from jsonb_array_elements_text(coalesce(p -> 'gone', '[]')));
  -- Not delivered: tried again at the next minute, within the hour.
  update public.pastor_call_reminders set notified_at = null where id in (select value::uuid from jsonb_array_elements_text(coalesce(p -> 'failed', '[]')));
end $$;
