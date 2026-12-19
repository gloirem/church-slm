-- Phase 2 website and CMS · 04 · the two functions the app calls.
-- Parameter names are the ones in docs/phase-2-contract.md (the Data API passes
-- arguments by name), which is why they carry no p_ prefix here.

-- ---------------------------------------------------------------------------
-- submit_contact_inquiry — the public contact / "plan a visit" form.
--
-- The only way a row enters contact_inquiries, and the only write a visitor who
-- is not signed in can cause. SECURITY DEFINER because anon holds no INSERT
-- privilege on any table. Everything is validated here; the table constraints
-- repeat the bounds.
--   * organization resolved by slug; unknown, suspended, or without the website
--     module → one and the same error (no oracle);
--   * consent must be true — nothing is stored without it;
--   * name required; e-mail or phone required; message required for `contact`;
--   * no control characters in single-line fields (they end up in e-mail
--     notifications: header injection);
--   * abuse guard: at most 20 inquiries per organization per minute and 3 per
--     sender (e-mail or phone) per organization per 10 minutes. This only stops
--     a flood from filling the table. REAL rate limiting (per IP, CAPTCHA, bot
--     scoring) belongs at the edge — CDN / gateway / server action — because
--     the database cannot see who is calling.
-- Returns nothing: no id, no echo of what was stored.
--
-- Error codes for the caller:
--   22023  validation; the message is a stable key: consent_required,
--          unknown_organization, invalid_kind, invalid_name, invalid_email,
--          invalid_phone, contact_required, invalid_message, invalid_locale
--   PT429  too_many_requests (PostgREST turns SQLSTATE PTxyz into HTTP xyz —
--          verify against current Supabase docs)
-- ---------------------------------------------------------------------------
create function public.submit_contact_inquiry(
  org_slug text,
  kind     text,
  name     text,
  email    text    default null,
  phone    text    default null,
  message  text    default null,
  locale   text    default null,
  consent  boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  v_org     uuid;
  v_kind    text := lower(btrim(coalesce(kind, '')));
  v_name    text := nullif(btrim(regexp_replace(coalesce(name, ''), '[[:space:]]+', ' ', 'g')), '');
  v_email   text := nullif(lower(btrim(coalesce(email, ''))), '');
  v_phone   text := nullif(btrim(coalesce(phone, '')), '');
  v_message text := nullif(btrim(coalesce(message, '')), '');
  v_locale  text := nullif(lower(btrim(coalesce(locale, ''))), '');
begin
  if consent is not true then
    raise exception 'consent_required' using errcode = '22023';
  end if;

  select o.id into v_org
  from public.organizations o
  where o.slug = lower(btrim(coalesce(org_slug, ''))) and o.status = 'active';
  if v_org is null or not app._module_enabled(v_org, 'website') then
    raise exception 'unknown_organization' using errcode = '22023';
  end if;

  if v_kind not in ('contact', 'visit') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if v_name is null or length(v_name) > 120 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_email is not null
     and (length(v_email) > 254 or v_email !~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$') then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9][0-9 ().-]{5,30}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if v_email is null and v_phone is null then
    raise exception 'contact_required' using errcode = '22023';
  end if;
  if (v_message is null and v_kind = 'contact') or length(v_message) > 4000
     or v_message ~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]' then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  if v_locale is not null and v_locale not in ('fr', 'en') then
    raise exception 'invalid_locale' using errcode = '22023';
  end if;

  -- Abuse guard. The lock makes concurrent submissions to one organization
  -- count each other (released at the end of this transaction).
  perform pg_advisory_xact_lock(hashtextextended('contact_inquiries:' || v_org::text, 0));
  if (select count(*) from public.contact_inquiries ci
      where ci.organization_id = v_org and ci.created_at > now() - interval '1 minute') >= 20
     or (select count(*) from public.contact_inquiries ci
         where ci.organization_id = v_org and ci.created_at > now() - interval '10 minutes'
           and ((v_email is not null and ci.email = v_email) or (v_phone is not null and ci.phone = v_phone))) >= 3 then
    raise exception 'too_many_requests' using errcode = 'PT429';
  end if;

  insert into public.contact_inquiries
    (organization_id, kind, name, email, phone, message, preferred_locale, consent_given)
  values
    (v_org, v_kind, v_name, v_email, v_phone, v_message, v_locale, true);
end $$;

grant execute on function public.submit_contact_inquiry(text, text, text, text, text, text, text, boolean)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- set_content_status — the publication workflow, and the ONLY way status,
-- published_at and archived_at change (app.guard_content_workflow refuses a
-- direct update). SECURITY DEFINER so that it can pass that guard and write
-- content_revisions; identity is always auth.uid(), permissions are resolved by
-- the same app.has_permission() the policies use (module, scope, suspension and
-- revocation included).
--
--   from        → to          who (permission covering the row's scope)
--   draft       → in_review   the author of the draft (cms.create), or cms.edit
--   in_review   → draft       cms.edit, cms.approve, or the author withdrawing
--   in_review   → approved    cms.approve
--   approved    → draft       cms.approve or cms.publish (sent back)
--   approved    → published   cms.publish
--   draft       → published   cms.publish AND organization setting cms.skip_review = true
--   published   → draft       cms.publish (unpublish, to correct it)
--   any but archived → archived   cms.archive
--   archived    → draft       cms.archive (restore)
-- Everything else is refused (23514).
--
-- published_at: set on publish, cleared when the row returns to draft, kept
-- when archived. archived_at: set on archive, cleared on restore.
-- One revision row per change, with a snapshot of the row after the change.
--
-- Errors: 42501 not signed in / row not visible to you / permission missing
--         (one message for "does not exist" and "not yours to see");
--         22023 unknown entity_table; 23514 transition not allowed.
-- ---------------------------------------------------------------------------
create function public.set_content_status(
  entity_table text,
  entity_id    uuid,
  new_status   public.content_status
) returns public.content_status
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  v_uid    uuid := (select auth.uid());
  v_table  text := entity_table;
  v_id     uuid := entity_id;
  v_to     public.content_status := new_status;
  v_module text;
  v_org    uuid;
  v_branch uuid;
  v_from   public.content_status;
  v_owner  uuid;
  v_action text;
  v_ok     boolean;
  v_snap   jsonb;
begin
  if v_uid is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;

  -- Closed list: the table name never comes from the caller into SQL unchecked.
  v_module := case v_table
    when 'website_pages' then 'website' when 'announcements' then 'website'
    when 'sermon_series' then 'sermons' when 'sermons' then 'sermons'
    when 'events' then 'events' end;
  if v_module is null or v_id is null or v_to is null then
    raise exception 'unknown entity_table, or entity_id / new_status missing' using errcode = '22023';
  end if;

  execute format(
    'select t.organization_id, %s, t.status, t.created_by from public.%I t where t.id = $1 for update',
    case when v_table = 'sermon_series' then 'null::uuid' else 't.branch_id' end, v_table)
  into v_org, v_branch, v_from, v_owner using v_id;

  -- Not there, not in your scope, or its module is off: one answer.
  if v_org is null
     or not app._module_enabled(v_org, v_module)
     or not app.has_permission('cms.view', v_org, v_branch) then
    raise exception 'content not found or not allowed' using errcode = '42501';
  end if;

  if v_from = v_to then
    raise exception 'content is already %', v_to using errcode = '23514';
  end if;

  if v_to = 'archived' then
    v_action := 'archive';
    v_ok := app.has_permission('cms.archive', v_org, v_branch);
  elsif v_from = 'archived' and v_to = 'draft' then
    v_action := 'restore';
    v_ok := app.has_permission('cms.archive', v_org, v_branch);
  elsif v_from = 'draft' and v_to = 'in_review' then
    v_action := 'submit';
    v_ok := (v_owner = v_uid and app.has_permission('cms.create', v_org, v_branch))
            or app.has_permission('cms.edit', v_org, v_branch);
  elsif v_from = 'in_review' and v_to = 'draft' then
    v_action := 'return';
    v_ok := (v_owner = v_uid and app.has_permission('cms.create', v_org, v_branch))
            or app.has_permission('cms.edit', v_org, v_branch)
            or app.has_permission('cms.approve', v_org, v_branch);
  elsif v_from = 'in_review' and v_to = 'approved' then
    v_action := 'approve';
    v_ok := app.has_permission('cms.approve', v_org, v_branch);
  elsif v_from = 'approved' and v_to = 'draft' then
    v_action := 'return';
    v_ok := app.has_permission('cms.approve', v_org, v_branch)
            or app.has_permission('cms.publish', v_org, v_branch);
  elsif v_from = 'approved' and v_to = 'published' then
    v_action := 'publish';
    v_ok := app.has_permission('cms.publish', v_org, v_branch);
  elsif v_from = 'draft' and v_to = 'published' then
    v_action := 'publish';
    v_ok := app.has_permission('cms.publish', v_org, v_branch);
    -- Skipping review is a decision of the church (organization-wide setting,
    -- changed with settings.manage at organization scope), not of the publisher.
    if v_ok and not coalesce((select s.value = 'true'::jsonb from public.settings s
                              where s.organization_id = v_org and s.branch_id is null
                                and s.key = 'cms.skip_review'), false) then
      raise exception 'review is required: draft → in_review → approved → published' using errcode = '23514';
    end if;
  elsif v_from = 'published' and v_to = 'draft' then
    v_action := 'unpublish';
    v_ok := app.has_permission('cms.publish', v_org, v_branch);
  else
    raise exception 'transition % → % is not allowed', v_from, v_to using errcode = '23514';
  end if;

  if not coalesce(v_ok, false) then
    raise exception 'missing permission to % this content', v_action using errcode = '42501';
  end if;

  execute format(
    'update public.%I t
        set status       = $1,
            published_at = case when $1 = ''published'' then now() when $1 = ''draft'' then null else t.published_at end,
            archived_at  = case when $1 = ''archived'' then now() else null end
      where t.id = $2
      returning to_jsonb(t)', v_table)
  into v_snap using v_to, v_id;

  insert into public.content_revisions
    (organization_id, branch_id, entity_table, entity_id, action, from_status, to_status, actor_profile_id, snapshot)
  values
    (v_org, v_branch, v_table, v_id, v_action, v_from, v_to, v_uid, v_snap);

  return v_to;
end $$;

grant execute on function public.set_content_status(text, uuid, public.content_status) to authenticated;
