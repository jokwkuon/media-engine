-- Obsidian vault sync hardening (follow-up to 20261207010000_obsidian_vault_notes).
--
-- 1. Durable identity. A note is identified by a stable note_key chosen at first
--    import (or by an optional, owner-written explicit_id), not by its path, so a
--    renamed Inbox note updates the same record and draft instead of duplicating it.
-- 2. Consent lifecycle. Withdrawing a note (deleted, opt-in removed, explicit
--    withdrawal or rollback) purges its imported text, stops it reaching the
--    planner and archives a draft that is still an untouched idea. History and
--    approved creative work are kept.
-- 3. Idempotency. Importing unchanged content performs no write at all.
-- 4. Minimum-privilege sync credentials. A revocable token, stored only as a
--    SHA-256 hash, lets an unattended job read an allowlisted export and import
--    or withdraw vault notes for its owner. It cannot publish, approve, read
--    provider credentials or touch any other table.

alter table public.vault_notes
  add column note_key text,
  add column explicit_id text check (explicit_id is null or (length(explicit_id) between 1 and 200 and explicit_id !~ '[[:cntrl:]]')),
  add column withdrawn_at timestamptz,
  add column withdrawal_reason text check (withdrawal_reason in ('deleted', 'opt_out', 'explicit', 'rollback')),
  add column archived_content_item boolean not null default false;
update public.vault_notes set note_key = 'note:' || id where note_key is null;
alter table public.vault_notes
  alter column note_key set not null,
  add constraint vault_notes_note_key_format check (note_key ~ '^note:[0-9a-f-]{36}$'),
  add constraint vault_notes_withdrawal_consistent check ((withdrawn_at is null) = (withdrawal_reason is null)),
  add constraint vault_notes_withdrawn_body_purged check (withdrawn_at is null or body = ''),
  drop constraint vault_notes_owner_id_vault_path_key,
  drop constraint vault_notes_import_status_check,
  add constraint vault_notes_import_status_check check (import_status in ('created', 'updated', 'unchanged', 'kept', 'renamed', 'reactivated', 'withdrawn'));
create unique index vault_notes_owner_key_idx on public.vault_notes(owner_id, note_key);
create unique index vault_notes_owner_explicit_idx on public.vault_notes(owner_id, explicit_id) where explicit_id is not null;
-- Two active records can never claim the same file.
create unique index vault_notes_active_path_idx on public.vault_notes(owner_id, vault_path) where withdrawn_at is null;

drop function public.import_vault_note(text,text,text,uuid,text,text,text,text);

