-- Seed 02 · pilot organization: Salt and Light Ministries (SLM). Idempotent.
--
-- PLACEHOLDER VALUES ONLY. Nothing here is a confirmed fact about the church
-- beyond its name: slug, locale, timezone, currency, plan and branch code are
-- working values for the owner to confirm, and no address, phone number,
-- service time or person is seeded. No user is created either — the first
-- Organization Administrator is invited by a platform administrator (see README).

insert into public.organizations (name, slug, default_locale, timezone, base_currency)
values ('Salt and Light Ministries', 'slm', 'fr', 'Africa/Lubumbashi', 'USD')
on conflict (slug) do nothing;

-- Exactly one branch: the headquarters.
insert into public.branches (organization_id, name, code, is_headquarters)
select o.id, 'Headquarters (placeholder)', 'HQ', true
from public.organizations o
where o.slug = 'slm'
on conflict (organization_id, code) do nothing;

-- Pilot runs as an open-ended trial of the widest PROPOSED plan so that no
-- module is hidden while the product is being shaped. To be confirmed.
insert into public.organization_subscriptions (organization_id, plan_id, status)
select o.id, p.id, 'trialing'
from public.organizations o, public.plans p
where o.slug = 'slm' and p.code = 'network'
  and not exists (select 1 from public.organization_subscriptions s
                  where s.organization_id = o.id and s.status in ('trialing', 'active'));

-- Phase 2: the public profile row exists so the admin screen has something to
-- edit and the public site something to read. EMPTY on purpose: no headline,
-- pastor name, address, phone, colour or logo is invented here — the church
-- fills them in at /app/website/profile.
insert into public.organization_public_profiles (organization_id)
select o.id from public.organizations o where o.slug = 'slm'
on conflict (organization_id) do nothing;

-- Phase 3: member numbers. OWNER RULING (19 Dec 2026): SLM's numbers carry the
-- prefix SLM (SLM-00001, SLM-00002, …).
insert into public.settings (organization_id, branch_id, key, value)
select o.id, null, 'membership.number_prefix', '"SLM-"'::jsonb
from public.organizations o
where o.slug = 'slm'
on conflict (organization_id, branch_id, key) do nothing;
