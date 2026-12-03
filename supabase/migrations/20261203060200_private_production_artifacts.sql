insert into storage.buckets(id, name, public)
values ('media-engine-production', 'media-engine-production', false);

create table public.production_artifacts (
  id uuid primary key,
  owner_id uuid not null,
  job_id uuid not null,
  generation integer not null check (generation > 0),
  artifact_type text not null check (artifact_type in ('preview', 'export', 'report', 'source', 'checkpoint')),
  object_path text not null unique,
  storage_object_id uuid unique,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  byte_count bigint not null check (byte_count > 0),
  mime_type text not null check (mime_type ~ '^[a-z0-9.+-]+/[a-z0-9.+-]+$'),
  dependency_ids uuid[] not null,
  provenance jsonb not null check (jsonb_typeof(provenance) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  verified_at timestamptz,
  check ((verified_at is null) = (storage_object_id is null)),
  foreign key (owner_id, job_id) references public.production_jobs(owner_id, id) on delete restrict
);
create index production_artifacts_run_idx on public.production_artifacts(owner_id, job_id, generation);
alter table public.production_artifacts enable row level security;
revoke all on public.production_artifacts from public, anon, authenticated, service_role;
grant select on public.production_artifacts to authenticated, service_role;
create policy production_artifact_owner_read on public.production_artifacts for select to authenticated
  using ((select auth.uid()) = owner_id and verified_at is not null);

-- The artifact belongs to the job's immutable revision and brand. The job
-- lock serializes finalization with lease recovery and cancellation.
create function media_engine_private.lock_production_artifact_job(job uuid, worker uuid, fence integer)
returns public.production_jobs
language plpgsql set search_path = ''
as $$
declare
  active_job public.production_jobs%rowtype;
begin
  select * into active_job from public.production_jobs
  where id = job and worker_id = worker and generation = fence and status = 'running'
    and lease_until > clock_timestamp() and cancel_requested_at is null
  for update;
  if not found then raise exception 'Production lease lost' using errcode = '55000'; end if;
  perform 1 from public.creative_revisions revision
    join public.marketing_posts post on post.id = revision.calendar_post_id
  where revision.id = active_job.revision_id and post.owner_id = active_job.owner_id
    and post.creative_epoch = revision.creative_epoch and post.approved_at is not null
    and post.status = 'draft' for share of post;
  if not found then raise exception 'Creative revision is stale' using errcode = '55000'; end if;
  if active_job.lease_until <= clock_timestamp() then
    raise exception 'Production lease lost' using errcode = '55000';
  end if;
  return active_job;
end;
$$;

create function media_engine_private.reserve_production_artifact(
  job uuid, worker uuid, fence integer, artifact uuid, kind text, checksum text, bytes bigint,
  mime text, dependencies uuid[], source jsonb
) returns public.production_artifacts
language plpgsql security definer set search_path = ''
as $$
declare
  active_job public.production_jobs%rowtype;
  entry public.production_artifacts%rowtype;
begin
  active_job := media_engine_private.lock_production_artifact_job(job, worker, fence);
  if exists (
    select 1 from unnest(dependencies) as dependency(id)
    where not exists (
      select 1 from public.production_artifacts prior
      where prior.id = dependency.id and prior.owner_id = active_job.owner_id
        and prior.job_id = job and prior.verified_at is not null
    )
  ) then raise exception 'Invalid artifact dependencies' using errcode = '23514'; end if;
  insert into public.production_artifacts(id, owner_id, job_id, generation, artifact_type,
    object_path, sha256, byte_count, mime_type, dependency_ids, provenance)
  values (artifact, active_job.owner_id, job, fence, kind,
    active_job.owner_id::text || '/' || job::text || '/' || fence::text || '/' || artifact::text,
    checksum, bytes, mime, dependencies, source)
  on conflict (id) do nothing;
  select * into strict entry from public.production_artifacts where id = artifact;
  if (entry.job_id, entry.generation, entry.artifact_type, entry.sha256, entry.byte_count,
      entry.mime_type, entry.dependency_ids, entry.provenance)
    is distinct from (job, fence, kind, checksum, bytes, mime, dependencies, source) then
    raise exception 'Artifact reservation conflicts with existing identity' using errcode = '23505';
  end if;
  return entry;
end;
$$;

-- The trusted storage worker downloads the uploaded object and hashes the
-- returned bytes before calling this RPC. The database checks its reservation
-- and binds the verified digest to the actual Storage object identity.
create function media_engine_private.verify_production_artifact(
  job uuid, worker uuid, fence integer, artifact uuid, checksum text, bytes bigint
) returns public.production_artifacts
language plpgsql security definer set search_path = ''
as $$
declare
  entry public.production_artifacts%rowtype;
  object_id uuid;
begin
  perform media_engine_private.lock_production_artifact_job(job, worker, fence);
  select * into strict entry from public.production_artifacts
  where id = artifact and job_id = job and generation = fence for update;
  if (entry.sha256, entry.byte_count) is distinct from (checksum, bytes) then
    raise exception 'Artifact storage integrity mismatch' using errcode = '23514';
  end if;
  select id into strict object_id from storage.objects
  where bucket_id = 'media-engine-production' and name = entry.object_path;
  if entry.verified_at is not null then
    if entry.storage_object_id <> object_id then
      raise exception 'Verified storage object was replaced' using errcode = '23514';
    end if;
    return entry;
  end if;
  update public.production_artifacts set storage_object_id = object_id, verified_at = clock_timestamp()
  where id = artifact returning * into entry;
  return entry;
end;
$$;

create function public.reserve_production_artifact(
  job uuid, worker uuid, fence integer, artifact uuid, kind text, checksum text, bytes bigint,
  mime text, dependencies uuid[], source jsonb
) returns public.production_artifacts
language sql security invoker set search_path = ''
return media_engine_private.reserve_production_artifact(job, worker, fence, artifact, kind,
  checksum, bytes, mime, dependencies, source);

create function public.verify_production_artifact(
  job uuid, worker uuid, fence integer, artifact uuid, checksum text, bytes bigint
) returns public.production_artifacts
language sql security invoker set search_path = ''
return media_engine_private.verify_production_artifact(job, worker, fence, artifact, checksum, bytes);

grant usage on schema media_engine_private to service_role;
revoke all on function media_engine_private.lock_production_artifact_job(uuid,uuid,integer)
  from public, anon, authenticated, service_role;
revoke all on function
  media_engine_private.reserve_production_artifact(uuid,uuid,integer,uuid,text,text,bigint,text,uuid[],jsonb),
  media_engine_private.verify_production_artifact(uuid,uuid,integer,uuid,text,bigint),
  public.reserve_production_artifact(uuid,uuid,integer,uuid,text,text,bigint,text,uuid[],jsonb),
  public.verify_production_artifact(uuid,uuid,integer,uuid,text,bigint)
  from public, anon, authenticated;
grant execute on function
  media_engine_private.reserve_production_artifact(uuid,uuid,integer,uuid,text,text,bigint,text,uuid[],jsonb),
  media_engine_private.verify_production_artifact(uuid,uuid,integer,uuid,text,bigint),
  public.reserve_production_artifact(uuid,uuid,integer,uuid,text,text,bigint,text,uuid[],jsonb),
  public.verify_production_artifact(uuid,uuid,integer,uuid,text,bigint)
  to service_role;

alter table public.production_artifacts add unique (owner_id, job_id, id);
alter table public.production_jobs
  add column export_artifact_id uuid,
  add constraint production_job_export_fk foreign key (owner_id, id, export_artifact_id)
    references public.production_artifacts(owner_id, job_id, id),
  add constraint production_job_verified_export_check check (
    revision_id is null or (status = 'succeeded') = (export_artifact_id is not null)
  );

create function media_engine_private.complete_production_job(
  job uuid, worker uuid, fence integer, export_id uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.production_jobs where id = job and status = 'succeeded'
    and generation = fence and export_artifact_id = export_id) then return true; end if;
  perform media_engine_private.lock_production_artifact_job(job, worker, fence);
  if not exists (select 1 from public.production_artifacts where id = export_id and job_id = job
    and generation = fence and artifact_type = 'export' and verified_at is not null) then
    raise exception 'Verified export is required' using errcode = '23514';
  end if;
  update public.production_jobs set status = 'succeeded', stage = 'technical_complete', progress = 100,
    worker_id = null, lease_until = null, completed_at = clock_timestamp(), export_artifact_id = export_id
  where id = job;
  return true;
end;
$$;

create function public.complete_production_job(job uuid, worker uuid, fence integer, export_id uuid)
returns boolean language sql security invoker set search_path = ''
return media_engine_private.complete_production_job(job, worker, fence, export_id);
revoke all on function media_engine_private.complete_production_job(uuid,uuid,integer,uuid),
  public.complete_production_job(uuid,uuid,integer,uuid) from public, anon, authenticated;
grant execute on function media_engine_private.complete_production_job(uuid,uuid,integer,uuid),
  public.complete_production_job(uuid,uuid,integer,uuid) to service_role;

create table public.production_reviews (
  id uuid primary key default gen_random_uuid(),
  reviewer_id uuid not null,
  job_id uuid not null,
  artifact_id uuid not null,
  artifact_sha256 text not null check (artifact_sha256 ~ '^[0-9a-f]{64}$'),
  decision text not null check (decision in ('approve', 'reject', 'revise')),
  notes text not null check (length(notes) <= 4000),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (reviewer_id, job_id, artifact_id) references public.production_artifacts(owner_id, job_id, id)
);
create index production_reviews_history_idx on public.production_reviews(reviewer_id, job_id, artifact_id, created_at);
alter table public.production_reviews enable row level security;
revoke all on public.production_reviews from public, anon, authenticated, service_role;
grant select on public.production_reviews to authenticated, service_role;
create policy production_reviews_owner_read on public.production_reviews for select to authenticated
  using ((select auth.uid()) = reviewer_id);

create function media_engine_private.review_production_artifact(
  artifact uuid, checksum text, verdict text, feedback text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  candidate public.production_artifacts%rowtype;
  review_id uuid;
begin
  select item.* into candidate from public.production_artifacts item
    join public.production_jobs job on job.id = item.job_id and job.export_artifact_id = item.id
    join public.creative_revisions revision on revision.id = job.revision_id
    join public.marketing_posts post on post.id = revision.calendar_post_id
  where item.id = artifact and item.owner_id = actor and item.verified_at is not null
    and job.status = 'succeeded' and post.status = 'draft' and post.approved_at is not null
    and post.creative_epoch = revision.creative_epoch and post.owner_id = actor
  for share of post, job;
  if not found or candidate.sha256 is distinct from checksum then
    raise exception 'Current export and matching checksum required' using errcode = '23514';
  end if;
  insert into public.production_reviews(reviewer_id, job_id, artifact_id, artifact_sha256, decision, notes)
  values (actor, candidate.job_id, artifact, checksum, verdict, coalesce(trim(feedback), ''))
  returning id into review_id;
  return review_id;
end;
$$;

create function public.review_production_artifact(artifact uuid, checksum text, verdict text, feedback text)
returns uuid language sql security invoker set search_path = ''
return media_engine_private.review_production_artifact(artifact, checksum, verdict, feedback);
revoke all on function media_engine_private.review_production_artifact(uuid,text,text,text),
  public.review_production_artifact(uuid,text,text,text) from public, anon, authenticated, service_role;
grant execute on function media_engine_private.review_production_artifact(uuid,text,text,text),
  public.review_production_artifact(uuid,text,text,text) to authenticated;
