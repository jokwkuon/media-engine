-- Same active title, account and planned day identifies a single calendar slot.
-- Adaptations on other accounts and recurrences on other days have their own slots.
create function public.calendar_title_key(value text) returns text
language sql immutable strict parallel safe set search_path = ''
return trim(regexp_replace(lower(normalize(value, NFKC)), '[^[:alnum:]]+', ' ', 'g'));

create unique index marketing_posts_active_planned_title_idx
  on public.marketing_posts (owner_id, account_id, planned_date, public.calendar_title_key(title))
  where planned_date is not null and status <> 'cancelled';

create function public.approve_content_proposal(
  target_account uuid, proposal_title text, proposal_format text, proposal_date date,
  proposal_campaign text, proposal_hook text, proposal_outline text, proposal_cta text, proposal_metric text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  draft_id uuid;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.social_accounts where owner_id = actor and id = target_account
  ) then
    raise exception 'Account not accessible' using errcode = 'P0002';
  end if;
  proposal_title := trim(proposal_title);
  if coalesce(length(public.calendar_title_key(proposal_title)), 0) = 0
    or length(proposal_title) > 200
    or coalesce(proposal_format, '') not in ('short_video', 'carousel', 'image', 'text', 'article')
    or proposal_date is null or not isfinite(proposal_date)
    or proposal_date not between date '0001-01-01' and date '9999-12-31'
    or proposal_campaign is null or length(proposal_campaign) > 150
    or coalesce(length(trim(proposal_hook)), 0) not between 1 and 400
    or coalesce(length(trim(proposal_outline)), 0) not between 1 and 900
    or coalesce(length(trim(proposal_cta)), 0) not between 1 and 400
    or coalesce(length(trim(proposal_metric)), 0) not between 1 and 400 then
    raise exception 'Invalid proposal fields' using errcode = '22023';
  end if;

  insert into public.marketing_posts (owner_id, account_id, title, format, planned_date, status, campaign, hook, approved_at)
  values (actor, target_account, proposal_title, proposal_format, proposal_date, 'draft', proposal_campaign,
    concat_ws(E'\n', 'Hook: ' || trim(proposal_hook), 'Creative outline: ' || trim(proposal_outline),
      'CTA: ' || trim(proposal_cta), 'Measure: ' || trim(proposal_metric)), now())
  on conflict (owner_id, account_id, planned_date, public.calendar_title_key(title))
    where planned_date is not null and status <> 'cancelled' do nothing
  returning id into draft_id;
  if draft_id is not null then
    return jsonb_build_object('id', draft_id, 'alreadyAdded', false);
  end if;

  select id into draft_id from public.marketing_posts
  where owner_id = actor and account_id = target_account and planned_date = proposal_date
    and status <> 'cancelled' and public.calendar_title_key(title) = public.calendar_title_key(proposal_title);
  if not found then
    raise exception 'Calendar slot changed during approval' using errcode = '40001';
  end if;
  return jsonb_build_object('id', draft_id, 'alreadyAdded', true);
end;
$$;

revoke all on function public.approve_content_proposal(uuid,text,text,date,text,text,text,text,text) from public, anon;
grant execute on function public.approve_content_proposal(uuid,text,text,date,text,text,text,text,text) to authenticated;

alter table public.social_accounts add unique (owner_id, brand_id, id);
alter table public.marketing_posts add unique (owner_id, account_id, id);
alter table public.slide_projects
  add column source_post_id uuid,
  add column source_account_id uuid,
  add constraint slide_source_pair check ((source_post_id is null) = (source_account_id is null)),
  add constraint slide_source_post_fk foreign key (owner_id, source_account_id, source_post_id)
    references public.marketing_posts (owner_id, account_id, id)
    on delete set null (source_account_id, source_post_id),
  add constraint slide_source_brand_fk foreign key (owner_id, brand_id, source_account_id)
    references public.social_accounts (owner_id, brand_id, id);
create index slide_source_post_idx on public.slide_projects (owner_id, source_account_id, source_post_id)
  where source_post_id is not null;
create index slide_source_brand_idx on public.slide_projects (owner_id, brand_id, source_account_id)
  where source_account_id is not null;

-- Check new documents on all write paths. Existing documents can still be read.
create function public.valid_slide_document(document jsonb, canvas_format text) returns boolean
language plpgsql immutable strict parallel safe set search_path = ''
as $$
declare
  slide jsonb;
  layer jsonb;
  canvas_height integer := case when canvas_format = 'vertical' then 1920 else 1350 end;
  slide_ids text[] := '{}';
  layer_ids text[];
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if jsonb_typeof(document) <> 'array' then return false; end if;
  if jsonb_array_length(document) not between 1 and 35 then return false; end if;
  for slide in select value from jsonb_array_elements(document) loop
    if jsonb_typeof(slide) <> 'object'
      or coalesce(slide->>'id','') !~* uuid_pattern
      or slide->>'id' = any(slide_ids)
      or coalesce(slide->>'background','') !~* '^#[0-9a-f]{6}$'
      or jsonb_typeof(slide->'layers') is distinct from 'array' then return false; end if;
    slide_ids := array_append(slide_ids, slide->>'id');
    if jsonb_array_length(slide->'layers') > 60 then return false; end if;
    layer_ids := '{}';
    for layer in select value from jsonb_array_elements(slide->'layers') loop
      if jsonb_typeof(layer) <> 'object'
        or coalesce(layer->>'id','') !~* uuid_pattern
        or layer->>'id' = any(layer_ids)
        or coalesce(layer->>'kind','') not in ('text','shape','image')
        or coalesce(layer->>'color','') !~* '^#[0-9a-f]{6}$'
        or coalesce(layer->>'align','') not in ('left','center','right')
        or jsonb_typeof(layer->'text') is distinct from 'string'
        or length(layer->>'text') > 2000
        or jsonb_typeof(layer->'x') is distinct from 'number'
        or jsonb_typeof(layer->'y') is distinct from 'number'
        or jsonb_typeof(layer->'w') is distinct from 'number'
        or jsonb_typeof(layer->'h') is distinct from 'number'
        or jsonb_typeof(layer->'fontSize') is distinct from 'number'
        or jsonb_typeof(layer->'weight') is distinct from 'number' then return false; end if;
      layer_ids := array_append(layer_ids, layer->>'id');
      if (layer->>'x')::numeric < 0 or (layer->>'y')::numeric < 0
        or (layer->>'w')::numeric < 16 or (layer->>'h')::numeric < 16
        or (layer->>'x')::numeric + (layer->>'w')::numeric > 1080
        or (layer->>'y')::numeric + (layer->>'h')::numeric > canvas_height
        or (layer->>'fontSize')::numeric not between 12 and 240
        or (layer->>'weight')::numeric not in (400,700) then return false; end if;
      if layer->>'kind' = 'image' then
        if coalesce(layer->>'asset','') !~* '^[a-z0-9_-][a-z0-9._-]{0,159}$' then return false; end if;
      elsif layer ? 'asset' then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

alter table public.slide_projects add constraint slide_document_valid
  check (public.valid_slide_document(slides, format)) not valid;
