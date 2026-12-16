-- The project was created with "automatically expose new tables" OFF, which also skips the default
-- table privileges for service_role. The server-side secret key could therefore neither read nor
-- write any table. Grant it access; anon and authenticated deliberately get nothing.
-- Already applied to the live project on 2026-12-16 through the SQL Editor.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
