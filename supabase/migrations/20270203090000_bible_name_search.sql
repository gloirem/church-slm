-- Bible app: the reader's name appears while they type it.
--
-- The page is public, so the list says no more than the reader already typed:
-- first name, the typed beginning of the surname, initials for the rest. Adult
-- members only, five lines at most, no number, no address. The full record
-- answers only once the telephone number matches (bible_confirm).

create function app.bible_label(p public.persons, p_tokens text[]) returns text
language sql immutable set search_path = '' as $$
  select btrim(p.first_name || ' ' || coalesce((
    select string_agg(case when app.plain_name(w) = any (p_tokens) then w
                           when t.token is not null then left(w, char_length(t.token)) || '…'
                           else left(w, 1) || '.' end, ' ' order by n)
    from (select upper(btrim(p.last_name)) || ' ' || coalesce(upper(btrim(p.other_names)), '') as rest) r,
         regexp_split_to_table(btrim(r.rest), '\s+') with ordinality x(w, n)
    left join lateral (select k as token from unnest(p_tokens) k where char_length(k) >= 2 and starts_with(app.plain_name(w), k) order by char_length(k) desc limit 1) t on true
    where w <> ''), ''))
$$;

create function public.bible_names(p_church text, p_texte text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_org uuid; v_ip text := coalesce(host(app.request_ip()), '-'); v_tokens text[] := app.name_words(left(p_texte, 80)); v_out jsonb;
begin
  select id into v_org from public.organizations where slug = p_church and status = 'active';
  if v_org is null or not exists (select 1 from unnest(v_tokens) k where char_length(k) >= 3) then return jsonb_build_object('statut', 'ok', 'noms', '[]'::jsonb); end if;
  if (select count(*) from public.login_attempts a where a.phone = 'bible-nom:' || v_ip and a.failed_at > now() - interval '1 hour') >= 600 then return jsonb_build_object('statut', 'plus_tard', 'noms', '[]'::jsonb); end if;
  insert into public.login_attempts (phone) values ('bible-nom:' || v_ip);
  delete from public.login_attempts where failed_at < now() - interval '1 day';
  -- Every word typed must begin a word of the name. People whose line reads the same share one line.
  select coalesce(jsonb_agg(jsonb_build_object('nom', y.label, 'fiches', y.ids) order by y.label), '[]'::jsonb) into v_out from (
    select x.label, jsonb_agg(x.id) as ids from (
      select p.id, app.bible_label(p, v_tokens) as label from public.persons p
      join public.members m on m.person_id = p.id and m.archived_at is null and m.status in ('candidate', 'active', 'inactive')
      where p.organization_id = v_org and p.archived_at is null and p.person_type = 'member' and (p.date_of_birth is null or p.date_of_birth <= current_date - interval '18 years')
        and not exists (select 1 from unnest(v_tokens) k where not exists (
              select 1 from unnest(app.name_words(concat_ws(' ', p.first_name, p.last_name, p.other_names))) w where starts_with(w, k)))) x
    group by x.label order by x.label limit 5) y;
  return jsonb_build_object('statut', 'ok', 'noms', v_out);
end $$;

-- The line touched, plus the telephone number of the record: only then the full name.
create function public.bible_confirm(p_church text, p_fiches uuid[], p_telephone text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_org uuid; v_phone text := app.login_phone(p_telephone); v_person uuid; v_ip text := coalesce(host(app.request_ip()), '-');
begin
  select id into v_org from public.organizations where slug = p_church and status = 'active';
  if v_org is null or v_phone is null or coalesce(cardinality(p_fiches), 0) not between 1 and 20 then return jsonb_build_object('statut', 'inconnu'); end if;
  if (select count(*) from public.login_attempts a where a.phone = 'bible:' || v_phone and a.failed_at > now() - interval '15 minutes') >= 8
     or (select count(*) from public.login_attempts a where a.phone = 'bible-ip:' || v_ip and a.failed_at > now() - interval '1 hour') >= 100 then
    return jsonb_build_object('statut', 'plus_tard');
  end if;
  select case when count(*) = 1 then min(p.id::text)::uuid end into v_person from public.persons p
  where p.id = any (p_fiches) and p.organization_id = v_org and p.archived_at is null and p.person_type = 'member' and app.login_phone(p.phone) = v_phone;
  if v_person is null then
    insert into public.login_attempts (phone) values ('bible:' || v_phone), ('bible-ip:' || v_ip);
    return jsonb_build_object('statut', 'inconnu');
  end if;
  return jsonb_build_object('statut', 'trouve', 'membre', app.bible_identity(v_person));
end $$;

revoke all on function app.bible_label(public.persons, text[]) from public, anon, authenticated;
revoke all on function public.bible_names(text, text), public.bible_confirm(text, uuid[], text) from public;
grant execute on function public.bible_names(text, text), public.bible_confirm(text, uuid[], text) to anon, authenticated;
