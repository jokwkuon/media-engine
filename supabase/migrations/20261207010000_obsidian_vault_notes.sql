-- Notes imported from the Obsidian vault Inbox. One row per vault path and owner,
-- so repeated syncs update the same record and the same draft content idea.
create table public.vault_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  brand_id uuid not null,
  vault_path text not null check (length(vault_path) between 4 and 500 and vault_path like 'Inbox/%.md'),
  note_link text not null check (length(note_link) between 1 and 1000),
  kind text not null check (kind in ('content_idea', 'brand_context')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  body text not null default '' check (length(body) <= 20000),
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  content_item_id uuid,
  import_status text not null default 'created' check (import_status in ('created', 'updated', 'unchanged', 'kept')),
  imported_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, brand_id) references public.brands(owner_id, id) on delete cascade,
  foreign key (owner_id, brand_id, content_item_id)
    references public.content_items(owner_id, brand_id, id) on delete set null (content_item_id),
  check (kind = 'content_idea' or content_item_id is null),
  unique (owner_id, vault_path)
);
create index vault_notes_brand_kind_idx on public.vault_notes(owner_id, brand_id, kind);
create index vault_notes_content_item_idx on public.vault_notes(owner_id, brand_id, content_item_id)
  where content_item_id is not null;
alter table public.vault_notes enable row level security;
revoke all on public.vault_notes from public, anon, authenticated;
grant select, delete on public.vault_notes to authenticated;
grant all on public.vault_notes to service_role;
create policy vault_notes_owner on public.vault_notes for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

-- Import or refresh one Inbox note. A content idea becomes a draft content item
-- with status 'idea'. Later syncs rewrite that draft only while it is still an
-- idea without an approved creative revision; otherwise the draft is kept.
-- Callers can only read and delete vault_notes directly. This definer function
-- writes them, and every statement is scoped to auth.uid().
create function public.import_vault_note(
  note_path text, note_link text, note_kind text, target_brand uuid,
  note_title text, note_body text, note_sha256 text, note_format text default 'carousel'
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  existing public.vault_notes%rowtype;
  item public.content_items%rowtype;
  item_id uuid;
  outcome text;
  idea_script text;
  note_id uuid;
  had_note boolean;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.brands where owner_id = actor and id = target_brand) then
    raise exception 'Brand not accessible' using errcode = 'P0002';
  end if;
  note_title := left(trim(note_title), 200);
  note_body := coalesce(note_body, '');
  if coalesce(note_kind, '') not in ('content_idea', 'brand_context')
    or coalesce(note_path, '') not like 'Inbox/%.md'
    or coalesce(length(note_title), 0) = 0
    or coalesce(note_format, '') not in ('carousel', 'short_video', 'image', 'article')
    or coalesce(note_sha256, '') !~ '^[0-9a-f]{64}$'
    or length(note_body) > 20000 then
    raise exception 'Invalid vault note' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':vault:' || note_path, 0));
  select * into existing from public.vault_notes where owner_id = actor and vault_path = note_path for update;
  had_note := found;

  if had_note and existing.content_sha256 = note_sha256 and existing.brand_id = target_brand
    and existing.kind = note_kind and existing.note_link = note_link
    and (note_kind = 'brand_context' or existing.content_item_id is not null) then
    update public.vault_notes set import_status = 'unchanged' where id = existing.id;
    return jsonb_build_object('id', existing.id, 'status', 'unchanged', 'contentItemId', existing.content_item_id);
  end if;

  outcome := case when had_note then 'updated' else 'created' end;
  item_id := null;
  if note_kind = 'content_idea' then
    idea_script := left(rtrim(note_body), 19000) || E'\n\nSource note: ' || note_link;
    if had_note and existing.content_item_id is not null and existing.brand_id = target_brand then
      select * into item from public.content_items
        where owner_id = actor and brand_id = target_brand and id = existing.content_item_id for update;
      if found then
        item_id := item.id;
        if item.status = 'idea' and not exists (
          select 1 from public.creative_revisions where owner_id = actor and content_id = item.id
        ) then
          update public.content_items set title = note_title, format = note_format, script = idea_script
            where id = item.id and (title, format, script) is distinct from (note_title, note_format, idea_script);
        else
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

  insert into public.vault_notes(owner_id, brand_id, vault_path, note_link, kind, title, body, content_sha256,
    content_item_id, import_status)
  values (actor, target_brand, note_path, note_link, note_kind, note_title, note_body, note_sha256, item_id, outcome)
  on conflict (owner_id, vault_path) do update set
    brand_id = excluded.brand_id, note_link = excluded.note_link, kind = excluded.kind, title = excluded.title,
    body = excluded.body, content_sha256 = excluded.content_sha256, content_item_id = excluded.content_item_id,
    import_status = excluded.import_status, updated_at = now()
  returning id into note_id;
  return jsonb_build_object('id', note_id, 'status', outcome, 'contentItemId', item_id);
end;
$$;
revoke all on function public.import_vault_note(text,text,text,uuid,text,text,text,text) from public, anon;
grant execute on function public.import_vault_note(text,text,text,uuid,text,text,text,text) to authenticated;
