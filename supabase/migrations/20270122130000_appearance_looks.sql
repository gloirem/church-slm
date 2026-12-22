-- CHURCH OS · Ready-made looks in Administration → Apparence. A saved look may
-- now name one of them ('look'), and the open page in the menu may be 'soft'.
create or replace function app.valid_appearance(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) e
       where e.key not in ('look', 'primary', 'accent', 'heroFrom', 'heroTo', 'menu', 'chart', 'chartStyle', 'corners', 'background')
          or (e.key in ('primary', 'accent', 'heroFrom', 'heroTo') and not (jsonb_typeof(e.value) = 'string' and e.value #>> '{}' ~ '^#[0-9a-fA-F]{6}$'))
          or (e.key = 'look' and not (e.value #>> '{}' in ('ivoire', 'minuit', 'pastel', 'classic')))
          or (e.key = 'menu' and not (e.value #>> '{}' in ('gradient', 'solid', 'soft')))
          or (e.key = 'chartStyle' and not (e.value #>> '{}' in ('soft', 'bold', 'minimal')))
          or (e.key = 'corners' and not (e.value #>> '{}' in ('soft', 'medium', 'sharp')))
          or (e.key = 'background' and not (e.value #>> '{}' in ('glow', 'plain', 'pattern')))
          or (e.key = 'chart' and not (jsonb_typeof(e.value) = 'array' and jsonb_array_length(e.value) between 1 and 5
                                        and not exists (select 1 from jsonb_array_elements(e.value) c
                                                         where not (jsonb_typeof(c) = 'string' and c #>> '{}' ~ '^#[0-9a-fA-F]{6}$')))))
$$;