-- Internal: every public entry point resolves the actor first, then calls these.
create function public.vault_import_note_as(
  actor uuid, note_key text, explicit_id text, note_path text, note_link text, note_kind text, target_brand uuid,
  note_title text, note_body text, note_sha256 text, note_format text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  existing public.vault_notes%rowtype;
  item public.content_items%rowtype;
  item_id uuid;
  outcome text;
  idea_script text;
  note_id uuid;
  had_note boolean;
  reactivating boolean := false;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if not exists (select 1 from public.brands where owner_id = actor and id = target_brand) then
    raise exception 'Brand not accessible' using errcode = 'P0002';
  end if;
  note_title := left(trim(coalesce(note_title, '')), 200);
  note_body := coalesce(note_body, '');
  explicit_id := nullif(trim(coalesce(explicit_id, '')), '');
  if coalesce(note_key, '') !~ '^note:[0-9a-f-]{36}$'
    or coalesce(note_kind, '') not in ('content_idea', 'brand_context')
    or coalesce(note_path, '') not like 'Inbox/%.md'
    or note_path like '%/../%' or position(chr(92) in note_path) > 0 or note_path ~ '[[:cntrl:]]'
    or length(note_path) > 500
    or length(note_title) = 0
    or coalesce(note_format, '') not in ('carousel', 'short_video', 'image', 'article')
    or coalesce(note_sha256, '') !~ '^[0-9a-f]{64}$'
    or length(note_body) > 20000 then
    raise exception 'Invalid vault note' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':vault:' || note_key, 0));
  select * into existing from public.vault_notes v where v.owner_id = actor and v.note_key = vault_import_note_as.note_key for update;
  had_note := found;
  if not had_note and explicit_id is not null and exists (
    select 1 from public.vault_notes v where v.owner_id = actor and v.explicit_id = vault_import_note_as.explicit_id) then
    raise exception 'Explicit note id already belongs to another note' using errcode = '23505';
  end if;
  if exists (select 1 from public.vault_notes v where v.owner_id = actor and v.vault_path = note_path
      and v.withdrawn_at is null and v.note_key <> vault_import_note_as.note_key) then
    raise exception 'Another active note already uses this path' using errcode = '23505';
  end if;

  -- Unchanged: no write of any kind.
  if had_note and existing.withdrawn_at is null and existing.content_sha256 = note_sha256
    and existing.brand_id = target_brand and existing.kind = note_kind and existing.note_link = vault_import_note_as.note_link
    and existing.vault_path = note_path and existing.explicit_id is not distinct from vault_import_note_as.explicit_id
    and (note_kind = 'brand_context' or existing.content_item_id is not null) then
    return jsonb_build_object('id', existing.id, 'noteKey', existing.note_key, 'status', 'unchanged', 'contentItemId', existing.content_item_id);
  end if;

  reactivating := had_note and existing.withdrawn_at is not null;
  outcome := case
    when not had_note then 'created'
    when reactivating then 'reactivated'
    when existing.vault_path <> note_path and existing.content_sha256 = note_sha256 then 'renamed'
    else 'updated' end;
  item_id := null;
  if note_kind = 'content_idea' then
    idea_script := left(rtrim(note_body), 19000) || E'\n\nSource note: ' || note_link;
    if had_note and existing.content_item_id is not null and existing.brand_id = target_brand then
      select * into item from public.content_items
        where owner_id = actor and brand_id = target_brand and id = existing.content_item_id for update;
      if found then
        item_id := item.id;
        if not exists (select 1 from public.creative_revisions where owner_id = actor and content_id = item.id)
          and (item.status = 'idea' or (item.status = 'archived' and reactivating and existing.archived_content_item)) then
          update public.content_items set title = note_title, format = note_format, script = idea_script, status = 'idea'
            where id = item.id and (title, format, script, status) is distinct from (note_title, note_format, idea_script, 'idea');
        elsif outcome <> 'renamed' then
          outcome := 'kept';
        end if;
      end if;
    end if;
    if item_id is null then
      insert into public.content_items(owner_id, brand_id, title, format, script, status)
      values (actor, target_brand, note_title, note_format, idea_script, 'idea')
      returning id into item_id;
    end if;
  end if;

  if had_note then
    update public.vault_notes set
      explicit_id = vault_import_note_as.explicit_id, brand_id = target_brand, vault_path = note_path,
      note_link = vault_import_note_as.note_link, kind = note_kind, title = note_title, body = note_body,
      content_sha256 = note_sha256, content_item_id = item_id, import_status = outcome,
      withdrawn_at = null, withdrawal_reason = null, archived_content_item = false, updated_at = now()
    where id = existing.id
    returning id into note_id;
  else
    insert into public.vault_notes(owner_id, note_key, explicit_id, brand_id, vault_path, note_link, kind, title, body,
      content_sha256, content_item_id, import_status)
    values (actor, note_key, explicit_id, target_brand, note_path, note_link, note_kind, note_title, note_body,
      note_sha256, item_id, outcome)
    returning id into note_id;
  end if;
  return jsonb_build_object('id', note_id, 'noteKey', note_key, 'status', outcome, 'contentItemId', item_id);
end;
$$;

create function public.vault_withdraw_note_as(actor uuid, note_key text, reason text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  existing public.vault_notes%rowtype;
  archived boolean := false;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if coalesce(reason, '') not in ('deleted', 'opt_out', 'explicit', 'rollback') then
    raise exception 'Invalid withdrawal reason' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':vault:' || coalesce(note_key, ''), 0));
  select * into existing from public.vault_notes v where v.owner_id = actor and v.note_key = vault_withdraw_note_as.note_key for update;
  if not found then raise exception 'Vault note not found' using errcode = 'P0002'; end if;
  if existing.withdrawn_at is not null then
    return jsonb_build_object('noteKey', existing.note_key, 'status', 'unchanged', 'contentItemId', existing.content_item_id);
  end if;
  -- An untouched idea draft created from the note is archived, never deleted.
  -- Drafts that progressed, and anything with an approved creative revision, are kept as they are.
  if existing.content_item_id is not null then
    update public.content_items c set status = 'archived'
      where c.owner_id = actor and c.id = existing.content_item_id and c.status = 'idea'
        and not exists (select 1 from public.creative_revisions r where r.owner_id = actor and r.content_id = c.id);
    archived := found;
  end if;
  update public.vault_notes set withdrawn_at = now(), withdrawal_reason = reason, body = '',
    import_status = 'withdrawn', archived_content_item = archived, updated_at = now()
    where id = existing.id;
  return jsonb_build_object('noteKey', existing.note_key, 'status', 'withdrawn', 'contentItemId', existing.content_item_id, 'archivedDraft', archived);
