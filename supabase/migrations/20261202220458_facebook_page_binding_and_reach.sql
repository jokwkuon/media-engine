alter table public.social_connections drop constraint social_connections_platform_check;
alter table public.social_connections add constraint social_connections_platform_check check (platform in ('tiktok','facebook'));
alter table public.marketing_posts add column reach bigint check (reach >= 0);
alter table public.post_metric_snapshots add column reach bigint check (reach >= 0);
