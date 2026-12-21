-- DEMO ONLY. Invented wedding dates and baptisms for the demo church
-- (organisation slug 'demo'), so that every kind of celebration shows.
-- Touches nothing else; does nothing if the demo already has wedding dates.
do $$
declare
  v_org uuid;
  v_today date;
  r record;
  i int := 0;
begin
  select id, (now() at time zone timezone)::date into v_org, v_today from public.organizations where slug = 'demo';
  if v_org is null then return; end if;
  if exists (select 1 from public.persons where organization_id = v_org and married_on is not null) then return; end if;

  for r in
    select p.id, p.primary_branch_id
    from public.persons p join public.members m on m.person_id = p.id
    where p.organization_id = v_org and p.date_of_birth < v_today - interval '25 years'
    order by p.last_name, p.first_name
    limit 16
  loop
    i := i + 1;
    if i <= 8 then
      update public.persons
         set married_on = (v_today + (i * 4 - 3) - make_interval(years => 3 + i * 2))::date
       where id = r.id;
    else
      insert into public.baptisms (organization_id, branch_id, person_id, baptized_on, place)
      values (v_org, r.primary_branch_id, r.id, (v_today + ((i - 8) * 5 - 2) - make_interval(years => i - 7))::date, 'Rivière (démo)');
    end if;
  end loop;
end $$;
