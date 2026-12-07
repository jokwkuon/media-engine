-- Discover may cite measured research from another platform of the same brand.
-- Approval still requires the signed-in owner and that brand. The snapshot keeps
-- the observation's own platform, metrics, and source. Rows are not rewritten.
create or replace function media_engine_private.approve_creative_opportunity(
  target_account uuid, proposal_title text, proposal_format text, proposal_date date,
  proposal_campaign text, proposal_hook text, proposal_outline text, proposal_cta text, proposal_metric text,
  opportunity jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  account public.social_accounts%rowtype;
  calendar public.marketing_posts%rowtype;
  previous public.creative_revisions%rowtype;
  approved public.creative_revisions%rowtype;
  source_row public.competitor_observations%rowtype;
  slot jsonb;
  candidate_id uuid;
  content uuid;
  snapshot jsonb;
  specification jsonb;
begin
  if actor is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into account from public.social_accounts where owner_id = actor and id = target_account for share;
  if not found then raise exception 'Account not accessible' using errcode = 'P0002'; end if;

  specification := jsonb_build_object(
    'version', 1, 'title', trim(proposal_title), 'format', proposal_format, 'campaign', proposal_campaign,
    'hook', trim(proposal_hook), 'outline', trim(proposal_outline), 'cta', trim(proposal_cta), 'metric', trim(proposal_metric)
  );
  if opportunity is not null then
    if jsonb_typeof(opportunity) <> 'object'
      or coalesce(length(trim(opportunity->>'rationale')), 0) not between 1 and 400
      or coalesce(length(trim(opportunity->>'feasibility')), 0) not between 1 and 400
      or opportunity->>'id' is null or opportunity->>'sourceId' is null then
      raise exception 'Invalid opportunity' using errcode = '22023';
    end if;
    candidate_id := (opportunity->>'id')::uuid;
    specification := specification || jsonb_build_object(
      'rationale', trim(opportunity->>'rationale'), 'feasibility', trim(opportunity->>'feasibility')
    );
    perform pg_advisory_xact_lock(hashtextextended(actor::text || ':' || candidate_id::text, 0));
    select * into approved from public.creative_revisions where owner_id = actor and opportunity_id = candidate_id;
    if found then
      select * into calendar from public.marketing_posts
      where id = approved.calendar_post_id and owner_id = actor for update;
      if not found or calendar.status <> 'draft' or approved.creative_epoch <> calendar.creative_epoch
        or approved.target_account_id <> target_account or approved.initial_planned_date is distinct from proposal_date
        or approved.brief is distinct from specification or approved.evidence->>'id' is distinct from opportunity->>'sourceId' then
        raise exception 'Opportunity already used for different inputs' using errcode = '23505';
      end if;
      return jsonb_build_object('id', calendar.id, 'alreadyAdded', true, 'contentId', approved.content_id,
        'revisionId', approved.id, 'opportunityId', approved.opportunity_id);
    end if;

    select * into source_row from public.competitor_observations
    where id = (opportunity->>'sourceId')::uuid and owner_id = actor
      and brand_id = account.brand_id for share;
    if not found then raise exception 'Evidence not accessible' using errcode = 'P0002'; end if;
    if (source_row.observed_at, source_row.post_url, source_row.views, source_row.likes, source_row.caption,
        source_row.source, source_row.competitor) is distinct from
       ((opportunity->>'observedAt')::timestamptz, opportunity->>'url', (opportunity->>'views')::bigint,
        (opportunity->>'likes')::bigint, opportunity->>'caption', opportunity->>'source', opportunity->>'creator') then
      raise exception 'Evidence changed since discovery' using errcode = '23505';
    end if;
    if source_row.post_url ~* '^https://[^/?#]*@'
      or source_row.post_url ~* '[?&](access_token|refresh_token|token|api_key|apikey|signature|sig|x-amz-[^=]+)=' then
      raise exception 'Evidence URL must be public' using errcode = '22023';
    end if;
    snapshot := jsonb_build_object('id', source_row.id, 'platform', source_row.platform, 'creator', source_row.competitor,
      'url', source_row.post_url, 'caption', source_row.caption, 'observedAt', source_row.observed_at,
      'views', source_row.views, 'likes', source_row.likes, 'source', source_row.source);
  end if;

  slot := public.approve_content_proposal(target_account, proposal_title, proposal_format, proposal_date,
    proposal_campaign, proposal_hook, proposal_outline, proposal_cta, proposal_metric);
  select * into calendar from public.marketing_posts
    where owner_id = actor and id = (slot->>'id')::uuid for update;
  if not found or calendar.status <> 'draft' or calendar.account_id <> target_account or calendar.planned_date <> proposal_date
    or public.calendar_title_key(calendar.title) <> public.calendar_title_key(proposal_title) then
    raise exception 'Calendar slot changed during approval' using errcode = '23505';
  end if;
  select * into previous from public.creative_revisions
    where calendar_post_id = calendar.id and owner_id = actor order by creative_epoch desc limit 1;

  if found and previous.creative_epoch = calendar.creative_epoch then
    if candidate_id is not null or previous.evidence is not null or
      (previous.brief - 'title') is distinct from (specification - 'title') then
      raise exception 'Calendar slot belongs to another proposal' using errcode = '23505';
    end if;
    approved := previous;
  else
    if coalesce((slot->>'alreadyAdded')::boolean, false) and previous.id is null then
      raise exception 'Calendar slot already exists' using errcode = '23505';
    end if;
    if previous.id is not null and previous.brand_id <> account.brand_id then
      raise exception 'Creative revision cannot change brands' using errcode = '23505';
    end if;
    content := previous.content_id;
    if content is null then
      insert into public.content_items(owner_id, brand_id, title, format)
      values (actor, account.brand_id, trim(proposal_title), case when proposal_format = 'text' then 'article' else proposal_format end)
      returning id into content;
    end if;
    update public.marketing_posts
      set title = trim(proposal_title), format = proposal_format, campaign = proposal_campaign,
        hook = concat_ws(E'\n', 'Hook: ' || trim(proposal_hook), 'Creative outline: ' || trim(proposal_outline),
          'CTA: ' || trim(proposal_cta), 'Measure: ' || trim(proposal_metric))
      where id = calendar.id returning * into calendar;
    update public.marketing_posts set approved_at = statement_timestamp() where id = calendar.id;
    insert into public.creative_revisions(owner_id, brand_id, content_id, parent_revision_id, calendar_post_id,
      creative_epoch, target_account_id, opportunity_id, initial_planned_date, brief, evidence, input_sha256)
    values (actor, account.brand_id, content, previous.id, calendar.id, calendar.creative_epoch,
      target_account, coalesce(candidate_id, gen_random_uuid()), proposal_date, specification, snapshot,
      encode(sha256(convert_to(jsonb_build_object('brief', specification, 'evidence', snapshot,
        'brandId', account.brand_id, 'accountId', target_account, 'caption', calendar.caption)::text, 'UTF8')), 'hex'))
    returning * into approved;
  end if;
  return slot || jsonb_build_object('contentId', approved.content_id, 'revisionId', approved.id,
    'opportunityId', approved.opportunity_id);
end;
$$;

revoke all on function media_engine_private.approve_creative_opportunity(uuid,text,text,date,text,text,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function media_engine_private.approve_creative_opportunity(uuid,text,text,date,text,text,text,text,text,jsonb) to authenticated;
