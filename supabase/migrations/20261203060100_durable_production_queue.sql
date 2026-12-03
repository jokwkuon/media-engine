-- Legacy job rows remain readable. Only revision-bound jobs enter this queue.
alter table public.production_jobs
  add column revision_id uuid,
  add column specification jsonb,
  add column submission_id uuid,
  add column resource_class text,
  add column priority smallint not null default 0,
  add column stage text not null default 'queued',
  add column progress smallint not null default 0 check (progress between 0 and 100),
  add column worker_id uuid,
  add column lease_until timestamptz,
  add column heartbeat_at timestamptz,
  add column generation integer not null default 0 check (generation >= 0),
  add column retry_limit smallint not null default 2 check (retry_limit between 0 and 8),
  add column started_at timestamptz,
  add column completed_at timestamptz,
  add column failure_code text,
  add column cancel_requested_at timestamptz,
  add constraint production_job_revision_fk foreign key (owner_id, brand_id, content_id, revision_id)
    references public.creative_revisions(owner_id, brand_id, content_id, id),
  add constraint production_job_submission_unique unique (owner_id, submission_id),
  add constraint production_job_owner_key unique (owner_id, id),
  add constraint production_job_canonical_shape check (revision_id is null or (
    submission_id is not null and specification is not null and jsonb_typeof(specification) = 'object'
    and resource_class is not null and resource_class in ('cpu', 'gpu')
    and (status = 'running') = (worker_id is not null and lease_until is not null)
    and generation <= retry_limit + 1
  ));

create index production_jobs_revision_idx on public.production_jobs(owner_id, brand_id, content_id, revision_id)
  where revision_id is not null;
create index production_jobs_claim_idx on public.production_jobs(resource_class, priority desc, created_at, id)
  where revision_id is not null and status in ('queued', 'running');

-- A job is the durable run. The lease generation identifies its attempt.
create table public.production_events (
  job_id uuid not null,
  owner_id uuid not null,
  sequence bigint not null,
  event_id uuid not null default gen_random_uuid(),
  generation integer not null,
  recorded_at timestamptz not null default clock_timestamp(),
  stage text not null,
  operation text not null,
  primary key (job_id, sequence),
  unique (event_id),
  foreign key (owner_id, job_id) references public.production_jobs(owner_id, id) on delete restrict
);
create index production_events_owner_idx on public.production_events(owner_id, job_id, sequence);
alter table public.production_events enable row level security;
revoke all on public.production_events from public, anon, authenticated, service_role;
grant select on public.production_events to authenticated, service_role;
create policy production_events_owner_read on public.production_events for select to authenticated
  using ((select auth.uid()) = owner_id);

-- Only lifecycle transitions in this migration emit events. The row lock
-- acquired by INSERT/UPDATE serializes sequence allocation within a job.
create function media_engine_private.record_production_transition() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  action text;
begin
  if new.revision_id is null then return new; end if;
  if tg_op = 'INSERT' then
    action := 'queued';
  elsif new.status = 'running' and new.generation <> old.generation then
    action := case when old.generation = 0 then 'claimed' else 'reclaimed' end;
  elsif new.status <> old.status then
    action := new.status;
  elsif new.cancel_requested_at is distinct from old.cancel_requested_at then
    action := 'cancellation_requested';
  else
    return new;
  end if;
  insert into public.production_events(job_id, owner_id, sequence, generation, stage, operation)
  select new.id, new.owner_id, coalesce(max(sequence), 0) + 1, new.generation, new.stage, action
  from public.production_events where job_id = new.id;
  return new;
end;
$$;
revoke all on function media_engine_private.record_production_transition() from public, anon, authenticated, service_role;
create trigger production_job_event after insert or update of status, generation, cancel_requested_at on public.production_jobs
for each row execute function media_engine_private.record_production_transition();

create function public.claim_production_job(worker uuid, resource text) returns public.production_jobs
language plpgsql security invoker set search_path = ''
as $$
declare
  job public.production_jobs%rowtype;
