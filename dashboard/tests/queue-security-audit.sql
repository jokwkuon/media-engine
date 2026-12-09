-- Read-only queue security assertions. Safe to query against a live database.
-- Any returned row is a violation. No credential values or customer rows are read.
WITH expected_tables(name,client_read) AS (
 VALUES ('creative_revisions',true),('production_jobs',true),('production_events',true),
 ('production_artifacts',true),('production_reviews',true),('social_credentials',false),('social_oauth_attempts',false)
), tables AS (
 SELECT e.*,c.oid,c.relrowsecurity FROM expected_tables e
 LEFT JOIN pg_namespace n ON n.nspname='public'
 LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=e.name AND c.relkind='r'
), worker_functions(signature) AS (
 VALUES ('public.claim_production_job(uuid,text)'),('public.heartbeat_production_job(uuid,uuid,integer)'),
 ('public.acknowledge_production_cancellation(uuid,uuid,integer)'),
 ('public.complete_production_job(uuid,uuid,integer,uuid)'),
 ('public.reserve_production_artifact(uuid,uuid,integer,uuid,text,text,bigint,text,uuid[],jsonb)'),
 ('public.verify_production_artifact(uuid,uuid,integer,uuid,text,bigint)')
), functions AS (
 SELECT w.signature,p.oid,p.prosecdef,p.proconfig FROM worker_functions w
 LEFT JOIN pg_proc p ON p.oid=to_regprocedure(w.signature)
)
SELECT 'table' AS object_type,name AS object_name,'missing table or RLS disabled' AS violation FROM tables WHERE oid IS NULL OR NOT relrowsecurity
UNION ALL SELECT 'table',name,'anonymous access' FROM tables WHERE oid IS NOT NULL AND
 (has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'))
UNION ALL SELECT 'table',name,'unexpected authenticated write or read grant' FROM tables WHERE oid IS NOT NULL AND
 (has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_table_privilege('authenticated',oid,'SELECT') IS DISTINCT FROM client_read)
UNION ALL SELECT 'table',name,'unexpected policy coverage' FROM tables t WHERE oid IS NOT NULL AND
 ((client_read AND NOT EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=t.oid AND polcmd='r'))
 OR (NOT client_read AND EXISTS(SELECT 1 FROM pg_policy WHERE polrelid=t.oid)))
UNION ALL SELECT 'function',signature,'missing worker RPC or unsafe security/search path' FROM functions WHERE oid IS NULL OR prosecdef OR NOT coalesce(proconfig @> ARRAY['search_path=""'],false)
UNION ALL SELECT 'function',signature,'unexpected worker RPC execute privilege' FROM functions WHERE oid IS NOT NULL AND
 (has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('authenticated',oid,'EXECUTE') OR NOT has_function_privilege('service_role',oid,'EXECUTE'))
UNION ALL SELECT 'bucket','media-engine-production','missing or public production bucket' WHERE NOT EXISTS
 (SELECT 1 FROM storage.buckets WHERE id='media-engine-production' AND public=false)
ORDER BY 1,2,3;