end;
$$;
revoke all on function public.vault_import_note_as(uuid,text,text,text,text,text,uuid,text,text,text,text) from public, anon, authenticated;
revoke all on function public.vault_withdraw_note_as(uuid,text,text) from public, anon, authenticated;

-- Signed-in owner entry points (local sync with the owner's own session).
create function public.import_vault_note(
  note_key text, explicit_id text, note_path text, note_link text, note_kind text, target_brand uuid,
  note_title text, note_body text, note_sha256 text, note_format text default 'carousel'
) returns jsonb language sql security definer set search_path = ''
as $$ select public.vault_import_note_as((select auth.uid()), note_key, explicit_id, note_path, note_link, note_kind, target_brand, note_title, note_body, note_sha256, note_format) $$;
create function public.withdraw_vault_note(note_key text, reason text)
returns jsonb language sql security definer set search_path = ''
as $$ select public.vault_withdraw_note_as((select auth.uid()), note_key, reason) $$;
revoke all on function public.import_vault_note(text,text,text,text,text,uuid,text,text,text,text) from public, anon;
revoke all on function public.withdraw_vault_note(text,text) from public, anon;
grant execute on function public.import_vault_note(text,text,text,text,text,uuid,text,text,text,text) to authenticated;
grant execute on function public.withdraw_vault_note(text,text) to authenticated;

-- ---------- Sync credentials ----------
create table public.vault_sync_credentials (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 80),
  token_sha256 text not null unique check (token_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  last_used_at timestamptz,
  revoked_at timestamptz,
  check (expires_at > created_at and expires_at <= created_at + interval '366 days')
);
create index vault_sync_credentials_owner_idx on public.vault_sync_credentials(owner_id);
alter table public.vault_sync_credentials enable row level security;
revoke all on public.vault_sync_credentials from public, anon, authenticated;
-- Owners can list their credentials but never read the hash.
grant select (id, owner_id, label, created_at, expires_at, last_used_at, revoked_at) on public.vault_sync_credentials to authenticated;
create policy vault_sync_credentials_owner on public.vault_sync_credentials for select to authenticated
  using ((select auth.uid()) = owner_id);

create function public.vault_token_hash(sync_token text) returns text
language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(coalesce(sync_token, ''), 'UTF8')), 'hex') $$;

-- Returns the plaintext token once. Only its hash is stored.
create function public.create_vault_sync_token(label text, valid_days int default 90)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  token text;
  credential uuid;
  expiry timestamptz;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if valid_days is null or valid_days not between 1 and 366 then raise exception 'valid_days must be 1 to 366' using errcode = '22023'; end if;
  if (select count(*) from public.vault_sync_credentials c where c.owner_id = actor and c.revoked_at is null and c.expires_at > now()) >= 5 then
    raise exception 'Revoke an existing sync token first (limit 5 active)' using errcode = '54000';
  end if;
  token := 'mevs_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  expiry := now() + make_interval(days => valid_days);
  insert into public.vault_sync_credentials(owner_id, label, token_sha256, expires_at)
    values (actor, trim(label), public.vault_token_hash(token), expiry) returning id into credential;
  return jsonb_build_object('id', credential, 'token', token, 'expiresAt', expiry);
