-- Local production provenance. The file worker can run independently of this schema.
alter table public.production_jobs
  add constraint production_jobs_scope_key unique (owner_id, brand_id, id);

create table public.brand_playbooks (
  owner_id uuid not null,
  brand_id uuid not null,
  version integer not null check (version > 0),
  mode text not null default 'manual' check (mode in ('manual', 'autonomous-production')),
  rules jsonb not null check (jsonb_typeof(rules) = 'object'),
  primary key (owner_id, brand_id, version),
  foreign key (owner_id, brand_id) references public.brands (owner_id, id) on delete cascade
);

create table public.production_assets (
  owner_id uuid not null,
  brand_id uuid not null,
  id uuid not null default gen_random_uuid(),
  source text not null check (length(source) > 0),
  creator text not null check (length(creator) > 0),
  license text not null check (length(license) > 0),
  version text not null check (length(version) > 0),
  rights jsonb not null check (jsonb_typeof(rights) = 'object'),
  primary key (owner_id, brand_id, id),
  foreign key (owner_id, brand_id) references public.brands (owner_id, id) on delete cascade
);

create table public.production_revisions (
  owner_id uuid not null,
  brand_id uuid not null,
  job_id uuid not null,
  revision text not null check (revision ~ '^[a-f0-9]{64}$'),
  manifest jsonb not null check (jsonb_typeof(manifest) = 'object'),
  created_at timestamptz not null default now(),
  primary key (owner_id, brand_id, job_id, revision),
  foreign key (owner_id, brand_id, job_id)
    references public.production_jobs (owner_id, brand_id, id) on delete cascade
);

create table public.production_revision_assets (
  owner_id uuid not null,
  brand_id uuid not null,
  job_id uuid not null,
  revision text not null,
  asset_id uuid not null,
  primary key (owner_id, brand_id, job_id, revision, asset_id),
  foreign key (owner_id, brand_id, job_id, revision)
    references public.production_revisions (owner_id, brand_id, job_id, revision) on delete cascade,
  foreign key (owner_id, brand_id, asset_id)
    references public.production_assets (owner_id, brand_id, id) on delete no action deferrable initially deferred
);
create index production_revision_assets_asset_idx
  on public.production_revision_assets (owner_id, brand_id, asset_id);

create table public.production_evidence (
  owner_id uuid not null,
  brand_id uuid not null,
  job_id uuid not null,
  revision text not null,
  doi text not null check (doi ~ '^10\.[0-9]+/[^[:space:]]+$'),
  source_url text not null check (source_url like 'https://%'),
  publication_date date not null,
  population text not null,
  conditions text not null,
  measurements text not null,
  limitations text not null,
  evidence text not null,
  primary key (owner_id, brand_id, job_id, revision, doi),
  foreign key (owner_id, brand_id, job_id, revision)
    references public.production_revisions (owner_id, brand_id, job_id, revision) on delete cascade
);

create table public.production_scene_attempts (
  owner_id uuid not null,
  brand_id uuid not null,
  job_id uuid not null,
  revision text not null,
  scene integer not null check (scene >= 0),
  attempt integer not null check (attempt > 0),
  technical_pass boolean not null,
  findings jsonb not null check (jsonb_typeof(findings) = 'array'),
  artifact_sha256 text check (artifact_sha256 ~ '^[a-f0-9]{64}$'),
  elapsed_ms integer not null check (elapsed_ms >= 0),
  paid_cost_cents integer not null default 0 check (paid_cost_cents >= 0),
  primary key (owner_id, brand_id, job_id, revision, scene, attempt),
  foreign key (owner_id, brand_id, job_id, revision)
    references public.production_revisions (owner_id, brand_id, job_id, revision) on delete cascade
);

do $$
declare
  relation text;
begin
  foreach relation in array array['brand_playbooks', 'production_assets', 'production_revisions',
    'production_revision_assets', 'production_evidence', 'production_scene_attempts']
  loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select on public.%I to authenticated', relation);
    execute format('grant select, insert, update, delete on public.%I to service_role', relation);
    execute format('create policy owner_read on public.%I for select to authenticated using ((select auth.uid()) = owner_id)', relation);
  end loop;
end
$$;
