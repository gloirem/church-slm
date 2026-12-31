-- CHURCH OS · Avenue, number and landmark, as on the church's own member form
-- (owner, 31 Dec 2026: "use the form on this link and update the one in the app and on the website").
--
-- For every church that already keeps the neighbourhood and the marital status.
-- No person is changed: `persons.address` keeps the whole address, written from
-- these answers when the form is saved.

insert into public.person_field_definitions (organization_id, key, label, sort_order)
select o.organization_id, f.key, f.label, f.sort_order
  from (select organization_id from public.person_field_definitions
         where key in ('quartier', 'etat_civil') and archived_at is null
         group by organization_id having count(distinct key) = 2) o
 cross join (values
   ('avenue',    '{"fr":"Avenue","en":"Avenue"}'::jsonb, 510),
   ('numero',    '{"fr":"Numéro","en":"Number"}'::jsonb, 510),
   ('reference', '{"fr":"Référence","en":"Landmark"}'::jsonb, 510)) f (key, label, sort_order)
 where not exists (select 1 from public.person_field_definitions d where d.organization_id = o.organization_id and d.key = f.key);
