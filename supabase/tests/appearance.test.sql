-- CHURCH OS · Each church's look (colours, charts, corners, background, logo).

\echo
\echo == AP. Appearance
begin;
select tests.login('org1_admin');
select tests.affects('AP01 [+] the administrator saves the church''s colours and chart style',
  $q$ select public.save_appearance(tests.org('org1'), '{"primary":"#8E1B2C","accent":"#C9A24A","chart":["#1D3A5F","#8E1B2C","#C9A24A"],"chartStyle":"bold","corners":"medium","background":"glow","menu":"solid"}', 'data:image/png;base64,iVBORw0KGgo=', 'set') $q$, 1);
select tests.anon();
select tests.row_count('AP02 [+] anyone (the sign-in page too) reads the look',
  $q$ select 1 where public.app_appearance('org1') #>> '{settings,primary}' = '#8E1B2C' and public.app_appearance('org1') ->> 'logo' like 'data:image/png%' $q$, 1);
select tests.row_count('AP03 [-] … and another church keeps its own (none)',
  $q$ select 1 where public.app_appearance('org2') = '{}'::jsonb $q$, 1);
select tests.login('org1_admin');
select tests.rejects('AP04 [-] a colour must be #rrggbb',
  $q$ select public.save_appearance(tests.org('org1'), '{"primary":"red; background:url(x)"}') $q$, '23514');
select tests.rejects('AP05 [-] unknown settings are refused',
  $q$ select public.save_appearance(tests.org('org1'), '{"css":"body{}"}') $q$, '23514');
select tests.affects('AP06 [+] keeping the logo while changing colours',
  $q$ select public.save_appearance(tests.org('org1'), '{"primary":"#123456"}', null, 'keep') $q$, 1);
select tests.row_count('AP07 [+] … the logo is still there',
  $q$ select 1 from public.org_appearance where organization_id = tests.org('org1') and logo is not null and settings ->> 'primary' = '#123456' $q$, 1);
select tests.affects('AP10 [+] a ready-made look with a soft menu is saved',
  $q$ select public.save_appearance(tests.org('org1'), '{"look":"minuit","menu":"soft","primary":"#C92745"}') $q$, 1);
select tests.rejects('AP11 [-] an unknown look is refused',
  $q$ select public.save_appearance(tests.org('org1'), '{"look":"neon"}') $q$, '23514');
select tests.login('member1');
select tests.rejects('AP08 [-] a member cannot change the look',
  $q$ select public.save_appearance(tests.org('org1'), '{}') $q$);
select tests.login('org2_admin');
select tests.rejects('AP09 [-] another church cannot change it',
  $q$ select public.save_appearance(tests.org('org1'), '{}') $q$);
rollback;
