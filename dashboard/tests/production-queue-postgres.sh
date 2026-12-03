#!/usr/bin/env bash
# Run against an empty, disposable PostgreSQL database selected through PG*.
set -euo pipefail
cd "$(dirname "$0")/.."
sql=(psql -X -v ON_ERROR_STOP=1 -Atq)
work=$(mktemp -d)
trap 'unlink "$work/first" 2>/dev/null || true; unlink "$work/second" 2>/dev/null || true; rmdir "$work"' EXIT

sed -n '/^ create role anon;/,/^ grant select,insert,delete on storage.objects/p' tests/database.mjs |
  sed 's/create role service_role;/create role service_role bypassrls;/' | "${sql[@]}"
for migration in ../supabase/migrations/*.sql; do "${sql[@]}" -f "$migration"; done

owner=10000000-0000-4000-8000-000000000001
brand=20000000-0000-4000-8000-000000000001
account=30000000-0000-4000-8000-000000000001
worker_one=40000000-0000-4000-8000-000000000001
worker_two=40000000-0000-4000-8000-000000000002
job=50000000-0000-4000-8000-000000000001

"${sql[@]}" <<SQL
insert into auth.users values ('$owner');
insert into public.brands(id,owner_id,name) values ('$brand','$owner','Queue fixture');
insert into public.social_accounts(id,owner_id,brand_id,platform,handle)
values ('$account','$owner','$brand','instagram','fixture');
set role authenticated;
set "request.jwt.claim.sub" = '$owner';
select public.approve_creative_opportunity('$account','Queue fixture','carousel',
  '2026-12-22','','Hook','Outline','CTA','Saves',null) as approval \gset
reset role;
insert into public.production_jobs(id, owner_id, brand_id, content_id, revision_id,
  kind, submission_id, specification, resource_class, retry_limit)
select '$job', owner_id, brand_id, content_id, id, 'carousel', gen_random_uuid(),
  '{"fixture":true}', 'cpu', 1 from public.creative_revisions
where id = (:'approval'::jsonb->>'revisionId')::uuid;
SQL

claim() {
  "${sql[@]}" -c "begin; set local role service_role;
    select (public.claim_production_job('$1','cpu')).generation;
    select pg_sleep(1); commit;"
}
claim "$worker_one" > "$work/first" &
first=$!
claim "$worker_two" > "$work/second" &
second=$!
wait "$first"
wait "$second"
test "$(cat "$work/first" "$work/second" | sed '/^$/d')" = 1

test "$("${sql[@]}" -c "set role service_role; select heartbeat_production_job(id,worker_id,generation)
  from production_jobs where id='$job'")" = t
"${sql[@]}" -c "update production_jobs set lease_until=clock_timestamp()-interval '1 second' where id='$job'"
test "$(claim "$worker_one" | sed '/^$/d')" = 2
test "$("${sql[@]}" -c "set role service_role; select heartbeat_production_job('$job','$worker_one',1)")" = f
"${sql[@]}" -c "update production_jobs set lease_until=clock_timestamp()-interval '1 second' where id='$job'"
test -z "$(claim "$worker_two" | sed '/^$/d')"
test "$("${sql[@]}" -c "select string_agg(operation, ',' order by sequence) from production_events where job_id='$job'")" = queued,claimed,reclaimed,failed
echo 'Concurrent PostgreSQL claims, heartbeat fencing, retry exhaustion, and ordered events passed.'
second_job=50000000-0000-4000-8000-000000000002
"${sql[@]}" -c "insert into public.production_jobs(id,owner_id,brand_id,content_id,revision_id,
  kind,submission_id,specification,resource_class)
  select '$second_job',owner_id,brand_id,content_id,revision_id,kind,gen_random_uuid(),specification,resource_class
  from public.production_jobs where id='$job'"
test "$(claim "$worker_two" | sed '/^$/d')" = 1
test "$("${sql[@]}" -c "set role authenticated; set \"request.jwt.claim.sub\" = '$owner';
  select cancel_production_job('$second_job')")" = t
test "$("${sql[@]}" -c "set role service_role;
  select heartbeat_production_job('$second_job','$worker_two',1)")" = f
test "$("${sql[@]}" -c "set role service_role;
  select acknowledge_production_cancellation('$second_job','$worker_one',1);
  select acknowledge_production_cancellation('$second_job','$worker_two',1);")" = $'f\nt'
test "$("${sql[@]}" -c "select string_agg(operation, ',' order by sequence) from production_events where job_id='$second_job'")" = queued,claimed,cancellation_requested,cancelled
echo 'Owner cancellation, worker acknowledgement fencing, and cancellation events passed.'
third_job=50000000-0000-4000-8000-000000000003
artifact=60000000-0000-4000-8000-000000000001
"${sql[@]}" -c "insert into public.production_jobs(id,owner_id,brand_id,content_id,revision_id,
  kind,submission_id,specification,resource_class)
  select '$third_job',owner_id,brand_id,content_id,revision_id,kind,gen_random_uuid(),specification,resource_class
  from public.production_jobs where id='$job'"
test "$(claim "$worker_two" | sed '/^$/d')" = 1
reserve="select (reserve_production_artifact('$third_job','$worker_two',1,'$artifact','export',repeat('0',64),12,'video/mp4','{}','{}')).id"
verify="select (verify_production_artifact('$third_job','$worker_two',1,'$artifact',repeat('0',64),12)).id"
test "$("${sql[@]}" -c "set role service_role; $reserve")" = "$artifact"
test "$("${sql[@]}" -c "set role service_role; $reserve")" = "$artifact"
test "$("${sql[@]}" -c "set role authenticated; set \"request.jwt.claim.sub\" = '$owner'; select count(*) from production_artifacts")" = 0
if "${sql[@]}" -c "set role service_role; $verify" > /dev/null 2>&1; then
  echo 'Unexpected artifact finalization without storage identity' >&2
  exit 1
fi
"${sql[@]}" -c "insert into storage.objects(bucket_id,name)
  select 'media-engine-production',object_path from production_artifacts where id='$artifact'"
if "${sql[@]}" -c "set role service_role; ${verify/12/13}" > /dev/null 2>&1; then
  echo 'Unexpected artifact finalization with wrong byte count' >&2
  exit 1
fi
test "$("${sql[@]}" -c "set role service_role; $verify")" = "$artifact"
test "$("${sql[@]}" -c "set role service_role; $verify")" = "$artifact"
test "$("${sql[@]}" -c "set role authenticated; set \"request.jwt.claim.sub\" = '$owner'; select count(*) from production_artifacts")" = 1
test "$("${sql[@]}" -c "set role authenticated; set \"request.jwt.claim.sub\" = '$brand'; select count(*) from production_artifacts")" = 0
if "${sql[@]}" -c "set role service_role; select verify_production_artifact('$third_job','$worker_two',0,'$artifact',repeat('0',64),12)" > /dev/null 2>&1; then
  echo 'Unexpected artifact finalization with stale fence' >&2
  exit 1
fi
echo 'Artifact reservation, storage identity, digest contract, idempotence, RLS and fencing passed.'
complete="select complete_production_job('$third_job','$worker_two',1,'$artifact')"
test "$("${sql[@]}" -c "set role service_role; $complete")" = t
test "$("${sql[@]}" -c "set role service_role; $complete")" = t
review="select review_production_artifact('$artifact',repeat('0',64),'revise','Check the opening')"
reviewer="set role authenticated; set \"request.jwt.claim.sub\" = '$owner'"
test -n "$("${sql[@]}" -c "$reviewer; $review")"
if "${sql[@]}" -c "$reviewer; ${review/repeat(\'0\'/repeat(\'1\'}" > /dev/null 2>&1; then
  echo 'Unexpected approval of different bytes' >&2
  exit 1
fi
"${sql[@]}" -c "update marketing_posts set caption='Revised caption' where owner_id='$owner'"
if "${sql[@]}" -c "$reviewer; $review" > /dev/null 2>&1; then
  echo 'Unexpected review of stale revision' >&2
  exit 1
fi
test "$("${sql[@]}" -c "$reviewer; select count(*) from production_reviews where job_id='$third_job'")" = 1
echo 'Idempotent completion and exact-artifact review with stale revision rejection passed.'
