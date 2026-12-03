-- Preserve the exact UTF-8 hash preimage. Historic rows have no recoverable
-- caption snapshot, so keep their original digest and leave the preimage null.
alter table public.creative_revisions
  add column serialization_version smallint not null default 1,
  add column serialized_inputs text,
  add constraint creative_revision_serialization_check check (
    (serialization_version = 1 and serialized_inputs is null)
    or (serialization_version = 2 and serialized_inputs is not null
      and input_sha256 = encode(sha256(convert_to(serialized_inputs, 'UTF8')), 'hex'))
  );

create function media_engine_private.capture_creative_inputs() returns trigger
language plpgsql set search_path = ''
as $$
declare
  calendar public.marketing_posts%rowtype;
  content public.content_items%rowtype;
begin
  select * into strict calendar from public.marketing_posts
  where id = new.calendar_post_id and owner_id = new.owner_id
    and account_id = new.target_account_id and creative_epoch = new.creative_epoch
    and approved_at is not null for update;
  select * into strict content from public.content_items
  where id = new.content_id and owner_id = new.owner_id and brand_id = new.brand_id;
  new.serialization_version := 2;
  new.serialized_inputs := jsonb_build_object(
    'serializationVersion', 2, 'brandId', new.brand_id, 'accountId', new.target_account_id,
    'opportunityId', new.opportunity_id, 'caption', calendar.caption, 'script', content.script,
    'brief', new.brief, 'evidence', new.evidence,
    'constraints', new.brief->'constraints', 'playbookVersion', new.brief->'playbookVersion'
  )::text;
  new.input_sha256 := encode(sha256(convert_to(new.serialized_inputs, 'UTF8')), 'hex');
  return new;
end;
$$;
revoke all on function media_engine_private.capture_creative_inputs() from public, anon, authenticated;
create trigger creative_revision_capture before insert on public.creative_revisions
for each row execute function media_engine_private.capture_creative_inputs();

create or replace function media_engine_private.advance_creative_epoch() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.creative_epoch := 0;
    new.approved_at := null;
    return new;
  end if;
  new.creative_epoch := old.creative_epoch;
  if current_user in ('authenticated', 'anon') then
    new.approved_at := old.approved_at;
  end if;
  if (new.owner_id, new.account_id, new.title, new.format, new.campaign, new.hook, new.caption)
      is distinct from (old.owner_id, old.account_id, old.title, old.format, old.campaign, old.hook, old.caption) then
    new.creative_epoch := old.creative_epoch + 1;
    new.approved_at := null;
  end if;
  return new;
end;
$$;
create trigger marketing_post_creative_defaults before insert on public.marketing_posts
for each row execute function media_engine_private.advance_creative_epoch();