end;
$$;
create function public.revoke_vault_sync_token(credential_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  update public.vault_sync_credentials set revoked_at = now()
    where id = credential_id and owner_id = auth.uid() and revoked_at is null;
  return found;
end;
$$;
revoke all on function public.create_vault_sync_token(text,int) from public, anon;
revoke all on function public.revoke_vault_sync_token(uuid) from public, anon;
grant execute on function public.create_vault_sync_token(text,int) to authenticated;
grant execute on function public.revoke_vault_sync_token(uuid) to authenticated;

-- Resolves a token to its owner. Revoked, expired and unknown tokens fail identically.
create function public.vault_sync_actor(sync_token text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  credential public.vault_sync_credentials%rowtype;
begin
  select * into credential from public.vault_sync_credentials
    where token_sha256 = public.vault_token_hash(sync_token) and revoked_at is null and expires_at > now();
  if not found then raise exception 'Invalid or revoked sync token' using errcode = '28000'; end if;
  -- Audit timestamp, refreshed at most hourly so repeated syncs do not churn the row.
  if credential.last_used_at is null or credential.last_used_at < now() - interval '1 hour' then
    update public.vault_sync_credentials set last_used_at = now() where id = credential.id;
  end if;
  return credential.owner_id;
end;
$$;
revoke all on function public.vault_sync_actor(text) from public, anon, authenticated;

-- Token entry points. Callable with the publishable (anon) key; the token is the only authority.
create function public.vault_sync_import(
  sync_token text, note_key text, explicit_id text, note_path text, note_link text, note_kind text, target_brand uuid,
  note_title text, note_body text, note_sha256 text, note_format text default 'carousel'
) returns jsonb language sql security definer set search_path = ''
as $$ select public.vault_import_note_as(public.vault_sync_actor(sync_token), note_key, explicit_id, note_path, note_link, note_kind, target_brand, note_title, note_body, note_sha256, note_format) $$;
create function public.vault_sync_withdraw(sync_token text, note_key text, reason text)
returns jsonb language sql security definer set search_path = ''
as $$ select public.vault_withdraw_note_as(public.vault_sync_actor(sync_token), note_key, reason) $$;

-- Allowlisted export. Columns here are the complete set the vault may receive.
-- No credentials, tokens, spend, captions of competitors, storage paths or personal profile data.
create function public.vault_sync_export(sync_token text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := public.vault_sync_actor(sync_token);
begin
  return jsonb_build_object(
    'brands', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'niche', b.niche, 'audience', b.audience, 'status', b.status, 'identity', b.identity) order by b.id)
      from public.brands b where b.owner_id = actor), '[]'),
    'research_library', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'brand_id', r.brand_id, 'kind', r.kind, 'title', r.title, 'platform', r.platform, 'creator', r.creator,
        'niche', r.niche, 'source', r.source, 'source_url', r.source_url, 'reach_label', r.reach_label, 'likes_label', r.likes_label, 'relative_label', r.relative_label,
        'metric_basis', r.metric_basis, 'description', r.description, 'hook', r.hook, 'beats', r.beats, 'saved', r.saved, 'observed_at', r.observed_at) order by r.id)
      from public.research_library r where r.owner_id = actor), '[]'),
    'competitor_observations', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'brand_id', c.brand_id, 'competitor', c.competitor, 'platform', c.platform, 'post_url', c.post_url,
        'caption', '', 'views', c.views, 'likes', c.likes, 'saves', c.saves, 'outlier_multiple', c.outlier_multiple, 'outlier_metric', c.outlier_metric,
        'observed_at', c.observed_at, 'source', c.source) order by c.id)
      from public.competitor_observations c where c.owner_id = actor), '[]'),
    'creative_revisions', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'brand_id', d.brand_id, 'content_id', d.content_id, 'parent_revision_id', d.parent_revision_id,
        'calendar_post_id', d.calendar_post_id, 'initial_planned_date', d.initial_planned_date, 'brief', d.brief, 'evidence', d.evidence, 'created_at', d.created_at,
        'target_account_id', d.target_account_id) order by d.id)
      from public.creative_revisions d where d.owner_id = actor), '[]'),
    'marketing_posts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'status', p.status, 'planned_date', p.planned_date, 'published_at', p.published_at,
        'post_url', p.post_url, 'views', p.views, 'likes', p.likes, 'metrics_observed_at', p.metrics_observed_at, 'metrics_source', p.metrics_source) order by p.id)
      from public.marketing_posts p where p.owner_id = actor), '[]'),
    'social_accounts', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'platform', a.platform, 'handle', a.handle) order by a.id)
      from public.social_accounts a where a.owner_id = actor), '[]'),
    'production_reviews', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'job_id', v.job_id, 'artifact_id', v.artifact_id, 'artifact_sha256', v.artifact_sha256,
        'decision', v.decision, 'notes', v.notes, 'created_at', v.created_at) order by v.id)
      from public.production_reviews v where v.reviewer_id = actor), '[]'),
    'production_jobs', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'brand_id', j.brand_id, 'kind', j.kind, 'revision_id', j.revision_id) order by j.id)
      from public.production_jobs j where j.owner_id = actor), '[]'),
    'vault_notes', coalesce((select jsonb_agg(jsonb_build_object('note_key', n.note_key, 'explicit_id', n.explicit_id, 'brand_id', n.brand_id, 'vault_path', n.vault_path,
        'note_link', n.note_link, 'kind', n.kind, 'title', n.title, 'content_sha256', n.content_sha256, 'content_item_id', n.content_item_id,
        'withdrawn_at', n.withdrawn_at) order by n.note_key)
      from public.vault_notes n where n.owner_id = actor), '[]')
  );
end;
$$;
revoke all on function public.vault_sync_import(text,text,text,text,text,text,uuid,text,text,text,text) from public;
revoke all on function public.vault_sync_withdraw(text,text,text) from public;
revoke all on function public.vault_sync_export(text) from public;
grant execute on function public.vault_sync_import(text,text,text,text,text,text,uuid,text,text,text,text) to anon, authenticated;
grant execute on function public.vault_sync_withdraw(text,text,text) to anon, authenticated;
grant execute on function public.vault_sync_export(text) to anon, authenticated;