begin
  if worker is null or resource is null or resource not in ('cpu', 'gpu') then
    raise exception 'Invalid worker or resource class' using errcode = '22023';
  end if;
  -- Serialize GPU admission across workers. CPU claims can proceed independently.
  if resource = 'gpu' then
    perform pg_advisory_xact_lock(781943, 1);
    if exists (select 1 from public.production_jobs where resource_class = 'gpu'
      and status = 'running' and lease_until > clock_timestamp()) then return null; end if;
  end if;
  update public.production_jobs
  set status = case when cancel_requested_at is null then 'failed' else 'cancelled' end,
    stage = case when cancel_requested_at is null then 'failed' else 'cancelled' end,
    failure_code = case when cancel_requested_at is null then 'lease_expired' end,
    worker_id = null, lease_until = null, completed_at = clock_timestamp()
  where id in (select id from public.production_jobs where resource_class = resource
    and status = 'running' and lease_until <= clock_timestamp()
    and (generation > retry_limit or cancel_requested_at is not null)
    for update skip locked);

  select j.* into job from public.production_jobs j
  where j.resource_class = resource and j.revision_id is not null
    and (j.status = 'queued' or (j.status = 'running' and j.lease_until <= clock_timestamp()))
    and j.generation <= j.retry_limit and j.cancel_requested_at is null
    and exists (
      select 1 from public.creative_revisions revision
      join public.marketing_posts post on post.id = revision.calendar_post_id
      where revision.id = j.revision_id and post.owner_id = j.owner_id
        and post.creative_epoch = revision.creative_epoch and post.approved_at is not null
        and post.status = 'draft'
    )
  order by j.priority desc, j.created_at, j.id limit 1 for update of j skip locked;
  if not found then return null; end if;

  update public.production_jobs set status = 'running', stage = 'claimed',
    worker_id = worker, generation = generation + 1, progress = 0,
    heartbeat_at = clock_timestamp(), lease_until = clock_timestamp() + interval '90 seconds',
    started_at = coalesce(started_at, clock_timestamp()), failure_code = null
  where id = job.id returning * into job;
  return job;
end;
$$;

create function public.heartbeat_production_job(job uuid, worker uuid, fence integer) returns boolean
language sql security invoker set search_path = ''
as $$
  with renewed as (
    update public.production_jobs set heartbeat_at = clock_timestamp(),
      lease_until = clock_timestamp() + interval '90 seconds'
    where id = job and worker_id = worker and generation = fence
      and status = 'running' and lease_until > clock_timestamp() and cancel_requested_at is null
      and exists (
        select 1 from public.creative_revisions revision
        join public.marketing_posts post on post.id = revision.calendar_post_id
        where revision.id = production_jobs.revision_id and post.owner_id = production_jobs.owner_id
          and post.creative_epoch = revision.creative_epoch and post.approved_at is not null
          and post.status = 'draft'
      )
    returning id
  ) select exists (select 1 from renewed);
$$;

revoke all on function public.claim_production_job(uuid,text), public.heartbeat_production_job(uuid,uuid,integer)
  from public, anon, authenticated;
grant execute on function public.claim_production_job(uuid,text), public.heartbeat_production_job(uuid,uuid,integer)
  to service_role;

-- Running cancellations retain the lease until the worker acknowledges that
-- execution has stopped or the lease expires. This preserves GPU admission.
create function media_engine_private.cancel_production_job(job uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.production_jobs
    set cancel_requested_at = clock_timestamp(),
      status = case when status = 'queued' then 'cancelled' else status end,
      stage = case when status = 'queued' then 'cancelled' else stage end,
      completed_at = case when status = 'queued' then clock_timestamp() end
  where id = job and owner_id = auth.uid() and revision_id is not null
    and status in ('queued', 'running') and cancel_requested_at is null;
  return found;
end;
$$;
create function public.cancel_production_job(job uuid) returns boolean
language sql security invoker set search_path = ''
return media_engine_private.cancel_production_job(job);
revoke all on function media_engine_private.cancel_production_job(uuid), public.cancel_production_job(uuid)
  from public, anon, authenticated;
grant execute on function media_engine_private.cancel_production_job(uuid) to authenticated;
grant execute on function public.cancel_production_job(uuid) to authenticated;

create function public.acknowledge_production_cancellation(job uuid, worker uuid, fence integer) returns boolean
language sql security invoker set search_path = ''
as $$
  with cancelled as (
    update public.production_jobs set status = 'cancelled', stage = 'cancelled',
      worker_id = null, lease_until = null, completed_at = clock_timestamp()
    where id = job and worker_id = worker and generation = fence
      and status = 'running' and lease_until > clock_timestamp() and cancel_requested_at is not null
    returning id
  ) select exists (select 1 from cancelled);
$$;
revoke all on function public.acknowledge_production_cancellation(uuid,uuid,integer)
  from public, anon, authenticated;
grant execute on function public.acknowledge_production_cancellation(uuid,uuid,integer)
  to service_role;
