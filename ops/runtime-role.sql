\getenv stagepass WEB_PASSWORD
SELECT 'CREATE ROLE sipena_web LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='sipena_web')
\gexec
ALTER ROLE sipena_web WITH PASSWORD :'stagepass';
GRANT USAGE ON SCHEMA public TO sipena_web;
GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO sipena_web;
REVOKE UPDATE, DELETE ON TABLE public."AuditLog" FROM sipena_web;
REVOKE ALL ON TABLE public._prisma_migrations FROM sipena_web;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sipena_web;
