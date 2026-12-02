create table public.social_connections (
  account_id uuid primary key,
  owner_id uuid not null,
  brand_id uuid not null,
  platform text not null check (platform = 'tiktok'),
  environment text not null check (environment in ('sandbox', 'production')),
  platform_account_id text not null,
  username text,
  display_name text,
  avatar_url text,
  scopes text[] not null,
  status text not null default 'connected' check (status in ('connected', 'reconnect_required', 'disconnected')),
  last_sync_at timestamptz,
  last_error text,
  sync_cursor bigint,
  sync_observed_at timestamptz,
  sync_since timestamptz,
  lock_id uuid,
  lock_until timestamptz,
  unique(platform, environment, platform_account_id),
  foreign key (owner_id, brand_id, account_id) references public.social_accounts(owner_id, brand_id, id)
);
create index social_connections_owner_brand on public.social_connections(owner_id, brand_id);
create table public.social_credentials (
  account_id uuid primary key references public.social_connections(account_id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz not null
);
create table public.social_oauth_attempts (
  digest text primary key,
  owner_id uuid not null,
  brand_id uuid not null,
  account_id uuid,
  expires_at timestamptz not null,
  foreign key (owner_id, brand_id) references public.brands(owner_id, id) on delete cascade
);
create index social_oauth_attempts_expiry on public.social_oauth_attempts(expires_at);

alter table public.social_connections enable row level security;
alter table public.social_credentials enable row level security;
alter table public.social_oauth_attempts enable row level security;
revoke all on public.social_connections, public.social_credentials, public.social_oauth_attempts from public, anon, authenticated;
grant all on public.social_connections, public.social_credentials, public.social_oauth_attempts to service_role;
grant select (account_id, brand_id, platform, environment, username, display_name, avatar_url, scopes, status, last_sync_at, last_error)
  on public.social_connections to authenticated;
create policy social_connection_owner on public.social_connections for select to authenticated using ((select auth.uid()) = owner_id);

alter table public.account_snapshots add column following bigint check (following >= 0),
  add column total_likes bigint check (total_likes >= 0);
alter table public.marketing_posts add column platform_content_id text,
  add column cover_url text,
  add column duration_seconds integer check (duration_seconds >= 0),
  add column caption text;
alter table public.marketing_posts add unique (account_id, platform_content_id);

create table public.post_metric_snapshots (
  owner_id uuid not null,
  account_id uuid not null,
  post_id uuid not null,
  observed_at timestamptz not null,
  views bigint check (views >= 0),
  likes bigint check (likes >= 0),
  comments bigint check (comments >= 0),
  shares bigint check (shares >= 0),
  primary key (post_id, observed_at),
  foreign key (owner_id, account_id, post_id) references public.marketing_posts(owner_id, account_id, id) on delete cascade
);
alter table public.post_metric_snapshots enable row level security;
revoke all on public.post_metric_snapshots from public, anon, authenticated;
grant select on public.post_metric_snapshots to authenticated;
grant all on public.post_metric_snapshots to service_role;
create policy post_snapshot_owner on public.post_metric_snapshots for select to authenticated using ((select auth.uid()) = owner_id);

-- A refresh, reconnect, disconnect, sync or publish holds the same account lease.
create function public.store_tiktok_credentials(target uuid, lease uuid, granted text[], tokens jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.social_connections set scopes = granted, status = 'connected', last_error = null
  where account_id = target and lock_id = lease;
  if not found then return false; end if;
  insert into public.social_credentials values (target, tokens->>'access_token', tokens->>'refresh_token',
    (tokens->>'access_expires_at')::timestamptz, (tokens->>'refresh_expires_at')::timestamptz)
  on conflict (account_id) do update set access_token = excluded.access_token, refresh_token = excluded.refresh_token,
    access_expires_at = excluded.access_expires_at, refresh_expires_at = excluded.refresh_expires_at;
  return true;
end;
$$;
revoke all on function public.store_tiktok_credentials(uuid, uuid, text[], jsonb) from public, anon, authenticated;
grant execute on function public.store_tiktok_credentials(uuid, uuid, text[], jsonb) to service_role;

create function public.connect_tiktok(actor uuid, brand uuid, target uuid, mode text, identity_data jsonb, granted text[], tokens jsonb, expected_lease uuid default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  linked public.social_connections%rowtype;
  account uuid;
  lease uuid := gen_random_uuid();
begin
  select * into linked from public.social_connections
  where platform = 'tiktok' and environment = mode and platform_account_id = identity_data->>'open_id'
  for update;
  if found then
    if linked.owner_id <> actor or linked.brand_id <> brand or target is distinct from linked.account_id
      or expected_lease is null or linked.lock_id is distinct from expected_lease or linked.lock_until <= now() then raise exception 'Connection unavailable'; end if;
    account := linked.account_id;
  elsif target is not null then
    raise exception 'TikTok account does not match the selected connection';
  else
    insert into public.social_accounts(owner_id, brand_id, platform, handle)
    values (actor, brand, 'tiktok', coalesce(nullif(left(identity_data->>'username', 100), ''),
      'tiktok-' || left(md5(identity_data->>'open_id'), 16)))
    on conflict (brand_id, platform, handle) do nothing returning id into account;
    if account is null then
      insert into public.social_accounts(owner_id, brand_id, platform, handle)
      values (actor, brand, 'tiktok', 'tiktok-' || left(md5(mode || ':' || (identity_data->>'open_id')), 16))
      returning id into account;
    end if;
  end if;

  insert into public.social_connections (account_id, owner_id, brand_id, platform, environment, platform_account_id,
    username, display_name, avatar_url, scopes, lock_id)
  values (account, actor, brand, 'tiktok', mode, identity_data->>'open_id', identity_data->>'username',
    identity_data->>'display_name', identity_data->>'avatar_url', granted, lease)
  on conflict (account_id) do update set username = excluded.username, display_name = excluded.display_name,
    avatar_url = excluded.avatar_url, lock_id = lease
  where social_connections.platform_account_id = excluded.platform_account_id and social_connections.environment = excluded.environment;
  if not found or not public.store_tiktok_credentials(account, lease, granted, tokens) then
    raise exception 'Connection changed';
  end if;
  update public.social_connections set lock_id = null, lock_until = null where account_id = account;
  return account;
end;
$$;
revoke all on function public.connect_tiktok(uuid, uuid, uuid, text, jsonb, text[], jsonb, uuid) from public, anon, authenticated;
grant execute on function public.connect_tiktok(uuid, uuid, uuid, text, jsonb, text[], jsonb, uuid) to service_role;

create table public.social_publications (
  post_id uuid primary key,
  owner_id uuid not null,
  account_id uuid not null references public.social_connections(account_id),
  fingerprint text not null,
  mode text not null check (mode in ('inbox', 'direct')),
  status text not null default 'initializing',
  publish_id text,
  caption text not null,
  approval_settings jsonb not null default '{}'::jsonb,
  previous_publish_ids text[] not null default '{}',
  approved_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_error text,
  unique (account_id, fingerprint),
  foreign key (owner_id, account_id, post_id) references public.marketing_posts(owner_id, account_id, id)
);
alter table public.social_publications enable row level security;
revoke all on public.social_publications from public, anon, authenticated;
grant all on public.social_publications to service_role;
grant select (post_id, status, mode, updated_at, last_error) on public.social_publications to authenticated;
create policy social_publication_owner on public.social_publications for select to authenticated using ((select auth.uid()) = owner_id);

create function public.disconnect_tiktok(target uuid, lease uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.social_connections set status = 'disconnected', scopes = '{}', last_error = null,
    sync_cursor = null, sync_observed_at = null, sync_since = null
  where account_id = target and lock_id = lease;
  if not found then return false; end if;
  delete from public.social_credentials where account_id = target;
  return true;
end;
$$;
revoke all on function public.disconnect_tiktok(uuid, uuid) from public, anon, authenticated;
grant execute on function public.disconnect_tiktok(uuid, uuid) to service_role;
